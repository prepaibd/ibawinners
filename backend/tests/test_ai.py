from pathlib import Path

import httpx
import pytest
from sqlalchemy import select

from app.core.config import get_settings
from app.core.ids import export_uuid
from app.db.session import get_sessionmaker
from app.models import (
    AccessTier,
    AiCache,
    AiMessage,
    AnswerType,
    Exam,
    Plan,
    Question,
    QuestionReport,
    QuestionStatus,
    User,
)
from app.services import gemini
from app.services.ingestion import ingest_export
from tests.content_fixtures import build_mini_export
from tests.helpers import google_login

Q1_SLUG = "bba-2020-2021-s1-q1"  # single_choice, correct=["C"], has group instruction + solution
Q2_SLUG = "bba-2020-2021-s2-q2"  # single_choice, correct=["A"]
Q3_SLUG = "mba-2024-dec-s1-q1"  # free_response, answer_text="25"


async def _seed(tmp_path: Path) -> None:
    export_dir = build_mini_export(tmp_path / "export")
    async with get_sessionmaker()() as db:
        await ingest_export(db, export_dir)


class Calls(list):
    """Tutor replies; title requests are recorded separately in `.titles`."""

    def __init__(self):
        super().__init__()
        self.titles: list[dict] = []
        self.title_reply: str | Exception = "IBA Study Plan"


@pytest.fixture
def fake_gemini(monkeypatch):
    calls = Calls()

    async def fake_generate(system, contents, **_):
        if system.startswith("Write a short title"):
            calls.titles.append({"system": system, "contents": contents})
            if isinstance(calls.title_reply, Exception):
                raise calls.title_reply
            return calls.title_reply
        calls.append({"system": system, "contents": contents})
        return f"reply #{len(calls)}"

    monkeypatch.setattr(gemini, "generate", fake_generate)
    return calls


async def ask(client, *, question_id: str = Q1_SLUG, **body):
    return await client.post("/api/v1/ai/ask", json={"questionId": question_id, **body})


async def general(client, **body):
    return await client.post("/api/v1/ai/ask", json=body)


async def test_signed_out_is_401(client):
    assert (await client.get("/api/v1/ai/usage")).status_code == 401
    assert (await ask(client, chip="explain")).status_code == 401
    r = await client.post("/api/v1/reports", json={"questionId": Q1_SLUG, "reason": "typo"})
    assert r.status_code == 401


async def test_usage_defaults_for_free_user(client, monkeypatch):
    await google_login(client, monkeypatch)
    r = await client.get("/api/v1/ai/usage")
    assert r.status_code == 200
    assert r.json() == {
        "available": True,
        "plan": "free",
        "messagesUsed": 0,
        "messagesLimit": 5,
        "messagesLeft": 5,
    }


async def test_chip_answers_are_db_backed_cached_and_uuid_slug_unified(
    client, monkeypatch, fake_gemini, tmp_path: Path
):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)
    q1_uuid = str(export_uuid("question", Q1_SLUG))

    # Ask by slug -> DB context loaded authoritatively (stem, options, group instruction & solution)
    first = await ask(client, question_id=Q1_SLUG, chip="explain")
    assert first.status_code == 200, first.text
    assert first.json()["reply"] == "reply #1" and first.json()["cached"] is False

    # Ask same question by canonical UUID -> hits exact same cache row AND same thread
    second = await ask(client, question_id=q1_uuid, chip="explain")
    assert second.status_code == 200
    assert second.json()["cached"] is True and second.json()["reply"] == "reply #1"
    assert second.json()["threadId"] == first.json()["threadId"]
    assert len(fake_gemini) == 1
    assert second.json()["usage"]["messagesUsed"] == 0

    call = fake_gemini[0]
    assert [c["role"] for c in call["contents"]] == ["user"]
    assert "A ladder leans against a wall forming a right triangle." in call["system"]
    assert "Official answer key: C" in call["system"]
    assert "Shared setup EN" in call["system"]
    assert "3-4-5 triple" in call["system"]
    assert "Reply in English." in call["system"]

    async with get_sessionmaker()() as db:
        row = (await db.execute(select(AiCache))).scalar_one()
        assert row.hits == 1 and row.model == "test-model"


async def test_cache_key_depends_on_language_content_hash_and_choice(
    client, monkeypatch, fake_gemini, tmp_path: Path
):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)

    await ask(client, chip="explain")
    r_bn = await ask(client, chip="explain", lang="bn")
    assert r_bn.json()["cached"] is False
    assert "Reply in Bangla" in fake_gemini[-1]["system"]
    assert "Shared setup BN" in fake_gemini[-1]["system"]
    assert "Pythagoras ব্যবহার করে উত্তর 50।" in fake_gemini[-1]["system"]

    # why_wrong depends on the chosen option; other chips ignore it.
    assert (await ask(client, chip="why_wrong", chosen="a")).json()["cached"] is False
    assert (await ask(client, chip="why_wrong", chosen="B")).json()["cached"] is False
    assert (await ask(client, chip="why_wrong", chosen="A")).json()["cached"] is True
    assert (await ask(client, chip="explain", chosen="B")).json()["cached"] is True
    assert "I chose option B" in fake_gemini[3]["contents"][0]["parts"][0]["text"]
    assert len(fake_gemini) == 4

    # Updating content_hash (re-ingest of edited question) invalidates chip cache automatically
    async with get_sessionmaker()() as db:
        q1 = await db.get(Question, export_uuid("question", Q1_SLUG))
        assert q1 is not None
        q1.content_hash = "9999999999999999"
        await db.commit()

    r_after_edit = await ask(client, chip="explain")
    assert r_after_edit.json()["cached"] is False
    assert len(fake_gemini) == 5


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"chip": "explain", "message": "and?"},
        {"message": "   "},
        {"chip": "why_wrong"},
        {"chip": "why_wrong", "chosen": "C"},  # C is the correct answer for Q1
        {"chip": "nope"},
        {"message": "x" * 1001},
        {"chip": "explain", "threadId": "6b0f7c3e-0000-4000-8000-000000000000"},
    ],
)
async def test_invalid_requests_are_422(client, monkeypatch, fake_gemini, tmp_path: Path, body):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)
    r = await ask(client, **body)
    assert r.status_code == 422 and r.json()["error"]["code"] == "validation_error"
    assert fake_gemini == []


async def test_unknown_question_is_404_and_premium_gating_enforced(
    client, monkeypatch, fake_gemini, tmp_path: Path
):
    await _seed(tmp_path)

    async with get_sessionmaker()() as db:
        exam = await db.get(Exam, export_uuid("exam", "mba-2024-dec"))
        assert exam is not None
        exam.access = AccessTier.premium
        await db.commit()

    await google_login(client, monkeypatch)

    r_missing = await ask(client, question_id="does-not-exist", chip="explain")
    assert r_missing.status_code == 404
    assert r_missing.json()["error"]["code"] == "question_not_found"

    # Free user blocked on premium question
    r_prem_blocked = await ask(client, question_id=Q3_SLUG, chip="explain")
    assert r_prem_blocked.status_code == 403
    assert r_prem_blocked.json()["error"]["code"] == "premium_required"
    assert fake_gemini == []

    # Upgrade to premium -> succeeds
    async with get_sessionmaker()() as db:
        u = (await db.execute(select(User))).scalar_one()
        u.plan = Plan.premium
        await db.commit()

    r_prem_ok = await ask(client, question_id=Q3_SLUG, chip="explain")
    assert r_prem_ok.status_code == 200
    tid = r_prem_ok.json()["threadId"]

    # Downgrade back to free -> viewing thread does not leak premium question solution
    async with get_sessionmaker()() as db:
        u = (await db.execute(select(User))).scalar_one()
        u.plan = Plan.free
        await db.commit()

    r_thread = await client.get(f"/api/v1/ai/threads/{tid}")
    assert r_thread.status_code == 200
    assert r_thread.json()["question"] is None
    assert len(r_thread.json()["messages"]) == 2


async def test_empty_stem_free_response_and_open_ended_questions(
    client, monkeypatch, fake_gemini, tmp_path: Path
):
    await _seed(tmp_path)

    # Make Q1 empty-stem (like the 92 real empty-stem questions)
    async with get_sessionmaker()() as db:
        q1 = await db.get(Question, export_uuid("question", Q1_SLUG))
        assert q1 is not None
        q1.stem = ""
        await db.commit()

    await google_login(client, monkeypatch)

    r_empty_stem = await ask(client, question_id=Q1_SLUG, chip="explain")
    assert r_empty_stem.status_code == 200
    assert r_empty_stem.json()["title"] == "Solve the geometry problem."
    assert "Question:" not in fake_gemini[-1]["system"]

    # Free-response Q3 (answer_text="25"): why_wrong rejects "25.0", accepts "99"
    r_fr_correct = await ask(client, question_id=Q3_SLUG, chip="why_wrong", chosen="25.0")
    assert r_fr_correct.status_code == 422

    r_fr_wrong = await ask(client, question_id=Q3_SLUG, chip="why_wrong", chosen="99")
    assert r_fr_wrong.status_code == 200
    assert 'My answer was "99"' in fake_gemini[-1]["contents"][0]["parts"][0]["text"]
    assert "Official answer key: 25" in fake_gemini[-1]["system"]

    # Open-ended / question_error: why_wrong -> 422, explain -> 200
    async with get_sessionmaker()() as db:
        q2 = await db.get(Question, export_uuid("question", Q2_SLUG))
        assert q2 is not None
        q2.answer_type = AnswerType.open_ended
        q2.status = QuestionStatus.question_error
        await db.commit()

    assert (await ask(client, question_id=Q2_SLUG, chip="why_wrong", chosen="A")).status_code == 422
    r_err = await ask(client, question_id=Q2_SLUG, chip="explain")
    assert r_err.status_code == 200
    assert "question_error" in fake_gemini[-1]["system"]


async def test_typed_messages_are_limited_per_day(
    client, monkeypatch, fake_gemini, tmp_path: Path
):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)
    for i in range(5):
        r = await ask(client, message=f"question {i}")
        assert r.status_code == 200
        assert r.json()["usage"]["messagesLeft"] == 4 - i
    r = await ask(client, message="one more")
    assert r.status_code == 429 and r.json()["error"]["code"] == "ai_limit_reached"
    assert len(fake_gemini) == 5
    # Chips still work after the limit.
    assert (await ask(client, chip="shortcut")).status_code == 200


async def test_premium_gets_the_higher_limit(client, monkeypatch, fake_gemini):
    await google_login(client, monkeypatch)
    async with get_sessionmaker()() as db:
        u = (await db.execute(select(User))).scalar_one()
        u.plan = Plan.premium
        await db.commit()
    usage = (await client.get("/api/v1/ai/usage")).json()
    assert usage["plan"] == "premium" and usage["messagesLimit"] == 60


async def test_gemini_failure_refunds_the_message(client, monkeypatch, tmp_path: Path):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)

    async def boom(*_, **__):
        raise gemini.GeminiError("ai_unavailable", "status 500")

    monkeypatch.setattr(gemini, "generate", boom)
    r = await ask(client, message="hello")
    assert r.status_code == 503 and r.json()["error"]["code"] == "ai_unavailable"
    r = await ask(client, chip="explain")
    assert r.status_code == 503
    assert (await client.get("/api/v1/ai/usage")).json()["messagesUsed"] == 0
    async with get_sessionmaker()() as db:
        assert (await db.execute(select(AiCache))).first() is None


async def test_uncached_generations_have_a_safety_cap(
    client, monkeypatch, fake_gemini, tmp_path: Path
):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)
    monkeypatch.setattr(get_settings(), "ai_free_daily_generations", 2)
    for slug in (Q1_SLUG, Q2_SLUG):
        r = await ask(client, question_id=slug, chip="explain")
        assert r.status_code == 200
    r = await ask(client, question_id=Q3_SLUG, chip="explain")
    assert r.status_code == 429 and r.json()["error"]["code"] == "ai_busy"
    # A cached answer is still served past the cap.
    r = await ask(client, question_id=Q1_SLUG, chip="explain")
    assert r.status_code == 200 and r.json()["cached"] is True


async def test_unconfigured_key_reports_unavailable(
    client, monkeypatch, fake_gemini, tmp_path: Path
):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)
    monkeypatch.setattr(get_settings(), "gemini_api_key", "")
    assert (await client.get("/api/v1/ai/usage")).json()["available"] is False
    r = await ask(client, chip="explain")
    assert r.status_code == 503 and r.json()["error"]["code"] == "ai_unavailable"
    assert fake_gemini == []


async def test_generate_parses_reply_and_skips_thoughts(monkeypatch):
    seen = {}

    async def fake_post(self, url, headers=None, json=None):
        seen.update(url=url, headers=headers, json=json)
        body = {
            "candidates": [
                {"content": {"parts": [{"text": "thinking...", "thought": True}, {"text": " 12 "}]}}
            ]
        }
        return httpx.Response(200, json=body)

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    out = await gemini.generate("sys", [{"role": "user", "parts": [{"text": "hi"}]}])
    assert out == "12"
    assert seen["url"].endswith("/models/test-model:generateContent")
    assert seen["headers"] == {"x-goog-api-key": "test-gemini-key"}
    assert "key=" not in seen["url"]
    assert seen["json"]["systemInstruction"]["parts"][0]["text"] == "sys"


async def test_generate_retries_once_on_overload(monkeypatch):
    monkeypatch.setattr(gemini, "RETRY_DELAYS", (0,))
    statuses = [503, 200]

    async def flaky(self, *a, **k):
        code = statuses.pop(0)
        body = {"candidates": [{"content": {"parts": [{"text": "ok"}]}}]} if code == 200 else {}
        return httpx.Response(code, json=body)

    monkeypatch.setattr(httpx.AsyncClient, "post", flaky)
    assert await gemini.generate("s", []) == "ok"
    assert statuses == []


async def test_generate_maps_errors(monkeypatch):
    monkeypatch.setattr(gemini, "RETRY_DELAYS", (0,))

    async def bad(self, *a, **k):
        return httpx.Response(429, json={"error": {"message": "quota"}})

    monkeypatch.setattr(httpx.AsyncClient, "post", bad)
    with pytest.raises(gemini.GeminiError) as e:
        await gemini.generate("s", [])
    assert e.value.code == "ai_unavailable"

    async def empty(self, *a, **k):
        return httpx.Response(200, json={"candidates": [{"finishReason": "SAFETY"}]})

    monkeypatch.setattr(httpx.AsyncClient, "post", empty)
    with pytest.raises(gemini.GeminiError) as e:
        await gemini.generate("s", [])
    assert e.value.code == "ai_failed"


async def test_report_a_question_resolves_uuid_and_rejects_unknown(
    client, monkeypatch, tmp_path: Path
):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)

    # Accepts slug and stores canonical UUID FK
    r = await client.post(
        "/api/v1/reports",
        json={"questionId": Q1_SLUG, "reason": "wrong_answer", "note": "  It's C "},
    )
    assert r.status_code == 204

    # Invalid reason -> 422
    r_bad = await client.post("/api/v1/reports", json={"questionId": Q1_SLUG, "reason": "spam"})
    assert r_bad.status_code == 422

    # Unknown question -> 404
    r_missing = await client.post(
        "/api/v1/reports", json={"questionId": "no-such-question", "reason": "typo"}
    )
    assert r_missing.status_code == 404
    assert r_missing.json()["error"]["code"] == "question_not_found"

    async with get_sessionmaker()() as db:
        rep = (await db.execute(select(QuestionReport))).scalar_one()
        assert rep.question_id == export_uuid("question", Q1_SLUG)
        assert rep.reason == "wrong_answer" and rep.note == "It's C" and rep.user_id is not None


# ------------------------------------------------------------------ saved conversations


async def test_question_chat_is_saved_as_one_thread(
    client, monkeypatch, fake_gemini, tmp_path: Path
):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)
    q1_uuid = str(export_uuid("question", Q1_SLUG))

    a = (await ask(client, question_id=Q1_SLUG, chip="why_wrong", chosen="A")).json()
    b = (await ask(client, question_id=q1_uuid, message="Why 50?", chosen="B")).json()
    assert a["threadId"] == b["threadId"]
    assert [m["role"] for m in b["messages"]] == ["user", "model"]
    assert b["messages"][0]["text"] == "Why 50?"

    # The typed follow-up saw the saved chip turn as history.
    contents = fake_gemini[-1]["contents"]
    assert [c["role"] for c in contents] == ["user", "model", "user"]
    assert contents[0]["parts"][0]["text"] == "Why is my answer wrong?"
    assert contents[1]["parts"][0]["text"] == "reply #1"

    # Lookup by slug OR UUID returns the exact same thread with live DB context
    for ref in (Q1_SLUG, q1_uuid):
        r = await client.get("/api/v1/ai/threads/question", params={"questionId": ref})
        assert r.status_code == 200
        t = r.json()
        assert t["kind"] == "question"
        assert t["questionId"] == q1_uuid
        assert t["questionSlug"] == Q1_SLUG
        assert t["title"] == "A ladder leans against a wall forming a right triangle."
        assert t["subtitle"] == "IBA (DU) BBA 2020-2021 · Section I: Mathematics"
        assert t["chosen"] == "B"
        assert t["question"]["correctOptions"] == ["C"]
        assert t["question"]["groupSolution"] == {
            "bnMix": "Shared setup BN",
            "en": "Shared setup EN",
        }
        assert [(m["role"], m["chip"]) for m in t["messages"]] == [
            ("user", "why_wrong"),
            ("model", None),
            ("user", None),
            ("model", None),
        ]

    missing = await client.get("/api/v1/ai/threads/question", params={"questionId": "nope"})
    assert missing.status_code == 200 and missing.json() is None


async def test_general_chat_threads(client, monkeypatch, fake_gemini):
    await google_login(client, monkeypatch)
    r = await general(client, message="  How should I plan 2 months of IBA prep?  ")
    assert r.status_code == 200, r.text
    tid = r.json()["threadId"]
    assert (
        "IBA preparation" in fake_gemini[0]["system"]
        and "--- QUESTION ---" not in fake_gemini[0]["system"]
    )

    r = await general(client, message="And for maths?", threadId=tid)
    assert r.json()["threadId"] == tid
    assert [c["role"] for c in fake_gemini[-1]["contents"]] == ["user", "model", "user"]

    other = (await general(client, message="Vocabulary tips")).json()["threadId"]
    assert other != tid
    assert (await client.get("/api/v1/ai/usage")).json()["messagesUsed"] == 3

    t = (await client.get(f"/api/v1/ai/threads/{tid}")).json()
    assert t["kind"] == "general" and t["title"] == "IBA Study Plan"
    assert t["messageCount"] == 4 and t["question"] is None


async def test_general_chat_validation(client, monkeypatch, fake_gemini, tmp_path: Path):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)
    assert (await general(client, chip="explain")).status_code == 422
    assert (await general(client, message="hi", chosen="A")).status_code == 422
    q = (await ask(client, chip="explain")).json()["threadId"]
    # A question thread can't be continued as a general chat.
    r = await general(client, message="hi", threadId=q)
    assert r.status_code == 422
    r = await general(client, message="hi", threadId="6b0f7c3e-0000-4000-8000-000000000000")
    assert r.status_code == 404


async def test_list_threads_newest_first_with_filter(
    client, monkeypatch, fake_gemini, tmp_path: Path
):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)
    q = (await ask(client, chip="explain")).json()["threadId"]
    g = (await general(client, message="Study plan please")).json()["threadId"]
    await ask(client, chip="shortcut")  # bumps the question thread to the top

    items = (await client.get("/api/v1/ai/threads")).json()
    assert [i["id"] for i in items] == [q, g]
    assert items[0]["messageCount"] == 4 and items[0]["preview"] == "reply #3"
    assert items[0]["questionId"] == str(export_uuid("question", Q1_SLUG))
    assert items[0]["questionSlug"] == Q1_SLUG
    assert items[0]["subtitle"] == "IBA (DU) BBA 2020-2021 · Section I: Mathematics"
    only = (await client.get("/api/v1/ai/threads", params={"kind": "general"})).json()
    assert [i["id"] for i in only] == [g]
    assert (await client.get("/api/v1/ai/threads", params={"kind": "x"})).status_code == 422


async def test_threads_are_private_and_deletable(client, monkeypatch, fake_gemini):
    await google_login(client, monkeypatch)
    tid = (await general(client, message="mine")).json()["threadId"]
    # Another student signs in on the same client.
    await google_login(client, monkeypatch, sub="g-999", email="bob@example.com", name="Bob")
    assert (await client.get(f"/api/v1/ai/threads/{tid}")).status_code == 404
    assert (await client.delete(f"/api/v1/ai/threads/{tid}")).status_code == 404
    assert (await general(client, message="x", threadId=tid)).status_code == 404
    assert (await client.get("/api/v1/ai/threads")).json() == []

    await google_login(client, monkeypatch)
    assert (await client.delete(f"/api/v1/ai/threads/{tid}")).status_code == 204
    assert (await client.get(f"/api/v1/ai/threads/{tid}")).status_code == 404
    async with get_sessionmaker()() as db:
        assert (await db.execute(select(AiMessage))).first() is None


async def test_failed_answer_saves_nothing(client, monkeypatch, tmp_path: Path):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)

    async def boom(*_, **__):
        raise gemini.GeminiError("ai_unavailable")

    monkeypatch.setattr(gemini, "generate", boom)
    assert (await general(client, message="hello")).status_code == 503
    assert (await ask(client, message="hello")).status_code == 503
    assert (await client.get("/api/v1/ai/threads")).json() == []


async def test_threads_need_sign_in(client):
    assert (await client.get("/api/v1/ai/threads")).status_code == 401
    r = await client.get("/api/v1/ai/threads/question", params={"questionId": "x"})
    assert r.status_code == 401


def test_preview_is_plain_text():
    from app.services.ai_tutor import _shorten

    md = "Great job choosing **(A)**!\n1. Find $x$'s rate\n- **Then** divide"
    assert _shorten(md, 200) == "Great job choosing (A)! Find x's rate Then divide"
    assert _shorten("a" * 50, 10) == "aaaaaaaaa…"


# ------------------------------------------------------------------ chat titles


async def test_new_general_chat_gets_an_ai_title(
    client, monkeypatch, fake_gemini, tmp_path: Path
):
    await _seed(tmp_path)
    await google_login(client, monkeypatch)
    fake_gemini.title_reply = '"Title: Data Sufficiency Shortcuts."\nextra line'
    r = (await general(client, message="how do i do DS fast??")).json()
    assert r["title"] == "Data Sufficiency Shortcuts"
    assert len(fake_gemini.titles) == 1
    assert fake_gemini.titles[0]["contents"][0]["parts"][0]["text"] == "how do i do DS fast??"
    assert "in English" in fake_gemini.titles[0]["system"]

    # Follow-ups and question chats never ask for a title.
    await general(client, message="more", threadId=r["threadId"])
    await ask(client, chip="explain")
    await ask(client, message="why?")
    assert len(fake_gemini.titles) == 1
    q = (await client.get("/api/v1/ai/threads", params={"kind": "question"})).json()[0]
    assert q["title"] == "A ladder leans against a wall forming a right triangle."


async def test_title_follows_reply_language(client, monkeypatch, fake_gemini):
    await google_login(client, monkeypatch)
    fake_gemini.title_reply = "আইবিএ পড়ার পরিকল্পনা।"
    r = (await general(client, message="পড়ার পরিকল্পনা দাও", lang="bn")).json()
    assert "in Bangla" in fake_gemini.titles[0]["system"]
    assert r["title"] == "আইবিএ পড়ার পরিকল্পনা"


@pytest.mark.parametrize("failure", [gemini.GeminiError("ai_unavailable"), TimeoutError()])
async def test_title_failure_falls_back_to_first_message(
    client, monkeypatch, fake_gemini, failure
):
    await google_login(client, monkeypatch)
    fake_gemini.title_reply = failure
    r = await general(client, message="  Explain   compound interest please ")
    assert r.status_code == 200
    assert r.json()["title"] == "Explain compound interest please"
    assert r.json()["reply"] == "reply #1"


def test_clean_title():
    from app.services.ai_tutor import clean_title

    assert clean_title("**Percentage Change Basics**") == "Percentage Change Basics"
    assert clean_title("'Vocabulary Builder!'") == "Vocabulary Builder"
    assert clean_title("title: Time and Work") == "Time and Work"
    assert clean_title("  ") is None
    assert clean_title(".") is None
    assert len(clean_title("word " * 40)) <= 60
