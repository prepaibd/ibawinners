"""Minimal async client for the Gemini generateContent REST API."""

import asyncio
import logging

import httpx

from app.core.config import get_settings

log = logging.getLogger(__name__)
ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
# Gemini sheds load with 503/429; one quick retry hides most of these blips from students.
RETRY_STATUSES = {429, 500, 503}
RETRY_DELAYS = (0.8,)


class GeminiError(Exception):
    """`code` is a stable error code for the API envelope."""

    def __init__(self, code: str, detail: str = "") -> None:
        super().__init__(f"{code}: {detail}" if detail else code)
        self.code = code


def is_configured() -> bool:
    return bool(get_settings().gemini_api_key)


async def generate(system: str, contents: list[dict], *, max_tokens: int = 1500) -> str:
    """`contents` is Gemini's [{"role": "user"|"model", "parts": [{"text": ...}]}]."""
    s = get_settings()
    if not s.gemini_api_key:
        raise GeminiError("ai_unavailable", "GEMINI_API_KEY is not set")
    body = {
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": contents,
        "generationConfig": {"temperature": 0.4, "maxOutputTokens": max_tokens},
    }
    res: httpx.Response | None = None
    async with httpx.AsyncClient(timeout=s.gemini_timeout_sec) as client:
        for attempt in range(len(RETRY_DELAYS) + 1):
            if attempt:
                await asyncio.sleep(RETRY_DELAYS[attempt - 1])
            try:
                res = await client.post(
                    ENDPOINT.format(model=s.gemini_model),
                    headers={"x-goog-api-key": s.gemini_api_key},
                    json=body,
                )
            except httpx.HTTPError as exc:
                log.warning("Gemini request failed: %s", type(exc).__name__)
                if attempt == len(RETRY_DELAYS):
                    raise GeminiError("ai_unavailable", type(exc).__name__) from exc
                continue
            if res.status_code not in RETRY_STATUSES:
                break
            log.warning("Gemini returned %s (attempt %d)", res.status_code, attempt + 1)
    assert res is not None
    if res.status_code != 200:
        # The key travels in a header, never the URL; log only the start of the error body.
        log.warning("Gemini error %s: %s", res.status_code, " ".join(res.text[:300].split()))
        raise GeminiError("ai_unavailable", f"status {res.status_code}")
    data = res.json()
    cands = data.get("candidates") or []
    parts = (cands[0].get("content") or {}).get("parts", []) if cands else []
    text = "".join(p.get("text", "") for p in parts if not p.get("thought")).strip()
    if not text:
        reason = cands[0].get("finishReason") if cands else data.get("promptFeedback")
        log.warning("Gemini returned no text (%s)", reason)
        raise GeminiError("ai_failed", str(reason))
    return text
