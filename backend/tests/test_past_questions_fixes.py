"""Regression tests for the Past Questions QA fixes (see docs/past-questions-qa-report-final.md)."""

from datetime import UTC, datetime, timedelta
from pathlib import Path

from app.core.ids import export_uuid
from app.db.session import get_sessionmaker
from app.models import AccessTier, Exam
from app.models.practice import Attempt
from app.services.ingestion import ingest_export
from tests.content_fixtures import build_mini_export
from tests.helpers import google_login

Q1 = "bba-2020-2021-s1-q1"
Q2 = "bba-2020-2021-s2-q2"


async def _seed(tmp_path: Path) -> None:
    export_dir = build_mini_export(tmp_path / "export")
    async with get_sessionmaker()() as db:
        await ingest_export(db, export_dir)


async def test_cors_preflight_allows_put(client):
    # Untimed practice syncs sessions with PUT; the preflight used to fail with 400.
    r = await client.options(
        "/api/v1/practice/sessions/exam/x",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "PUT",
            "Access-Control-Request-Headers": "content-type",
        },
    )
    assert r.status_code == 200
    assert "PUT" in r.headers["access-control-allow-methods"]


async def test_papers_sorted_by_sitting_month_within_a_year(client, tmp_path: Path):
    await _seed(tmp_path)
    async with get_sessionmaker()() as db:
        bba = await db.get(Exam, export_uuid("exam", "bba-2020-2021"))
        mba = await db.get(Exam, export_uuid("exam", "mba-2024-dec"))
        assert bba is not None and mba is not None
        # Same year; slug order alone would put "mba-..." first.
        bba.year, bba.session = 2024, "December 2024"
        mba.year, mba.session = 2024, "June 2024"
        await db.commit()

    slugs = [e["slug"] for e in (await client.get("/api/v1/exams")).json()]
    assert slugs.index("bba-2020-2021") < slugs.index("mba-2024-dec")


async def _expire(attempt_id: str) -> None:
    async with get_sessionmaker()() as db:
        attempt = await db.get(Attempt, attempt_id)
        assert attempt is not None
        attempt.expires_at = datetime.now(UTC) - timedelta(minutes=5)
        await db.commit()


async def test_timer_is_enforced_on_the_server(client, monkeypatch, tmp_path: Path):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)
    q1 = str(export_uuid("question", Q1))

    start = await client.post("/api/v1/attempts", json={"kind": "exam", "exam": "bba-2020-2021"})
    attempt_id = start.json()["id"]
    saved = await client.patch(
        f"/api/v1/attempts/{attempt_id}/answers",
        json={"answers": [{"questionId": q1, "selectedOptions": ["C"]}]},
    )
    assert saved.status_code == 200
    await _expire(attempt_id)

    # Saving after the deadline is rejected, and the attempt is graded on what was saved.
    late = await client.patch(
        f"/api/v1/attempts/{attempt_id}/answers",
        json={"answers": [{"questionId": q1, "selectedOptions": ["A"]}]},
    )
    assert late.status_code == 409
    assert late.json()["error"]["code"] == "attempt_expired"

    review = await client.get(f"/api/v1/attempts/{attempt_id}/review")
    assert review.status_code == 200
    assert review.json()["status"] == "submitted"
    assert review.json()["correctCount"] == 1


async def test_expired_attempts_are_not_offered_for_resume(client, monkeypatch, tmp_path: Path):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)
    start = await client.post("/api/v1/attempts", json={"kind": "exam", "exam": "bba-2020-2021"})
    attempt_id = start.json()["id"]
    await _expire(attempt_id)

    active = await client.get("/api/v1/attempts", params={"status": "in_progress"})
    assert active.json()["total"] == 0
    # Starting again creates a fresh attempt instead of resuming the expired one.
    again = await client.post("/api/v1/attempts", json={"kind": "exam", "exam": "bba-2020-2021"})
    assert again.json()["id"] != attempt_id
    assert again.json()["status"] == "in_progress"
    # Opening the expired attempt shows it as submitted (the page then redirects to results).
    old = await client.get(f"/api/v1/attempts/{attempt_id}")
    assert old.json()["status"] == "submitted"


async def test_late_submit_ignores_new_answers(client, monkeypatch, tmp_path: Path):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)
    q1 = str(export_uuid("question", Q1))
    start = await client.post("/api/v1/attempts", json={"kind": "exam", "exam": "bba-2020-2021"})
    attempt_id = start.json()["id"]
    await _expire(attempt_id)
    r = await client.post(
        f"/api/v1/attempts/{attempt_id}/submit",
        json={"answers": [{"questionId": q1, "selectedOptions": ["C"]}]},
    )
    assert r.status_code == 200
    assert r.json()["correctCount"] == 0


async def test_mistake_retry_includes_skipped_and_resumes(client, monkeypatch, tmp_path: Path):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)
    q1 = str(export_uuid("question", Q1))
    q2 = str(export_uuid("question", Q2))
    start = await client.post("/api/v1/attempts", json={"kind": "exam", "exam": "bba-2020-2021"})
    exam_attempt_id = start.json()["id"]
    sub = await client.post(
        f"/api/v1/attempts/{exam_attempt_id}/submit",
        json={"answers": [{"questionId": q1, "selectedOptions": ["C"]}]},  # q2 left blank
    )
    assert sub.json()["wrongCount"] == 0
    assert sub.json()["blankCount"] == 1

    retry = await client.post(
        "/api/v1/attempts", json={"kind": "mistake_retry", "sourceAttemptId": exam_attempt_id}
    )
    assert retry.status_code == 200, retry.text
    assert retry.json()["questionIds"] == [q2]

    again = await client.post(
        "/api/v1/attempts", json={"kind": "mistake_retry", "sourceAttemptId": exam_attempt_id}
    )
    assert again.json()["id"] == retry.json()["id"]


async def test_exam_attempt_summary(client, monkeypatch, tmp_path: Path):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)
    q1 = str(export_uuid("question", Q1))
    exam_id = str(export_uuid("exam", "bba-2020-2021"))

    first = await client.post("/api/v1/attempts", json={"kind": "exam", "exam": "bba-2020-2021"})
    await client.post(f"/api/v1/attempts/{first.json()['id']}/submit", json={"answers": []})
    second = await client.post(
        "/api/v1/attempts", json={"kind": "exam", "exam": "bba-2020-2021", "resume": False}
    )
    await client.post(
        f"/api/v1/attempts/{second.json()['id']}/submit",
        json={"answers": [{"questionId": q1, "selectedOptions": ["C"]}]},
    )
    active = await client.post(
        "/api/v1/attempts", json={"kind": "exam", "exam": "bba-2020-2021", "resume": False}
    )

    r = await client.get("/api/v1/attempts/exam-summary")
    assert r.status_code == 200, r.text
    rows = r.json()
    assert len(rows) == 1
    row = rows[0]
    assert row["examId"] == exam_id
    assert row["submittedCount"] == 2
    assert row["best"]["id"] == second.json()["id"]
    assert row["active"]["id"] == active.json()["id"]
    assert [a["id"] for a in row["recent"]] == [second.json()["id"], first.json()["id"]]

    only = await client.get("/api/v1/attempts/exam-summary", params={"exam": "mba-2024-dec"})
    assert only.json() == []


async def test_batch_question_groups(client, monkeypatch, tmp_path: Path):
    await _seed(tmp_path)
    exam = (await client.get("/api/v1/exams/bba-2020-2021")).json()
    group_ids = [g["id"] for g in exam["groups"]]
    r = await client.get("/api/v1/questions/groups", params={"ids": group_ids})
    assert r.status_code == 200, r.text
    assert {g["id"] for g in r.json()} == set(group_ids)
    for g in r.json():
        assert "solution" not in g

    # Premium papers' groups are withheld from users without Premium.
    async with get_sessionmaker()() as db:
        e = await db.get(Exam, export_uuid("exam", "bba-2020-2021"))
        assert e is not None
        e.access = AccessTier.premium
        await db.commit()
    r2 = await client.get("/api/v1/questions/groups", params={"ids": group_ids})
    assert r2.json() == []
