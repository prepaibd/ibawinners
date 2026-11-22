import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field, model_validator

from app.schemas.base import CamelModel

Label = Literal["A", "B", "C", "D", "E"]
Chip = Literal["explain", "why_wrong", "shortcut", "similar"]


class OptionIn(CamelModel):
    label: Label
    text: str = Field(max_length=1500)


class QuestionContext(CamelModel):
    """What the student is looking at. Sent by the client; it only ever shapes that
    student's own answer, and the cache key hashes it, so a forged context can't poison
    answers other students receive."""

    question_id: str = Field(min_length=1, max_length=100)
    paper_title: str = Field(default="", max_length=200)
    section_name: str = Field(default="", max_length=200)
    type: str = Field(default="", max_length=40)
    instruction: str | None = Field(default=None, max_length=2000)
    passage: str | None = Field(default=None, max_length=12000)
    stem: str = Field(min_length=1, max_length=4000)
    options: list[OptionIn] = Field(default_factory=list, max_length=5)
    accepted: list[Label] = Field(default_factory=list, max_length=5)
    status: Literal["ok", "defective", "multipleValid"] = "ok"
    status_reason: str | None = Field(default=None, max_length=1500)
    explanation: str | None = Field(default=None, max_length=6000)
    trick: str | None = Field(default=None, max_length=2000)
    trap: str | None = Field(default=None, max_length=2000)


class AskRequest(CamelModel):
    """A question chat sends `context` (its thread is found by question id); a general chat
    sends `threadId` to continue, or nothing to start a new thread. History is server-side."""

    context: QuestionContext | None = None
    thread_id: uuid.UUID | None = None
    chip: Chip | None = None
    message: str | None = Field(default=None, max_length=1000)
    chosen: Label | None = None
    lang: Literal["en", "bn"] = "en"

    @model_validator(mode="after")
    def _one_kind(self) -> "AskRequest":
        if self.message is not None:
            self.message = self.message.strip()
        if (self.chip is None) == (not self.message):
            raise ValueError("Send exactly one of `chip` or a non-empty `message`.")
        if self.context is None:
            if self.chip is not None:
                raise ValueError("Starter chips are only for question chats.")
            if self.chosen is not None:
                raise ValueError("`chosen` is only for question chats.")
        elif self.thread_id is not None:
            raise ValueError("Question chats are found by `context`; don't send `threadId`.")
        if self.chip == "why_wrong" and (
            self.context is None or self.chosen is None or self.chosen in self.context.accepted
        ):
            raise ValueError("`why_wrong` needs a chosen option that isn't the correct answer.")
        return self

    @property
    def is_general(self) -> bool:
        return self.context is None


class AiUsageOut(CamelModel):
    available: bool
    plan: Literal["free", "premium"]
    messages_used: int
    messages_limit: int
    messages_left: int


class MessageOut(CamelModel):
    id: uuid.UUID
    role: Literal["user", "model"]
    text: str
    chip: str | None = None
    created_at: datetime


class ThreadSummary(CamelModel):
    id: uuid.UUID
    kind: Literal["question", "general"]
    question_id: str | None = None
    title: str
    subtitle: str = ""
    preview: str = ""
    message_count: int = 0
    updated_at: datetime


class ThreadOut(ThreadSummary):
    context: QuestionContext | None = None
    chosen: Label | None = None
    messages: list[MessageOut] = Field(default_factory=list)


class AskResponse(CamelModel):
    reply: str
    cached: bool
    usage: AiUsageOut
    thread_id: uuid.UUID
    title: str
    messages: list[MessageOut]


class ReportRequest(CamelModel):
    question_id: str = Field(min_length=1, max_length=100)
    reason: Literal["wrong_answer", "typo", "unclear_solution", "ai_wrong", "other"]
    note: str | None = Field(default=None, max_length=2000)
