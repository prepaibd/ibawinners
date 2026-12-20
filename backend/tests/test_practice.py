from pathlib import Path

from app.core.ids import export_uuid
from app.db.session import get_sessionmaker
from app.models import AccessTier, AnswerType, Exam, Question
from app.services.ingestion import ingest_export
from tests.content_fixtures import build_mini_export
from tests.helpers import google_login


async def _seed(tmp_path: Path) -> None:
    export_dir = build_mini_export(tmp_path / "export")
    async with get_sessionmaker()() as db:
        await ingest_export(db, export_dir)


async def test_practice_check_reveal_and_session_persistence(
    client, monkeypatch, tmp_path: Path
):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)

    q1_id = str(export_uuid("question", "bba-2020-2021-s1-q1"))
    q2_id = str(export_uuid("question", "bba-2020-2021-s2-q2"))
    q3_id = str(export_uuid("question", "mba-2024-dec-s1-q1"))

    # Empty answer without reveal -> 400
    r_empty = await client.post("/api/v1/practice/check", json={"questionId": q1_id})
    assert r_empty.status_code == 400
    assert r_empty.json()["error"]["code"] == "answer_required"

    # Correct single_choice with scopeKey -> persists session & entry + returns groupSolution
    r_ok = await client.post(
        "/api/v1/practice/check",
        json={
            "questionId": "bba-2020-2021-s1-q1",
            "selectedOptions": ["C"],
            "scopeKey": "topic/math/triangles",
            "sessionTitle": "Triangles Practice",
        },
    )
    assert r_ok.status_code == 200, r_ok.text
    ok = r_ok.json()
    assert ok["questionId"] == q1_id
    assert ok["result"] == "correct"
    assert ok["isCorrect"] is True
    assert ok["solution"]["correctOptions"] == ["C"]
    assert ok["groupSolution"] == {"bnMix": "Shared setup BN", "en": "Shared setup EN"}
    assert ok["scopeKey"] == "topic/math/triangles"

    # Reveal without submitting an answer -> result = "revealed"
    r_rev = await client.post(
        "/api/v1/practice/check",
        json={
            "questionId": q2_id,
            "reveal": True,
            "scopeKey": "topic/math/triangles",
        },
    )
    assert r_rev.status_code == 200
    assert r_rev.json()["result"] == "revealed"
    assert r_rev.json()["isCorrect"] is None

    # Free response numeric normalization ("25.0" == "25") + wrong check
    r_fr_wrong = await client.post(
        "/api/v1/practice/check",
        json={"questionId": q3_id, "answerText": "99", "scopeKey": "topic/math/triangles"},
    )
    assert r_fr_wrong.status_code == 200
    assert r_fr_wrong.json()["result"] == "wrong"
    assert r_fr_wrong.json()["isCorrect"] is False

    r_fr_ok = await client.post(
        "/api/v1/practice/check",
        json={"questionId": q3_id, "answerText": "25.0", "scopeKey": "topic/math/triangles"},
    )
    assert r_fr_ok.status_code == 200
    assert r_fr_ok.json()["result"] == "correct"
    assert r_fr_ok.json()["isCorrect"] is True
    # ...but the first recorded outcome (wrong) is what counts toward stats
    assert r_fr_ok.json()["recordedResult"] == "wrong"

    # Revealing a question that was already graded keeps its graded outcome
    r_rev_after = await client.post(
        "/api/v1/practice/check",
        json={"questionId": q1_id, "reveal": True, "scopeKey": "topic/math/triangles"},
    )
    assert r_rev_after.json()["result"] == "revealed"
    assert r_rev_after.json()["recordedResult"] == "correct"

    # List sessions -> accurate aggregated counts
    r_list = await client.get("/api/v1/practice/sessions")
    assert r_list.status_code == 200
    sessions = r_list.json()
    assert len(sessions) == 1
    s = sessions[0]
    assert s["scopeKey"] == "topic/math/triangles"
    assert s["title"] == "Triangles Practice"
    assert s["correctCount"] == 1
    assert s["revealedCount"] == 1
    assert s["wrongCount"] == 1
    assert s["answeredCount"] == 3
    # The question list grows with every check, so counts can never read "3/1 done"
    assert s["questionCount"] == 3

    # PUT session updates questionIds (accepts slugs & UUIDs), title, currentIndex
    r_put = await client.put(
        "/api/v1/practice/sessions/topic/math/triangles",
        json={
            "title": "Triangles Updated",
            "questionIds": ["bba-2020-2021-s1-q1", q2_id, q3_id],
            "currentIndex": 2,
        },
    )
    assert r_put.status_code == 200, r_put.text
    detail = r_put.json()
    assert detail["title"] == "Triangles Updated"
    assert detail["currentIndex"] == 2
    assert detail["questionIds"] == [q1_id, q2_id, q3_id]
    assert set(detail["entries"].keys()) == {q1_id, q2_id, q3_id}

    # GET session by scope_key with slashes
    r_get = await client.get("/api/v1/practice/sessions/topic/math/triangles")
    assert r_get.status_code == 200
    assert r_get.json()["entries"][q1_id]["result"] == "correct"

    # DELETE session
    r_del = await client.delete("/api/v1/practice/sessions/topic/math/triangles")
    assert r_del.status_code == 204
    r_gone = await client.get("/api/v1/practice/sessions/topic/math/triangles")
    # "Not started yet" is a normal state: 200 with null, not a 404 that logs console errors
    assert r_gone.status_code == 200
    assert r_gone.json() is None
    r_del2 = await client.delete("/api/v1/practice/sessions/topic/math/triangles")
    assert r_del2.status_code == 404


async def test_practice_check_open_ended_and_premium_gating(
    client, monkeypatch, tmp_path: Path
):
    await _seed(tmp_path)

    async with get_sessionmaker()() as db:
        q2 = await db.get(Question, export_uuid("question", "bba-2020-2021-s2-q2"))
        assert q2 is not None
        q2.answer_type = AnswerType.open_ended
        exam = await db.get(Exam, export_uuid("exam", "mba-2024-dec"))
        assert exam is not None
        exam.access = AccessTier.premium
        await db.commit()

    await google_login(client, monkeypatch)

    # open_ended returns result="done"
    r_oe = await client.post(
        "/api/v1/practice/check",
        json={"questionId": "bba-2020-2021-s2-q2", "answerText": "My written answer"},
    )
    assert r_oe.status_code == 200
    assert r_oe.json()["result"] == "done"
    assert r_oe.json()["isCorrect"] is None

    # Premium question blocked for free user
    r_prem = await client.post(
        "/api/v1/practice/check",
        json={"questionId": "mba-2024-dec-s1-q1", "answerText": "25"},
    )
    assert r_prem.status_code == 403
    assert r_prem.json()["error"]["code"] == "premium_required"


async def test_practice_outcomes_are_server_owned(client, monkeypatch, tmp_path: Path):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)
    q1_id = str(export_uuid("question", "bba-2020-2021-s1-q1"))
    q2_id = str(export_uuid("question", "bba-2020-2021-s2-q2"))
    scope = "topic/math/owned"

    # Reveal first, then answer correctly: verdict says correct, stats keep "revealed"
    await client.post(
        "/api/v1/practice/check", json={"questionId": q1_id, "reveal": True, "scopeKey": scope}
    )
    r = await client.post(
        "/api/v1/practice/check",
        json={"questionId": q1_id, "selectedOptions": ["C"], "scopeKey": scope},
    )
    assert r.json()["result"] == "correct"
    assert r.json()["recordedResult"] == "revealed"

    # PUT cannot write outcomes; it only saves drafts (selected options / text)
    r_put = await client.put(
        f"/api/v1/practice/sessions/{scope}",
        json={
            "title": "Owned",
            "questionIds": [q1_id, q2_id],
            "currentIndex": 1,
            "entries": [
                {"questionId": q1_id, "selectedOptions": ["C"], "result": "correct"},
                {"questionId": q2_id, "answerText": "draft essay", "result": "correct"},
            ],
        },
    )
    assert r_put.status_code == 200, r_put.text
    entries = r_put.json()["entries"]
    assert entries[q1_id]["result"] == "revealed"
    assert entries[q2_id]["result"] is None
    assert entries[q2_id]["answerText"] == "draft essay"

    sessions = (await client.get("/api/v1/practice/sessions")).json()
    s = next(x for x in sessions if x["scopeKey"] == scope)
    assert s["correctCount"] == 0
    assert s["revealedCount"] == 1
    assert s["answeredCount"] == 1  # drafts are not "answered"
    assert s["questionCount"] == 2


async def test_exam_scope_session_counts_against_whole_paper(
    client, monkeypatch, tmp_path: Path
):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)
    r = await client.post(
        "/api/v1/practice/check",
        json={
            "questionId": "bba-2020-2021-s1-q1",
            "selectedOptions": ["C"],
            "scopeKey": "exam/bba-2020-2021",
        },
    )
    assert r.status_code == 200, r.text
    sessions = (await client.get("/api/v1/practice/sessions")).json()
    s = next(x for x in sessions if x["scopeKey"] == "exam/bba-2020-2021")
    async with get_sessionmaker()() as db:
        from sqlalchemy import func, select

        total = (
            await db.execute(
                select(func.count())
                .select_from(Question)
                .where(Question.exam_id == export_uuid("exam", "bba-2020-2021"))
            )
        ).scalar_one()
    assert s["answeredCount"] == 1
    assert s["questionCount"] == total
