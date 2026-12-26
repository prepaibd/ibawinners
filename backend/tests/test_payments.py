from datetime import UTC, datetime, timedelta
from pathlib import Path

from sqlalchemy import select

from app.db.session import get_sessionmaker
from app.models import AccessTier, Exam, Plan, User
from app.services.ingestion import ingest_export
from tests.content_fixtures import build_mini_export
from tests.helpers import google_login


async def test_payment_config_only_quarterly_and_halfyear(client):
    r = await client.get("/api/v1/payments/config")
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["currency"] == "BDT"
    plan_ids = [p["id"] for p in data["plans"]]
    assert plan_ids == ["quarterly", "halfyear"]
    assert data["plans"][0]["priceBdt"] == 799
    assert data["plans"][0]["durationDays"] == 90
    assert data["plans"][1]["priceBdt"] == 1499
    assert data["plans"][1]["durationDays"] == 180

    methods = {m["method"]: m for m in data["methods"]}
    assert methods["bkash"]["number"] == "01700000001"
    assert methods["bkash"]["enabled"] is True
    assert methods["nagad"]["number"] == "01800000002"
    assert methods["nagad"]["enabled"] is True


async def test_submit_payment_validation_and_duplicates(client, monkeypatch):
    await google_login(
        client, monkeypatch, sub="u-1", email="student1@example.com", name="Student 1"
    )

    # Monthly is rejected as an invalid plan
    r = await client.post(
        "/api/v1/payments",
        json={
            "plan": "monthly",
            "method": "bkash",
            "amountBdt": 299,
            "senderPhone": "01712345678",
            "transactionId": "TRX123456",
        },
    )
    assert r.status_code == 422

    # Amount lower than plan price is rejected
    r = await client.post(
        "/api/v1/payments",
        json={
            "plan": "quarterly",
            "method": "bkash",
            "amountBdt": 500,
            "senderPhone": "01712345678",
            "transactionId": "TRX123456",
        },
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == "amount_too_low"

    # Invalid BD phone is rejected
    r = await client.post(
        "/api/v1/payments",
        json={
            "plan": "quarterly",
            "method": "bkash",
            "amountBdt": 799,
            "senderPhone": "12345",
            "transactionId": "TRX123456",
        },
    )
    assert r.status_code == 422

    # Valid submission normalizes +88 phone and uppercase TrxID
    r = await client.post(
        "/api/v1/payments",
        json={
            "plan": "quarterly",
            "method": "bkash",
            "amountBdt": 799,
            "senderPhone": "+88 01712-345678",
            "transactionId": "bka7x92m1p",
        },
    )
    assert r.status_code == 201, r.text
    created = r.json()
    assert created["senderPhone"] == "01712345678"
    assert created["transactionId"] == "BKA7X92M1P"
    assert created["status"] == "pending"
    assert created["expectedAmountBdt"] == 799

    # Same user cannot submit a second pending payment
    r = await client.post(
        "/api/v1/payments",
        json={
            "plan": "halfyear",
            "method": "nagad",
            "amountBdt": 1499,
            "senderPhone": "01812345678",
            "transactionId": "NGD9988776",
        },
    )
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "pending_payment_exists"

    # User sees their submission in /payments/mine
    mine = await client.get("/api/v1/payments/mine")
    assert mine.status_code == 200
    assert len(mine.json()) == 1
    assert mine.json()[0]["id"] == created["id"]

    # Another user cannot reuse the same active TrxID (case-insensitive)
    await google_login(
        client, monkeypatch, sub="u-2", email="student2@example.com", name="Student 2"
    )
    r = await client.post(
        "/api/v1/payments",
        json={
            "plan": "quarterly",
            "method": "bkash",
            "amountBdt": 799,
            "senderPhone": "01912345678",
            "transactionId": "bka7x92m1p",
        },
    )
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "duplicate_transaction_id"


async def test_admin_reject_approve_extend_and_expiry(client, monkeypatch):
    # Regular student submits a payment
    await google_login(client, monkeypatch, sub="stu-1", email="stu@example.com", name="Stu")
    me = await client.get("/api/v1/me")
    assert me.status_code == 200
    assert me.json()["isAdmin"] is False
    assert me.json()["plan"] == "free"

    # Non-admin blocked from admin routes
    r = await client.get("/api/v1/admin/payments")
    assert r.status_code == 403
    assert r.json()["error"]["code"] == "admin_required"

    p1 = (
        await client.post(
            "/api/v1/payments",
            json={
                "plan": "quarterly",
                "method": "nagad",
                "amountBdt": 799,
                "senderPhone": "01811112222",
                "transactionId": "NGD111222",
            },
        )
    ).json()

    # Admin logs in and rejects first payment
    await google_login(client, monkeypatch, sub="adm-1", email="admin@example.com", name="Admin")
    admin_me = await client.get("/api/v1/me")
    assert admin_me.json()["isAdmin"] is True

    listing = (await client.get("/api/v1/admin/payments?status=pending")).json()
    assert listing["pendingCount"] == 1
    assert listing["items"][0]["id"] == p1["id"]

    rej = await client.post(
        f"/api/v1/admin/payments/{p1['id']}/reject",
        json={"reviewNote": "TrxID not found in Nagad"},
    )
    assert rej.status_code == 200
    assert rej.json()["status"] == "rejected"
    assert rej.json()["reviewNote"] == "TrxID not found in Nagad"
    assert rej.json()["userPlan"] == "free"

    # Double review is rejected
    again = await client.post(f"/api/v1/admin/payments/{p1['id']}/approve")
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "payment_already_reviewed"

    # Student resubmits (even reusing TrxID now that previous was rejected) for halfyear
    await google_login(client, monkeypatch, sub="stu-1", email="stu@example.com", name="Stu")
    p2 = (
        await client.post(
            "/api/v1/payments",
            json={
                "plan": "halfyear",
                "method": "bkash",
                "amountBdt": 1499,
                "senderPhone": "01711112222",
                "transactionId": "NGD111222",
            },
        )
    ).json()
    assert p2["status"] == "pending"

    # Admin approves halfyear -> user becomes premium for ~180 days
    await google_login(client, monkeypatch, sub="adm-1", email="admin@example.com", name="Admin")
    appr = await client.post(f"/api/v1/admin/payments/{p2['id']}/approve")
    assert appr.status_code == 200, appr.text
    appr_data = appr.json()
    assert appr_data["status"] == "approved"
    assert appr_data["userPlan"] == "premium"
    granted = datetime.fromisoformat(appr_data["grantedUntil"])
    remaining = granted - datetime.now(UTC)
    assert timedelta(days=179) < remaining < timedelta(days=181)

    # Verify student now sees premium on /me
    await google_login(client, monkeypatch, sub="stu-1", email="stu@example.com", name="Stu")
    me_prem = (await client.get("/api/v1/me")).json()
    assert me_prem["plan"] == "premium"

    # Simulate expiry in the past -> next authenticated request automatically downgrades to free
    async with get_sessionmaker()() as db:
        stu = (await db.execute(select(User).where(User.email == "stu@example.com"))).scalar_one()
        stu.plan_renews_at = datetime.now(UTC) - timedelta(minutes=5)
        await db.commit()

    me_expired = (await client.get("/api/v1/me")).json()
    assert me_expired["plan"] == "free"
    async with get_sessionmaker()() as db:
        stu = (await db.execute(select(User).where(User.email == "stu@example.com"))).scalar_one()
        assert stu.plan == Plan.free


async def test_admin_toggle_exam_access(client, monkeypatch, tmp_path: Path):
    export_dir = build_mini_export(tmp_path / "export")
    async with get_sessionmaker()() as db:
        await ingest_export(db, export_dir)

    await google_login(client, monkeypatch, sub="adm-1", email="admin@example.com", name="Admin")
    exams = (await client.get("/api/v1/admin/exams")).json()
    assert len(exams) == 2
    target = exams[0]
    assert target["access"] == "free"

    upd = await client.patch(
        f"/api/v1/admin/exams/{target['id']}",
        json={"access": "premium"},
    )
    assert upd.status_code == 200
    assert upd.json()["access"] == "premium"

    # Non-premium user now gets 403 on that exam
    await google_login(client, monkeypatch, sub="u-free", email="free@example.com", name="Free")
    detail = await client.get(f"/api/v1/exams/{target['slug']}")
    assert detail.status_code == 403
    assert detail.json()["error"]["code"] == "premium_required"

    async with get_sessionmaker()() as db:
        exam = (await db.execute(select(Exam).where(Exam.slug == target["slug"]))).scalar_one()
        assert exam.access == AccessTier.premium
