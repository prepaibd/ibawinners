from pathlib import Path

from app.core.ids import export_uuid
from app.db.session import get_sessionmaker
from app.services.ingestion import ingest_export
from tests.content_fixtures import build_mini_export


async def _seed(tmp_path: Path) -> None:
    export_dir = build_mini_export(tmp_path / "export")
    async with get_sessionmaker()() as db:
        await ingest_export(db, export_dir)


async def test_taxonomy_tree_and_program_counts(client, tmp_path: Path):
    await _seed(tmp_path)

    r = await client.get("/api/v1/taxonomy/tree")
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["version"] == "1.0.0"
    assert body["program"] is None
    assert [s["slug"] for s in body["subjects"]] == ["mathematics", "language"]
    assert body["subjects"][0]["id"] == str(export_uuid("subject", "mathematics"))
    assert body["subjects"][0]["questionCount"] == 2

    # Program-filtered live counts (MBA only has 1 math question, 0 language)
    r_mba = await client.get("/api/v1/taxonomy/tree", params={"program": "mba"})
    assert r_mba.status_code == 200
    mba_subjects = {s["slug"]: s for s in r_mba.json()["subjects"]}
    assert mba_subjects["mathematics"]["questionCount"] == 1
    assert mba_subjects["language"]["questionCount"] == 0
    circles = [
        t for t in mba_subjects["mathematics"]["modules"][0]["topics"] if t["slug"] == "circles"
    ][0]
    assert circles["secondaryCount"] == 1


async def test_topics_filter_and_detail_by_slug_or_uuid(client, tmp_path: Path):
    await _seed(tmp_path)

    r = await client.get(
        "/api/v1/taxonomy/topics",
        params={"subject": "mathematics", "includeStudyOnly": "false"},
    )
    assert r.status_code == 200
    assert [t["slug"] for t in r.json()] == ["triangles"]

    # Detail by slug
    r_slug = await client.get("/api/v1/taxonomy/topics/triangles")
    assert r_slug.status_code == 200
    detail = r_slug.json()
    assert detail["difficultyCounts"] == {"easy": 1, "medium": 0, "hard": 1}
    assert [st["slug"] for st in detail["subtopics"]] == ["pythagoras"]

    # Detail by UUID returns identical topic
    r_uuid = await client.get(f"/api/v1/taxonomy/topics/{detail['id']}")
    assert r_uuid.status_code == 200
    assert r_uuid.json()["slug"] == "triangles"


async def test_taxonomy_enums(client, tmp_path: Path):
    await _seed(tmp_path)
    r = await client.get("/api/v1/taxonomy/enums")
    assert r.status_code == 200
    body = r.json()
    assert body["difficulties"] == ["easy", "medium", "hard"]
    assert body["programs"] == ["bba", "mba"]
    assert len(body["questionTypes"]) == 2
