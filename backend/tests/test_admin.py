import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from sqlalchemy import func, select

from app.core.ids import export_uuid
from app.db.session import get_sessionmaker
from app.models import Bookmark, Plan, QuestionReport, Session, User
from app.services.ingestion import ingest_export
from tests.content_fixtures import build_mini_export
from tests.helpers import google_login

A = "/api/v1/admin"
Q1, Q2, Q3 = "bba-2020-2021-s1-q1", "bba-2020-2021-s2-q2", "mba-2024-dec-s1-q1"


def qid(slug: str) -> str:
    return str(export_uuid("question", slug))


async def as_admin(client, monkeypatch) -> None:
    r = await google_login(
        client, monkeypatch, sub="adm-1", email="admin@example.com", name="Admin"
    )
    assert "error" not in r.headers["location"]


async def as_student(client, monkeypatch, name: str) -> str:
    """Sign in as <name>@example.com and return the user id."""
    r = await google_login(
        client, monkeypatch, sub=f"stu-{name}", email=f"{name}@example.com", name=name.title()
    )
    assert "error" not in r.headers["location"], r.headers["location"]
    return (await client.get("/api/v1/me")).json()["id"]


async def seed_content(tmp_path: Path) -> None:
    export_dir = build_mini_export(tmp_path / "export")
    async with get_sessionmaker()() as db:
        await ingest_export(db, export_dir)


async def save(client, slug: str, note: str | None = None) -> None:
    r = await client.post(
        "/api/v1/bookmarks", json={"itemType": "question", "itemId": slug, "note": note}
    )
    assert r.status_code in (200, 201), r.text


async def practise(client, slug: str, *, scope: str = "s", **answer) -> None:
    r = await client.post(
        "/api/v1/practice/check", json={"questionId": slug, "scopeKey": scope, **answer}
    )
    assert r.status_code == 200, r.text


async def set_user(user_id: str, **values) -> None:
    async with get_sessionmaker()() as db:
        user = await db.get(User, uuid.UUID(user_id))
        for k, v in values.items():
            setattr(user, k, v)
        await db.commit()


def days_left(iso: str) -> float:
    return (datetime.fromisoformat(iso) - datetime.now(UTC)) / timedelta(days=1)


def code(r) -> str:
    return r.json()["error"]["code"]


ID = str(uuid.UUID(int=1))
ROUTES = [
    ("GET", "/users", None),
    ("POST", "/users", {"name": "X", "email": "x@example.com"}),
    ("GET", f"/users/{ID}", None),
    ("PATCH", f"/users/{ID}", {"plan": "free"}),
    ("DELETE", f"/users/{ID}", None),
    ("GET", f"/users/{ID}/saved-questions", None),
    ("GET", "/saved-questions", None),
    ("GET", "/saved-questions/hotspots", None),
    ("GET", f"/saved-questions/hotspots/{ID}/savers", None),
    ("GET", "/reports", None),
    ("PATCH", f"/reports/{ID}", {"status": "resolved"}),
]


async def test_all_routes_require_admin(client, monkeypatch):
    for method, path, body in ROUTES:
        r = await client.request(method, A + path, json=body)
        assert r.status_code == 401, (method, path)
    await as_student(client, monkeypatch, "ann")
    for method, path, body in ROUTES:
        r = await client.request(method, A + path, json=body)
        assert (r.status_code, code(r)) == (403, "admin_required"), (method, path)


async def test_unknown_ids_are_404(client, monkeypatch):
    await as_admin(client, monkeypatch)
    for method, path, body in ROUTES:
        if ID in path:
            r = await client.request(method, A + path, json=body)
            assert r.status_code == 404, (method, path, r.text)


async def test_mutations_reject_foreign_origin(client, monkeypatch):
    await as_admin(client, monkeypatch)
    r = await client.post(
        f"{A}/users",
        json={"name": "X", "email": "x@example.com"},
        headers={"Origin": "https://evil.example"},
    )
    assert (r.status_code, code(r)) == (403, "csrf_failed")


async def test_added_premium_user_keeps_plan_on_google_login(client, monkeypatch):
    await as_admin(client, monkeypatch)
    r = await client.post(
        f"{A}/users",
        json={
            "name": "  Rafi  ",
            "email": " Rafi@Example.com",
            "program": "bba",
            "plan": "premium",
            "durationDays": 90,
        },
    )
    assert r.status_code == 201, r.text
    created = r.json()
    assert (created["name"], created["email"]) == ("Rafi", "rafi@example.com")
    assert created["effectivePlan"] == "premium"
    assert 89.9 < days_left(created["planRenewsAt"]) <= 90

    dup = await client.post(f"{A}/users", json={"name": "Dup", "email": "RAFI@example.com"})
    assert (dup.status_code, code(dup)) == (409, "email_already_exists")

    assert await as_student(client, monkeypatch, "rafi") == created["id"]
    me = (await client.get("/api/v1/me")).json()
    assert (me["plan"], me["program"], me["name"]) == ("premium", "bba", "Rafi")
    assert me["planRenewsAt"] == created["planRenewsAt"]


@pytest.mark.parametrize(
    "extra",
    [
        {"email": "not-an-email"},
        {"name": "   "},
        {"plan": "free", "durationDays": 30},
        {"plan": "premium", "durationDays": 0},
        {"plan": "premium", "planRenewsAt": "2020-01-01T00:00:00Z"},
        {"plan": "premium", "durationDays": 30, "planRenewsAt": "2090-01-01T00:00:00Z"},
    ],
)
async def test_add_user_validation(client, monkeypatch, extra):
    await as_admin(client, monkeypatch)
    r = await client.post(f"{A}/users", json={"name": "X", "email": "x@example.com", **extra})
    assert r.status_code == 422, r.text


async def test_plan_management(client, monkeypatch):
    uid = await as_student(client, monkeypatch, "ann")
    await as_admin(client, monkeypatch)

    async def patch(**body):
        r = await client.patch(f"{A}/users/{uid}", json=body)
        assert r.status_code == 200, r.text
        return r.json()

    # Upgrading without saying for how long is refused rather than granting lifetime access.
    r = await client.patch(f"{A}/users/{uid}", json={"plan": "premium"})
    assert (r.status_code, code(r)) == (400, "plan_duration_required")

    u = await patch(plan="premium", durationDays=30)
    assert u["effectivePlan"] == "premium" and 29.9 < days_left(u["planRenewsAt"]) <= 30
    u = await patch(durationDays=90)  # extends the active subscription
    assert 119.9 < days_left(u["planRenewsAt"]) <= 120
    u = await patch(name="Ann B", program="bba")  # unrelated edits leave the plan alone
    assert (u["name"], u["program"]) == ("Ann B", "bba")
    assert 119.9 < days_left(u["planRenewsAt"]) <= 120
    u = await patch(planRenewsAt="2090-01-01T00:00:00Z")
    assert u["planRenewsAt"].startswith("2090-01-01")
    u = await patch(clearPlanExpiry=True)
    assert (u["effectivePlan"], u["planRenewsAt"]) == ("premium", None)
    u = await patch(plan="free")
    assert (u["plan"], u["effectivePlan"], u["planRenewsAt"]) == ("free", "free", None)

    # An expired plan reads as Free at once, and renewing counts from now, not the old expiry.
    await set_user(
        uid, plan=Plan.premium, plan_renews_at=datetime.now(UTC) - timedelta(days=10)
    )
    u = (await client.get(f"{A}/users/{uid}")).json()
    assert (u["plan"], u["effectivePlan"]) == ("premium", "free")
    listing = (await client.get(f"{A}/users", params={"plan": "premium"})).json()
    assert listing["items"] == [] and listing["counts"]["premium"] == 0
    u = await patch(durationDays=30)
    assert 29.9 < days_left(u["planRenewsAt"]) <= 30

    bad = await client.patch(
        f"{A}/users/{uid}", json={"durationDays": 30, "clearPlanExpiry": True}
    )
    assert bad.status_code == 422


async def test_approving_payment_keeps_lifetime_premium(client, monkeypatch):
    uid = await as_student(client, monkeypatch, "ann")
    r = await client.post(
        "/api/v1/payments",
        json={
            "plan": "quarterly",
            "method": "bkash",
            "amountBdt": 799,
            "senderPhone": "01712345678",
            "transactionId": "TRX123456",
        },
    )
    await as_admin(client, monkeypatch)
    await client.patch(f"{A}/users/{uid}", json={"clearPlanExpiry": True})
    ok = await client.post(f"{A}/payments/{r.json()['id']}/approve")
    assert ok.status_code == 200, ok.text
    assert (ok.json()["userPlan"], ok.json()["userPlanRenewsAt"]) == ("premium", None)

    detail = (await client.get(f"{A}/users/{uid}")).json()
    assert [p["transactionId"] for p in detail["payments"]] == ["TRX123456"]


async def test_deactivate_logs_out_and_reactivate_restores(client, monkeypatch):
    uid = await as_student(client, monkeypatch, "ann")
    student_cookies = dict(client.cookies)
    await as_admin(client, monkeypatch)
    r = await client.patch(f"{A}/users/{uid}", json={"isActive": False})
    assert r.status_code == 200 and r.json()["isActive"] is False

    async with get_sessionmaker()() as db:
        live = await db.scalar(
            select(func.count())
            .select_from(Session)
            .where(Session.user_id == uuid.UUID(uid), Session.revoked_at.is_(None))
        )
        assert live == 0

    client.cookies.clear()
    cookie = "; ".join(f"{k}={v}" for k, v in student_cookies.items())
    assert (await client.get("/api/v1/me", headers={"Cookie": cookie})).status_code == 401
    refresh = await client.post("/api/v1/auth/refresh", headers={"Cookie": cookie})
    assert refresh.status_code == 401
    client.cookies.clear()
    blocked = await google_login(
        client, monkeypatch, sub="stu-ann", email="ann@example.com", name="Ann"
    )
    assert "account_disabled" in blocked.headers["location"]

    await as_admin(client, monkeypatch)
    r = await client.patch(f"{A}/users/{uid}", json={"isActive": True})
    assert r.json()["isActive"] is True
    assert await as_student(client, monkeypatch, "ann") == uid


async def test_admins_cannot_be_deactivated_or_deleted(client, monkeypatch):
    from app.core.config import get_settings

    other = await as_student(client, monkeypatch, "boss")
    monkeypatch.setattr(get_settings(), "admin_emails", "admin@example.com, Boss@example.com")
    await as_admin(client, monkeypatch)
    me = (await client.get("/api/v1/me")).json()["id"]
    for uid in (me, other):
        r = await client.patch(f"{A}/users/{uid}", json={"isActive": False})
        assert (r.status_code, code(r)) == (400, "cannot_deactivate_admin")
        r = await client.delete(f"{A}/users/{uid}")
        assert (r.status_code, code(r)) == (400, "cannot_delete_admin")
        assert (await client.get(f"{A}/users/{uid}")).json()["isActive"] is True


async def test_delete_user_cascades_but_keeps_reports(client, monkeypatch, tmp_path):
    await seed_content(tmp_path)
    uid = await as_student(client, monkeypatch, "ann")
    await save(client, Q1, "my note")
    await practise(client, Q1, selectedOptions=["A"])
    r = await client.post("/api/v1/reports", json={"questionId": Q1, "reason": "typo"})
    assert r.status_code == 204

    await as_admin(client, monkeypatch)
    assert (await client.delete(f"{A}/users/{uid}")).status_code == 204
    assert (await client.get(f"{A}/users/{uid}")).status_code == 404
    async with get_sessionmaker()() as db:
        for model in (Bookmark, Session):
            n = await db.scalar(
                select(func.count()).select_from(model).where(model.user_id == uuid.UUID(uid))
            )
            assert n == 0, model
        report = (await db.execute(select(QuestionReport))).scalar_one()
        assert report.user_id is None
    listed = (await client.get(f"{A}/reports")).json()
    assert listed["items"][0]["user"] is None


async def test_list_users_filters_sorting_and_counts(client, monkeypatch, tmp_path):
    await seed_content(tmp_path)
    ann = await as_student(client, monkeypatch, "ann")
    await save(client, Q1)
    await save(client, Q2)
    bob = await as_student(client, monkeypatch, "bob")
    await save(client, Q1)
    await as_admin(client, monkeypatch)
    await client.patch(f"{A}/users/{ann}", json={"clearPlanExpiry": True, "program": "bba"})
    await client.patch(f"{A}/users/{bob}", json={"isActive": False})

    async def emails(**params):
        data = (await client.get(f"{A}/users", params=params)).json()
        return [u["email"].split("@")[0] for u in data["items"]]

    data = (await client.get(f"{A}/users")).json()
    assert data["counts"] == {"total": 3, "active": 2, "inactive": 1, "premium": 1, "free": 2}
    assert {u["email"]: u["isAdmin"] for u in data["items"]}["admin@example.com"] is True
    assert await emails(sort="newest") == ["admin", "bob", "ann"]
    assert await emails(sort="name") == ["admin", "ann", "bob"]
    assert await emails(sort="saved") == ["ann", "bob", "admin"]
    assert await emails(q="ANN") == ["ann"]
    assert await emails(q="%") == []  # wildcards are literal
    assert await emails(plan="premium") == ["ann"]
    assert await emails(plan="free") == ["admin", "bob"]
    assert await emails(status="inactive") == ["bob"]
    assert await emails(program="bba") == ["ann"]

    page = (await client.get(f"{A}/users", params={"limit": 2})).json()
    assert (len(page["items"]), page["total"], page["hasMore"]) == (2, 3, True)
    page = (await client.get(f"{A}/users", params={"limit": 2, "offset": 2})).json()
    assert (len(page["items"]), page["hasMore"]) == (1, False)


async def test_user_detail_activity(client, monkeypatch, tmp_path):
    await seed_content(tmp_path)
    uid = await as_student(client, monkeypatch, "ann")
    await save(client, Q1)
    for kind, ref in (("topic", "triangles"), ("key_term", "averse")):
        await client.post("/api/v1/bookmarks", json={"itemType": kind, "itemId": ref})
    await practise(client, Q1, selectedOptions=["C"])  # triangles: right
    await practise(client, Q3, answerText="99")  # triangles: wrong
    await practise(client, Q2, selectedOptions=["B"])  # synonyms: wrong, but only one answer

    await as_admin(client, monkeypatch)
    d = (await client.get(f"{A}/users/{uid}")).json()
    assert (d["savedQuestionsCount"], d["savedTopicsCount"], d["savedTermsCount"]) == (1, 1, 1)
    assert (d["practiceSolvedCount"], d["wrongAnswersCount"], d["attemptsCount"]) == (3, 2, 0)
    assert [(t["topicName"], t["accuracy"], t["attempted"]) for t in d["weakTopics"]] == [
        ("Triangles", 50.0, 2)
    ]


async def test_saved_questions_and_hotspots(client, monkeypatch, tmp_path):
    await seed_content(tmp_path)
    ann = await as_student(client, monkeypatch, "ann")
    await save(client, Q1, "why 50?")
    await save(client, Q2)
    await practise(client, Q1, selectedOptions=["C"], scope="old")
    # A later timed attempt gets it wrong: the latest verdict wins.
    attempt = (
        await client.post("/api/v1/attempts", json={"kind": "exam", "exam": "bba-2020-2021"})
    ).json()
    answered = await client.patch(
        f"/api/v1/attempts/{attempt['id']}/answers",
        json={"answers": [{"questionId": qid(Q1), "selectedOptions": ["A"]}]},
    )
    assert answered.status_code == 200, answered.text
    submitted = await client.post(f"/api/v1/attempts/{attempt['id']}/submit")
    assert submitted.status_code == 200, submitted.text
    bob = await as_student(client, monkeypatch, "bob")
    await save(client, Q1, "tricky ladder")
    await practise(client, Q1, selectedOptions=["C"])
    await as_student(client, monkeypatch, "cat")
    await save(client, Q1)

    await as_admin(client, monkeypatch)

    # One student's list
    mine = (await client.get(f"{A}/users/{ann}/saved-questions")).json()
    assert mine["total"] == 2
    verdicts = {i["question"]["slug"]: i["studentLastResult"] for i in mine["items"]}
    assert verdicts == {Q1: "wrong", Q2: "unattempted"}
    noted = await client.get(f"{A}/users/{ann}/saved-questions", params={"hasNote": True})
    assert [i["note"] for i in noted.json()["items"]] == ["why 50?"]

    # Hotspots
    hot = (await client.get(f"{A}/saved-questions/hotspots")).json()
    assert [(h["question"]["slug"], h["saveCount"], h["notesCount"]) for h in hot["items"]] == [
        (Q1, 3, 2),
        (Q2, 1, 0),
    ]
    assert hot["items"][0]["recentNotes"] == ["tricky ladder", "why 50?"]
    assert hot["items"][0]["wrongRate"] == 33.3
    assert hot["items"][1]["wrongRate"] is None

    savers = (await client.get(f"{A}/saved-questions/hotspots/{qid(Q1)}/savers")).json()
    assert [(s["userName"], s["note"], s["studentLastResult"]) for s in savers["savers"]] == [
        ("Cat", None, "unattempted"),
        ("Bob", "tricky ladder", "correct"),
        ("Ann", "why 50?", "wrong"),
    ]

    # The timeframe applies to the ranking and to the expanded student list alike.
    async with get_sessionmaker()() as db:
        old = (
            await db.execute(
                select(Bookmark).where(
                    Bookmark.user_id == uuid.UUID(bob), Bookmark.item_id == uuid.UUID(qid(Q1))
                )
            )
        ).scalar_one()
        old.created_at = datetime.now(UTC) - timedelta(days=20)
        await db.commit()
    week = (await client.get(f"{A}/saved-questions/hotspots", params={"days": 7})).json()
    assert (week["items"][0]["saveCount"], week["items"][0]["recentNotes"]) == (2, ["why 50?"])
    week_savers = await client.get(
        f"{A}/saved-questions/hotspots/{qid(Q1)}/savers", params={"days": 7}
    )
    assert [s["userName"] for s in week_savers.json()["savers"]] == ["Cat", "Ann"]

    # Feed and its filters
    async def feed(**params):
        r = await client.get(f"{A}/saved-questions", params=params)
        assert r.status_code == 200, r.text
        return [(i["userName"], i["question"]["slug"]) for i in r.json()["items"]]

    assert await feed() == [("Cat", Q1), ("Ann", Q2), ("Ann", Q1), ("Bob", Q1)]
    assert await feed(hasNote=True) == [("Ann", Q1), ("Bob", Q1)]
    assert await feed(subject="language") == [("Ann", Q2)]
    assert await feed(topic="synonyms") == [("Ann", Q2)]
    assert await feed(topic=str(export_uuid("topic", "synonyms"))) == [("Ann", Q2)]
    assert await feed(difficulty="medium") == [("Ann", Q2)]
    assert await feed(exam="mba-2024-dec") == []
    assert await feed(q="LADDER", hasNote=True) == [("Ann", Q1), ("Bob", Q1)]
    assert await feed(q="tricky") == [("Bob", Q1)]
    assert await feed(q="cat@example") == [("Cat", Q1)]
    hot_lang = await client.get(f"{A}/saved-questions/hotspots", params={"subject": "language"})
    assert [h["question"]["slug"] for h in hot_lang.json()["items"]] == [Q2]


async def test_question_report_triage(client, monkeypatch, tmp_path):
    await seed_content(tmp_path)
    await as_student(client, monkeypatch, "ann")
    for slug, reason in ((Q1, "wrong_answer"), (Q2, "typo")):
        r = await client.post(
            "/api/v1/reports", json={"questionId": slug, "reason": reason, "note": "please check"}
        )
        assert r.status_code == 204

    await as_admin(client, monkeypatch)
    data = (await client.get(f"{A}/reports")).json()
    assert (data["openCount"], data["resolvedCount"], data["total"]) == (2, 0, 2)
    target = next(i for i in data["items"] if i["reason"] == "wrong_answer")
    assert target["user"]["email"] == "ann@example.com"
    assert (target["question"]["slug"], target["status"]) == (Q1, "open")

    url = f"{A}/reports/{target['id']}"
    done = (await client.patch(url, json={"status": "resolved", "adminNote": " fixed "})).json()
    assert (done["status"], done["adminNote"]) == ("resolved", "fixed")
    assert done["resolvedAt"] is not None

    assert [i["reason"] for i in (await client.get(f"{A}/reports")).json()["items"]] == ["typo"]
    resolved = (await client.get(f"{A}/reports", params={"status": "resolved"})).json()
    assert [i["id"] for i in resolved["items"]] == [target["id"]]
    assert (await client.get(f"{A}/reports", params={"status": "all"})).json()["total"] == 2

    reopened = (await client.patch(url, json={"status": "open"})).json()
    assert (reopened["status"], reopened["resolvedAt"]) == ("open", None)
    assert reopened["adminNote"] == "fixed"  # omitted, so kept
    assert (await client.patch(url, json={"status": "nope"})).status_code == 422
