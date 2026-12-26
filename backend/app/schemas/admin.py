import uuid
from datetime import UTC, datetime
from typing import Annotated, Literal

from pydantic import (
    AfterValidator,
    AwareDatetime,
    EmailStr,
    Field,
    field_validator,
    model_validator,
)

from app.models import Plan, Program
from app.schemas.base import CamelModel
from app.schemas.payment import PaymentRequestOut
from app.schemas.practice import BookmarkQuestionPreviewOut

ReportStatus = Literal["open", "resolved"]
StudentResult = Literal["correct", "wrong", "unattempted"]


def _clean_name(v: str) -> str:
    v = v.strip()
    if not v:
        raise ValueError("Name must not be blank")
    return v


def _in_future(v: datetime) -> datetime:
    if v <= datetime.now(UTC):
        raise ValueError("Expiry date must be in the future")
    return v


Name = Annotated[str, Field(max_length=100), AfterValidator(_clean_name)]
DurationDays = Annotated[int, Field(ge=1, le=3650)]
FutureDatetime = Annotated[AwareDatetime, AfterValidator(_in_future)]


# ---------------------------------------------------------------------------
# Users
# ---------------------------------------------------------------------------


class AdminUserSummaryOut(CamelModel):
    id: uuid.UUID
    name: str
    email: str
    program: Program
    plan: Plan
    # `plan`, but already "free" once plan_renews_at has passed (before the user's next request).
    effective_plan: Plan
    plan_renews_at: datetime | None = None
    is_active: bool
    is_admin: bool
    created_at: datetime
    last_login_at: datetime | None = None
    saved_questions_count: int
    attempts_count: int


class AdminUserCountsOut(CamelModel):
    total: int
    active: int
    inactive: int
    premium: int
    free: int


class AdminUserListOut(CamelModel):
    items: list[AdminUserSummaryOut]
    total: int
    has_more: bool
    counts: AdminUserCountsOut


class AdminWeakTopicOut(CamelModel):
    topic_id: uuid.UUID
    topic_name: str
    subject_slug: str
    attempted: int
    accuracy: float


class AdminUserDetailOut(AdminUserSummaryOut):
    saved_topics_count: int
    saved_terms_count: int
    practice_solved_count: int
    wrong_answers_count: int
    payments: list[PaymentRequestOut]
    weak_topics: list[AdminWeakTopicOut]


class AdminCreateUserRequest(CamelModel):
    name: Name
    email: EmailStr = Field(max_length=320)
    program: Program = Program.mba
    plan: Plan = Plan.free
    # Premium with neither field set means lifetime access.
    duration_days: DurationDays | None = None
    plan_renews_at: FutureDatetime | None = None

    @field_validator("email")
    @classmethod
    def _normalize_email(cls, v: str) -> str:
        return v.strip().lower()

    @model_validator(mode="after")
    def _check_plan(self) -> "AdminCreateUserRequest":
        if self.duration_days is not None and self.plan_renews_at is not None:
            raise ValueError("Set either durationDays or planRenewsAt, not both")
        if self.plan == Plan.free and (self.duration_days or self.plan_renews_at):
            raise ValueError("A Free plan cannot have an expiry")
        return self


class AdminUpdateUserRequest(CamelModel):
    """Omitted fields are left alone. Any expiry field implies Premium."""

    name: Name | None = None
    program: Program | None = None
    is_active: bool | None = None
    plan: Plan | None = None
    # Added to the current expiry when it is still active, otherwise counted from now.
    duration_days: DurationDays | None = None
    plan_renews_at: FutureDatetime | None = None
    clear_plan_expiry: bool = False  # lifetime Premium

    @model_validator(mode="after")
    def _check_plan(self) -> "AdminUpdateUserRequest":
        expiry_fields = [self.duration_days is not None, self.plan_renews_at is not None]
        chosen = sum(expiry_fields) + int(self.clear_plan_expiry)
        if chosen > 1:
            raise ValueError("Set only one of durationDays, planRenewsAt or clearPlanExpiry")
        if self.plan == Plan.free and chosen:
            raise ValueError("A Free plan cannot have an expiry")
        return self


# ---------------------------------------------------------------------------
# Saved questions
# ---------------------------------------------------------------------------


class AdminQuestionSaverOut(CamelModel):
    bookmark_id: uuid.UUID
    user_id: uuid.UUID
    user_name: str
    user_email: str
    user_plan: Plan
    note: str | None = None
    created_at: datetime
    student_last_result: StudentResult


class AdminSavedQuestionEntryOut(AdminQuestionSaverOut):
    question: BookmarkQuestionPreviewOut


class AdminSavedQuestionListOut(CamelModel):
    items: list[AdminSavedQuestionEntryOut]
    total: int
    has_more: bool


class AdminSavedHotspotItemOut(CamelModel):
    question: BookmarkQuestionPreviewOut
    save_count: int
    notes_count: int
    last_saved_at: datetime
    # % of all graded answers to this question that were wrong; null when never answered.
    wrong_rate: float | None = None
    recent_notes: list[str]


class AdminSavedHotspotListOut(CamelModel):
    items: list[AdminSavedHotspotItemOut]
    total: int
    has_more: bool


class AdminQuestionSaversOut(CamelModel):
    question: BookmarkQuestionPreviewOut
    savers: list[AdminQuestionSaverOut]


# ---------------------------------------------------------------------------
# Question reports
# ---------------------------------------------------------------------------


class AdminReportUserOut(CamelModel):
    id: uuid.UUID
    name: str
    email: str


class AdminQuestionReportOut(CamelModel):
    id: uuid.UUID
    reason: str
    note: str | None = None
    status: ReportStatus
    admin_note: str | None = None
    created_at: datetime
    resolved_at: datetime | None = None
    user: AdminReportUserOut | None = None
    question: BookmarkQuestionPreviewOut


class AdminQuestionReportListOut(CamelModel):
    items: list[AdminQuestionReportOut]
    total: int
    has_more: bool
    open_count: int
    resolved_count: int


class AdminUpdateReportRequest(CamelModel):
    status: ReportStatus
    admin_note: str | None = Field(default=None, max_length=300)

    @field_validator("admin_note")
    @classmethod
    def _clean_note(cls, v: str | None) -> str | None:
        return (v or "").strip() or None
