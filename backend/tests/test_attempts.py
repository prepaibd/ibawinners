from pathlib import Path

from sqlalchemy import select

from app.core.ids import export_uuid
from app.db.session import get_sessionmaker
from app.models import AccessTier, Exam, Plan, User
from app.services.ingestion import ingest_export
from tests.content_fixtures import build_mini_export
from tests.helpers import google_login


async def _seed(tmp_path: Path) -> None:
    export_dir = build_mini_export(tmp_path / "export")
    async with get_sessionmaker()() as db:
        await ingest_export(db, export_dir)


async def test_attempts_require_auth(client, tmp_path: Path):
    await _seed(tmp_path)
    r = await client.post("/api/v1/attempts", json={"kind": "exam", "exam": "bba-2020-2021"})
    assert r.status_code == 401
    assert (await client.get("/api/v1/attempts")).status_code == 401


async def test_exam_attempt_full_lifecycle_and_answer_key_isolation(
    client, monkeypatch, tmp_path: Path
):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)

    # 1. Start exam attempt by slug
    r_start = await client.post("/api/v1/attempts", json={"kind": "exam", "exam": "bba-2020-2021"})
    assert r_start.status_code == 200, r_start.text
    active = r_start.json()
    attempt_id = active["id"]
    assert active["kind"] == "exam"
    assert active["status"] == "in_progress"
    assert active["examId"] == str(export_uuid("exam", "bba-2020-2021"))
    assert len(active["questions"]) == 2
    assert len(active["groups"]) == 2
    assert active["durationSec"] == 90 * 60
    assert active["expiresAt"] is not None

    # Strict answer-key isolation on active attempt payload
    for g in active["groups"]:
        assert "solution" not in g
    for q in active["questions"]:
        assert "solution" not in q
        assert "correctOptions" not in q
        assert "answerText" not in q

    # 2. Resume returns the same in_progress attempt
    r_resume = await client.post("/api/v1/attempts", json={"kind": "exam", "exam": "bba-2020-2021"})
    assert r_resume.status_code == 200
    assert r_resume.json()["id"] == attempt_id

    # 3. Review before submit is blocked (409)
    r_early_rev = await client.get(f"/api/v1/attempts/{attempt_id}/review")
    assert r_early_rev.status_code == 409
    assert r_early_rev.json()["error"]["code"] == "attempt_not_submitted"

    q1_id = str(export_uuid("question", "bba-2020-2021-s1-q1"))
    q2_id = str(export_uuid("question", "bba-2020-2021-s2-q2"))

    # 4. Autosave answers + partial update preserves selectedOptions
    r_save1 = await client.patch(
        f"/api/v1/attempts/{attempt_id}/answers",
        json={
            "currentIndex": 1,
            "answers": [
                {"questionId": q1_id, "selectedOptions": ["C"], "timeSpentSec": 25},
                {"questionId": q2_id, "selectedOptions": ["B"], "timeSpentSec": 18},
            ],
        },
    )
    assert r_save1.status_code == 200, r_save1.text
    assert r_save1.json()["savedCount"] == 2
    assert r_save1.json()["currentIndex"] == 1

    # Partial update: flag q1 without resending selectedOptions
    r_save2 = await client.patch(
        f"/api/v1/attempts/{attempt_id}/answers",
        json={"answers": [{"questionId": q1_id, "isFlagged": True}]},
    )
    assert r_save2.status_code == 200

    # Verify GET /attempts/{id} returns saved answers (and still no solutions / no isCorrect)
    r_get = await client.get(f"/api/v1/attempts/{attempt_id}")
    assert r_get.status_code == 200
    got = r_get.json()
    assert got["currentIndex"] == 1
    assert got["answers"][q1_id]["selectedOptions"] == ["C"]
    assert got["answers"][q1_id]["isFlagged"] is True
    assert "isCorrect" not in got["answers"][q1_id]
    assert "marksAwarded" not in got["answers"][q1_id]

    # Reject question that doesn't belong to this attempt
    other_q_id = str(export_uuid("question", "mba-2024-dec-s1-q1"))
    r_bad_q = await client.patch(
        f"/api/v1/attempts/{attempt_id}/answers",
        json={"answers": [{"questionId": other_q_id, "selectedOptions": ["A"]}]},
    )
    assert r_bad_q.status_code == 400
    assert r_bad_q.json()["error"]["code"] == "invalid_question_id"

    # 5. Submit atomically -> grades and returns AttemptReviewOut WITH solutions & breakdowns
    r_sub = await client.post(f"/api/v1/attempts/{attempt_id}/submit")
    assert r_sub.status_code == 200, r_sub.text
    rev = r_sub.json()
    assert rev["status"] == "submitted"
    assert rev["submittedAt"] is not None
    assert rev["correctCount"] == 1  # q1 = C (correct, +1)
    assert rev["wrongCount"] == 1  # q2 = B (wrong, -0.25)
    assert rev["blankCount"] == 0
    assert rev["unscoredCount"] == 0
    assert rev["scoreTotal"] == 0.75
    assert rev["scoreMax"] == 2.0
    assert rev["accuracy"] == 50.0

    # Solutions & groupSolution are now present
    item1 = rev["items"][0]
    assert item1["question"]["slug"] == "bba-2020-2021-s1-q1"
    assert item1["answer"]["outcome"] == "correct"
    assert item1["answer"]["isCorrect"] is True
    assert item1["answer"]["marksAwarded"] == 1.0
    assert item1["solution"]["correctOptions"] == ["C"]
    assert item1["groupSolution"] == {"bnMix": "Shared setup BN", "en": "Shared setup EN"}

    item2 = rev["items"][1]
    assert item2["answer"]["outcome"] == "wrong"
    assert item2["answer"]["isCorrect"] is False
    assert item2["answer"]["marksAwarded"] == -0.25
    assert item2["solution"]["correctOptions"] == ["A"]

    assert len(rev["breakdowns"]["bySubject"]) == 2
    assert len(rev["breakdowns"]["bySection"]) == 2
    assert len(rev["breakdowns"]["byTopic"]) == 2

    # 6. Idempotent second submit returns identical submittedAt & score
    r_sub2 = await client.post(f"/api/v1/attempts/{attempt_id}/submit")
    assert r_sub2.status_code == 200
    assert r_sub2.json()["submittedAt"] == rev["submittedAt"]
    assert r_sub2.json()["scoreTotal"] == rev["scoreTotal"]

    # 7. GET /review succeeds post-submission
    r_rev = await client.get(f"/api/v1/attempts/{attempt_id}/review")
    assert r_rev.status_code == 200
    assert r_rev.json()["scoreTotal"] == 0.75

    # 8. Post-submit mutations are rejected
    r_patch_after = await client.patch(
        f"/api/v1/attempts/{attempt_id}/answers", json={"currentIndex": 0}
    )
    assert r_patch_after.status_code == 409
    r_abandon_after = await client.post(f"/api/v1/attempts/{attempt_id}/abandon")
    assert r_abandon_after.status_code == 409


async def test_attempt_kinds_mistake_retry_abandon_and_history(
    client, monkeypatch, tmp_path: Path
):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)

    # Start & submit an exam attempt with 1 wrong answer (q2)
    r_start = await client.post("/api/v1/attempts", json={"kind": "exam", "exam": "bba-2020-2021"})
    exam_attempt_id = r_start.json()["id"]
    q1_id = str(export_uuid("question", "bba-2020-2021-s1-q1"))
    q2_id = str(export_uuid("question", "bba-2020-2021-s2-q2"))
    r_sub = await client.post(
        f"/api/v1/attempts/{exam_attempt_id}/submit",
        json={
            "answers": [
                {"questionId": q1_id, "selectedOptions": ["C"]},
                {"questionId": q2_id, "selectedOptions": ["B"]},
            ]
        },
    )
    assert r_sub.status_code == 200
    assert r_sub.json()["wrongCount"] == 1

    # Mistake retry from sourceAttemptId -> contains only q2
    r_retry = await client.post(
        "/api/v1/attempts",
        json={"kind": "mistake_retry", "sourceAttemptId": exam_attempt_id},
    )
    assert r_retry.status_code == 200, r_retry.text
    retry = r_retry.json()
    assert retry["questionIds"] == [q2_id]
    assert retry["sourceAttemptId"] == exam_attempt_id

    # Abandon the mistake retry attempt
    r_ab = await client.post(f"/api/v1/attempts/{retry['id']}/abandon")
    assert r_ab.status_code == 200
    assert r_ab.json()["status"] == "abandoned"
    # Cannot submit abandoned attempt
    assert (await client.post(f"/api/v1/attempts/{retry['id']}/submit")).status_code == 409

    # Section, topic, subtopic, and custom attempts (accepting UUID or slug)
    r_sec = await client.post(
        "/api/v1/attempts", json={"kind": "section", "section": "bba-2020-2021-s1"}
    )
    assert r_sec.status_code == 200
    assert len(r_sec.json()["questionIds"]) == 1

    r_top = await client.post("/api/v1/attempts", json={"kind": "topic", "topic": "triangles"})
    assert r_top.status_code == 200
    assert len(r_top.json()["questionIds"]) == 2

    r_subtop = await client.post(
        "/api/v1/attempts",
        json={"kind": "subtopic", "subtopic": str(export_uuid("subtopic", "word-meaning"))},
    )
    assert r_subtop.status_code == 200
    assert len(r_subtop.json()["questionIds"]) == 1

    r_custom = await client.post(
        "/api/v1/attempts",
        json={
            "kind": "custom",
            "title": "My Custom Set",
            "questionIds": ["bba-2020-2021-s1-q1", "mba-2024-dec-s1-q1"],
        },
    )
    assert r_custom.status_code == 200
    assert r_custom.json()["title"] == "My Custom Set"
    assert len(r_custom.json()["questionIds"]) == 2

    # History filtering
    r_hist = await client.get(
        "/api/v1/attempts", params={"status": "submitted", "kind": "exam", "exam": "bba-2020-2021"}
    )
    assert r_hist.status_code == 200
    hist = r_hist.json()
    assert hist["total"] == 1
    assert hist["items"][0]["id"] == exam_attempt_id


async def test_attempt_premium_gating_and_user_isolation(client, monkeypatch, tmp_path: Path):
    await _seed(tmp_path)

    async with get_sessionmaker()() as db:
        exam = await db.get(Exam, export_uuid("exam", "mba-2024-dec"))
        assert exam is not None
        exam.access = AccessTier.premium
        await db.commit()

    # User A (free) blocked from premium exam, section, and custom containing premium question
    await google_login(client, monkeypatch, sub="u-a", email="a@example.com", name="User A")
    assert (
        await client.post("/api/v1/attempts", json={"kind": "exam", "exam": "mba-2024-dec"})
    ).status_code == 403
    assert (
        await client.post(
            "/api/v1/attempts", json={"kind": "section", "section": "mba-2024-dec-s1"}
        )
    ).status_code == 403
    assert (
        await client.post(
            "/api/v1/attempts",
            json={"kind": "custom", "questionIds": ["mba-2024-dec-s1-q1"]},
        )
    ).status_code == 403

    # Free exam works for User A
    r_a = await client.post("/api/v1/attempts", json={"kind": "exam", "exam": "bba-2020-2021"})
    assert r_a.status_code == 200
    attempt_a_id = r_a.json()["id"]

    # Upgrade User A to premium -> premium exam works
    async with get_sessionmaker()() as db:
        user_a = (await db.execute(select(User).where(User.email == "a@example.com"))).scalar_one()
        user_a.plan = Plan.premium
        await db.commit()

    r_prem = await client.post("/api/v1/attempts", json={"kind": "exam", "exam": "mba-2024-dec"})
    assert r_prem.status_code == 200

    # User B cannot access User A's attempt
    await google_login(client, monkeypatch, sub="u-b", email="b@example.com", name="User B")
    assert (await client.get(f"/api/v1/attempts/{attempt_a_id}")).status_code == 404
    assert (
        await client.patch(f"/api/v1/attempts/{attempt_a_id}/answers", json={"currentIndex": 0})
    ).status_code == 404
    assert (await client.post(f"/api/v1/attempts/{attempt_a_id}/submit")).status_code == 404
    assert (await client.post(f"/api/v1/attempts/{attempt_a_id}/abandon")).status_code == 404
