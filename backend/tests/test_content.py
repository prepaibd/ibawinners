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


async def test_list_and_get_exam_never_leaks_solutions(client, tmp_path: Path):
    await _seed(tmp_path)

    r_list = await client.get("/api/v1/exams", params={"program": "bba"})
    assert r_list.status_code == 200
    exams = r_list.json()
    assert len(exams) == 1
    assert exams[0]["slug"] == "bba-2020-2021"
    assert len(exams[0]["sections"]) == 2

    # Fetch exam by slug
    r_detail = await client.get("/api/v1/exams/bba-2020-2021")
    assert r_detail.status_code == 200
    exam = r_detail.json()
    assert exam["id"] == str(export_uuid("exam", "bba-2020-2021"))
    assert len(exam["groups"]) == 2
    assert len(exam["questions"]) == 2

    # Security check: NO solution or answer key anywhere in active exam response
    for g in exam["groups"]:
        assert "solution" not in g
    for q in exam["questions"]:
        assert "solution" not in q
        assert "correctOptions" not in q
        assert "answerText" not in q

    # Media URL resolution check (no double /media/media)
    q1 = exam["questions"][0]
    assert q1["images"][0]["src"] == "/media/bba-2020-2021/q_p1_1.png"
    assert q1["images"][0]["svg"] == "/media/bba-2020-2021/q_p1_1.svg"

    # Fetch exam by UUID works identically
    r_uuid = await client.get(f"/api/v1/exams/{exam['id']}")
    assert r_uuid.status_code == 200
    assert r_uuid.json()["slug"] == "bba-2020-2021"


async def test_premium_exam_and_solution_gating(client, monkeypatch, tmp_path: Path):
    await _seed(tmp_path)

    # Mark MBA exam as premium
    async with get_sessionmaker()() as db:
        exam = await db.get(Exam, export_uuid("exam", "mba-2024-dec"))
        assert exam is not None
        exam.access = AccessTier.premium
        await db.commit()

    # Anonymous user gets 403 on premium exam and 401 on any solution,
    # but can still view content-safe analytics metadata (no stems/options/solutions).
    assert (await client.get("/api/v1/exams/mba-2024-dec")).status_code == 403
    assert (await client.get("/api/v1/questions/bba-2020-2021-s1-q1/solution")).status_code == 401
    r_anon_analytics = await client.get("/api/v1/exams/mba-2024-dec/analytics")
    assert r_anon_analytics.status_code == 200
    anon_body = r_anon_analytics.json()
    assert anon_body["slug"] == "mba-2024-dec"
    assert len(anon_body["questionStats"]) == 1
    assert "questions" not in anon_body
    assert "groups" not in anon_body
    assert "stem" not in anon_body["questionStats"][0]
    assert "options" not in anon_body["questionStats"][0]

    # Signed-in free user can view free question solution (with group solution + figures),
    # but gets 403 on premium exam and premium question solution
    await google_login(client, monkeypatch)
    r_free_sol = await client.get("/api/v1/questions/bba-2020-2021-s1-q1/solution")
    assert r_free_sol.status_code == 200
    sol_body = r_free_sol.json()
    assert sol_body["solution"]["correctOptions"] == ["C"]
    assert sol_body["solution"]["figures"][0]["svg"] == "/media/bba-2020-2021/s_p1_1.svg"
    assert sol_body["groupSolution"] == {"bnMix": "Shared setup BN", "en": "Shared setup EN"}

    assert (await client.get("/api/v1/exams/mba-2024-dec")).status_code == 403
    assert (await client.get("/api/v1/questions/mba-2024-dec-s1-q1/solution")).status_code == 403

    # Upgrade user to premium -> 200 on both
    async with get_sessionmaker()() as db:
        user = (await db.execute(select(User))).scalar_one()
        user.plan = Plan.premium
        await db.commit()

    assert (await client.get("/api/v1/exams/mba-2024-dec")).status_code == 200
    r_prem_sol = await client.get("/api/v1/questions/mba-2024-dec-s1-q1/solution")
    assert r_prem_sol.status_code == 200
    assert r_prem_sol.json()["solution"]["answerText"] == "25"


async def test_question_search_filters_and_key_terms(client, tmp_path: Path):
    await _seed(tmp_path)

    # Secondary topic filter: circles is secondary on mba-2024-dec-s1-q1
    r_with_sec = await client.get(
        "/api/v1/questions", params={"topic": "circles", "includeSecondary": "true"}
    )
    assert r_with_sec.status_code == 200
    assert r_with_sec.json()["total"] == 1
    assert r_with_sec.json()["items"][0]["slug"] == "mba-2024-dec-s1-q1"

    r_primary_only = await client.get(
        "/api/v1/questions", params={"topic": "circles", "includeSecondary": "false"}
    )
    assert r_primary_only.json()["total"] == 0

    # Full-text search + hasImage filter
    r_fts = await client.get(
        "/api/v1/questions", params={"q": "ladder triangle", "hasImage": "true"}
    )
    assert r_fts.status_code == 200
    assert [q["slug"] for q in r_fts.json()["items"]] == ["bba-2020-2021-s1-q1"]

    # Question detail includes secondary topics & key terms, no solution
    r_q2 = await client.get("/api/v1/questions/bba-2020-2021-s2-q2")
    assert r_q2.status_code == 200
    q2 = r_q2.json()
    assert q2["keyTerms"] == ["averse", "reluctant"]
    assert "solution" not in q2
    assert "solution" not in q2["group"]

    # Key terms list & detail (by term and by UUID)
    r_terms = await client.get("/api/v1/key-terms", params={"q": "aver"})
    assert r_terms.status_code == 200
    assert [t["term"] for t in r_terms.json()["items"]] == ["averse"]

    r_term = await client.get("/api/v1/key-terms/averse")
    assert r_term.status_code == 200
    assert r_term.json()["questions"][0]["slug"] == "bba-2020-2021-s2-q2"
