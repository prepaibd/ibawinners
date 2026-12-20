import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field, model_validator

from app.models.content import AnswerType, QuestionStatus
from app.schemas.base import CamelModel
from app.schemas.content import GroupSolutionOut, QuestionOptionOut, TableDataOut

Chip = Literal["explain", "why_wrong", "shortcut", "similar"]


class AskRequest(CamelModel):
    """A question chat sends `questionId` (UUID or slug; context is loaded from PostgreSQL);
    a general chat sends `threadId` to continue, or nothing to start a new thread."""

    question_id: str | None = Field(default=None, min_length=1, max_length=120)
    thread_id: uuid.UUID | None = None
    chip: Chip | None = None
    message: str | None = Field(default=None, max_length=1000)
    chosen: str | None = Field(default=None, max_length=120)
    lang: Literal["en", "bn"] = "en"

    @model_validator(mode="after")
    def _one_kind(self) -> "AskRequest":
        if self.question_id is not None:
            self.question_id = self.question_id.strip() or None
        if self.message is not None:
            self.message = self.message.strip()
        if self.chosen is not None:
            self.chosen = self.chosen.strip() or None
        if (self.chip is None) == (not self.message):
            raise ValueError("Send exactly one of `chip` or a non-empty `message`.")
        if self.question_id is None:
            if self.chip is not None:
                raise ValueError("Starter chips are only for question chats.")
            if self.chosen is not None:
                raise ValueError("`chosen` is only for question chats.")
        elif self.thread_id is not None:
            raise ValueError("Question chats are found by `questionId`; don't send `threadId`.")
        if self.chip == "why_wrong" and (self.question_id is None or not self.chosen):
            raise ValueError("`why_wrong` needs a chosen answer.")
        return self

    @property
    def is_general(self) -> bool:
        return self.question_id is None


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


class AiQuestionContextOut(CamelModel):
    """Authoritative question + solution context loaded from PostgreSQL for a question thread."""

    id: uuid.UUID
    slug: str
    paper_title: str
    section_name: str
    subject_slug: str
    topic_name: str
    question_type: str
    question_format: str
    answer_type: AnswerType
    status: QuestionStatus
    instruction: str | None = None
    passage: str | None = None
    word_box: list[str] | None = None
    table: TableDataOut | None = None
    group_table: TableDataOut | None = None
    stem: str
    options: list[QuestionOptionOut] = Field(default_factory=list)
    correct_options: list[str] = Field(default_factory=list)
    answer_text: str | None = None
    explanation_en: str | None = None
    explanation_bn_mix: str | None = None
    shortcut_en: str | None = None
    shortcut_bn_mix: str | None = None
    group_solution: GroupSolutionOut | None = None


class ThreadSummary(CamelModel):
    id: uuid.UUID
    kind: Literal["question", "general"]
    question_id: uuid.UUID | None = None
    question_slug: str | None = None
    title: str
    subtitle: str = ""
    preview: str = ""
    message_count: int = 0
    updated_at: datetime


class ThreadOut(ThreadSummary):
    question: AiQuestionContextOut | None = None
    chosen: str | None = None
    messages: list[MessageOut] = Field(default_factory=list)


class AskResponse(CamelModel):
    reply: str
    cached: bool
    usage: AiUsageOut
    thread_id: uuid.UUID
    title: str
    messages: list[MessageOut]


class ReportRequest(CamelModel):
    question_id: str = Field(min_length=1, max_length=120)
    reason: Literal["wrong_answer", "typo", "unclear_solution", "ai_wrong", "other"]
    note: str | None = Field(default=None, max_length=2000)
