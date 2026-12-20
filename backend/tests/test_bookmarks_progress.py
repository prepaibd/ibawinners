from datetime import UTC, date, datetime
from pathlib import Path

from app.core.ids import export_uuid
from app.db.session import get_sessionmaker
from app.services.ingestion import ingest_export
from app.services.progress import compute_streak
from tests.content_fixtures import build_mini_export
from tests.helpers import google_login


async def _seed(tmp_path: Path) -> None:
    export_dir = build_mini_export(tmp_path / "export")
    async with get_sessionmaker()() as db:
        await ingest_export(db, export_dir)


def test_dhaka_timezone_streak_calculation():
    # Asia/Dhaka is UTC+6:
    # 2026-12-17 18:30 UTC == 2026-12-18 00:30+06 (Dec 18 Dhaka)
    # 2026-12-16 20:00 UTC == 2026-12-17 02:00+06 (Dec 17 Dhaka)
    # 2026-12-15 23:00 UTC == 2026-12-16 05:00+06 (Dec 16 Dhaka)
    # 2026-12-10 10:00 UTC == 2026-12-10 16:00+06 (Dec 10 Dhaka)
    now = datetime(2026, 12, 18, 6, 0, tzinfo=UTC)  # Dec 18 12:00 Dhaka
    timestamps = [
        datetime(2026, 12, 10, 10, 0, tzinfo=UTC),
        datetime(2026, 12, 15, 23, 0, tzinfo=UTC),
        datetime(2026, 12, 16, 20, 0, tzinfo=UTC),
        datetime(2026, 12, 17, 18, 30, tzinfo=UTC),
    ]
    streak = compute_streak(timestamps, now=now)
    assert streak.timezone == "Asia/Dhaka"
    assert streak.current_days == 3
    assert streak.longest_days == 3
    assert streak.active_days_last_30 == 4
    assert streak.last_active_date == date(2026, 12, 18)

    # Studying yesterday keeps streak alive; missing 2 days resets current_days to 0
    next_day = datetime(2026, 12, 19, 6, 0, tzinfo=UTC)
    assert compute_streak(timestamps, now=next_day).current_days == 3

    two_days_later = datetime(2026, 12, 20, 6, 0, tzinfo=UTC)
    s_broken = compute_streak(timestamps, now=two_days_later)
    assert s_broken.current_days == 0
    assert s_broken.longest_days == 3


async def test_bookmarks_crud_hydration_and_isolation(client, monkeypatch, tmp_path: Path):
    await _seed(tmp_path)
    await google_login(client, monkeypatch, sub="u-1", email="u1@example.com", name="User 1")

    q1_uuid = str(export_uuid("question", "bba-2020-2021-s1-q1"))
    t_tri_uuid = str(export_uuid("topic", "triangles"))
    kt_uuid = str(export_uuid("key_term", "averse"))

    # Create bookmarks using slug / term -> canonical UUID stored + hydrated preview returned
    r_q = await client.post(
        "/api/v1/bookmarks",
        json={"itemType": "question", "itemId": "bba-2020-2021-s1-q1", "note": "Review pythagoras"},
    )
    assert r_q.status_code == 201, r_q.text
    bq = r_q.json()
    assert bq["itemId"] == q1_uuid
    assert bq["note"] == "Review pythagoras"
    assert bq["preview"]["slug"] == "bba-2020-2021-s1-q1"
    assert bq["preview"]["examSlug"] == "bba-2020-2021"
    assert "solution" not in bq["preview"]

    r_t = await client.post(
        "/api/v1/bookmarks",
        json={"itemType": "topic", "itemId": "triangles"},
    )
    assert r_t.status_code == 201
    bt = r_t.json()
    assert bt["itemId"] == t_tri_uuid
    assert bt["preview"]["name"] == "Triangles"
    assert bt["preview"]["subjectSlug"] == "mathematics"

    r_kt = await client.post(
        "/api/v1/bookmarks",
        json={"itemType": "key_term", "itemId": "AVERSE"},
    )
    assert r_kt.status_code == 201
    bkt = r_kt.json()
    assert bkt["itemId"] == kt_uuid
    assert bkt["preview"]["term"] == "averse"

    # Idempotent upsert updates note without creating duplicate
    r_q2 = await client.post(
        "/api/v1/bookmarks",
        json={"itemType": "question", "itemId": q1_uuid, "note": "Updated note"},
    )
    assert r_q2.status_code == 201
    assert r_q2.json()["id"] == bq["id"]
    assert r_q2.json()["note"] == "Updated note"

    # Invalid target -> 404
    r_missing = await client.post(
        "/api/v1/bookmarks",
        json={"itemType": "topic", "itemId": "nonexistent-topic"},
    )
    assert r_missing.status_code == 404

    # List all bookmarks (batch-hydrated) and filter by itemType
    r_all = await client.get("/api/v1/bookmarks")
    assert r_all.status_code == 200
    assert r_all.json()["total"] == 3
    assert all(item["preview"] is not None for item in r_all.json()["items"])

    r_only_q = await client.get("/api/v1/bookmarks", params={"itemType": "question"})
    assert r_only_q.status_code == 200
    assert r_only_q.json()["total"] == 1
    assert r_only_q.json()["items"][0]["id"] == bq["id"]

    # Delete by item (using slug/term) & delete by bookmark id
    r_del_item = await client.delete(
        "/api/v1/bookmarks/by-item",
        params={"itemType": "topic", "itemId": "triangles"},
    )
    assert r_del_item.status_code == 204
    assert (await client.get("/api/v1/bookmarks")).json()["total"] == 2

    # User 2 cannot delete User 1's bookmark
    await google_login(client, monkeypatch, sub="u-2", email="u2@example.com", name="User 2")
    assert (await client.delete(f"/api/v1/bookmarks/{bq['id']}")).status_code == 404
    assert (await client.get("/api/v1/bookmarks")).json()["total"] == 0

    # Back to User 1 -> delete by ID works
    await google_login(client, monkeypatch, sub="u-1", email="u1@example.com", name="User 1")
    assert (await client.delete(f"/api/v1/bookmarks/{bq['id']}")).status_code == 204
    assert (await client.delete(f"/api/v1/bookmarks/{bq['id']}")).status_code == 404


async def test_progress_overview_weak_topics_and_topic_mastery(
    client, monkeypatch, tmp_path: Path
):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)

    q1_id = str(export_uuid("question", "bba-2020-2021-s1-q1"))  # triangles (math)
    q2_id = str(export_uuid("question", "bba-2020-2021-s2-q2"))  # synonyms (lang)
    q3_id = str(export_uuid("question", "mba-2024-dec-s1-q1"))  # triangles (math)

    # Empty state overview
    r_empty = await client.get("/api/v1/progress/overview")
    assert r_empty.status_code == 200
    empty = r_empty.json()
    assert empty["totalAnswered"] == 0
    assert empty["accuracy"] is None
    assert empty["weakTopics"] == []
    assert empty["streak"]["currentDays"] == 0

    # 1) Submit a timed attempt on BBA exam: q1 wrong (triangles), q2 correct (synonyms)
    r_att = await client.post("/api/v1/attempts", json={"kind": "exam", "exam": "bba-2020-2021"})
    att_id = r_att.json()["id"]
    r_sub = await client.post(
        f"/api/v1/attempts/{att_id}/submit",
        json={
            "answers": [
                {"questionId": q1_id, "selectedOptions": ["A"]},  # wrong (triangles #1)
                {"questionId": q2_id, "selectedOptions": ["A"]},  # correct (synonyms #1)
            ]
        },
    )
    assert r_sub.status_code == 200

    # 2) Untimed practice checks with scopeKey: q3 wrong + q1 correct -> triangles now has 3 graded
    #    attempts (1 correct, 2 wrong -> 33.3% accuracy), synonyms has 1 graded (100%).
    r_p1 = await client.post(
        "/api/v1/practice/check",
        json={"questionId": q3_id, "answerText": "999", "scopeKey": "drill:triangles"},
    )
    assert r_p1.status_code == 200 and r_p1.json()["result"] == "wrong"

    r_p2 = await client.post(
        "/api/v1/practice/check",
        json={"questionId": q1_id, "selectedOptions": ["C"], "scopeKey": "drill:triangles"},
    )
    assert r_p2.status_code == 200 and r_p2.json()["result"] == "correct"

    # Also a revealed practice entry (should NOT pollute accuracy/wrong counts)
    await client.post(
        "/api/v1/practice/check",
        json={"questionId": q2_id, "reveal": True, "scopeKey": "drill:triangles"},
    )

    # Check overview
    r_ov = await client.get("/api/v1/progress/overview")
    assert r_ov.status_code == 200, r_ov.text
    ov = r_ov.json()
    assert ov["totalAnswered"] == 4
    assert ov["totalCorrect"] == 2
    assert ov["totalWrong"] == 2
    assert ov["uniqueQuestionsSolved"] == 3
    assert ov["uniqueQuestionsCorrect"] == 2
    assert ov["accuracy"] == 50.0
    assert ov["submittedAttemptsCount"] == 1
    assert ov["streak"]["currentDays"] == 1
    assert len(ov["recentAttempts"]) == 1

    # Subject breakdown
    math_prog = next(s for s in ov["bySubject"] if s["subjectSlug"] == "mathematics")
    assert math_prog["attempted"] == 3
    assert math_prog["correct"] == 1
    assert math_prog["wrong"] == 2
    assert math_prog["accuracy"] == 33.3

    # Weak topics: only triangles has >= 3 attempts; synonyms (1 attempt) is excluded
    assert len(ov["weakTopics"]) == 1
    assert ov["weakTopics"][0]["topicSlug"] == "triangles"
    assert ov["weakTopics"][0]["accuracy"] == 33.3
    assert ov["weakTopics"][0]["masteryLevel"] == "needs_work"

    # GET /progress/topics filters & sorting
    r_topics = await client.get(
        "/api/v1/progress/topics",
        params={"attemptedOnly": "true", "sort": "accuracy_asc"},
    )
    assert r_topics.status_code == 200
    tlist = r_topics.json()
    assert [t["topicSlug"] for t in tlist] == ["triangles", "synonyms"]
    assert tlist[0]["masteryLevel"] == "needs_work"
    assert tlist[1]["masteryLevel"] == "strong"

    # Program filter (bba) scopes bank count & events to BBA only
    r_bba = await client.get(
        "/api/v1/progress/topics",
        params={"program": "bba", "subject": "mathematics"},
    )
    assert r_bba.status_code == 200
    bba_topics = r_bba.json()
    # study_only topic "circles" excluded by default
    assert [t["topicSlug"] for t in bba_topics] == ["triangles"]
    assert bba_topics[0]["totalQuestions"] == 1
    assert bba_topics[0]["attempted"] == 2  # q1 wrong in attempt + q1 correct in practice
    assert bba_topics[0]["accuracy"] == 50.0
    assert bba_topics[0]["coverage"] == 100.0
