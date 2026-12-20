import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import Field

from app.models.content import AnswerType, Difficulty
from app.models.practice import AttemptKind, AttemptStatus, BookmarkItemType, PracticeResult
from app.models.user import Program
from app.schemas.base import CamelModel
from app.schemas.content import (
    GroupOut,
    GroupSolutionOut,
    MarkingSchemeOut,
    QuestionOut,
    SolutionOut,
)

# ---------------------------------------------------------------------------
# Timed Attempts
# ---------------------------------------------------------------------------


class MarkingSchemeIn(CamelModel):
    correct: float = Field(default=1.0, ge=0.0, le=100.0)
    wrong: float = Field(default=-0.25, ge=-100.0, le=0.0)
    blank: float = Field(default=0.0, ge=-100.0, le=0.0)


class CustomAttemptFilters(CamelModel):
    program: Program | None = None
    subject: str | None = None
    module: str | None = None
    topic: str | None = None
    subtopic: str | None = None
    difficulty: Difficulty | None = None
    question_format: str | None = Field(default=None, max_length=64)
    question_type: str | None = Field(default=None, max_length=64)
    answer_type: AnswerType | None = None
    include_secondary: bool = True


class StartAttemptRequest(CamelModel):
    kind: AttemptKind
    exam: str | None = None
    section: str | None = None
    topic: str | None = None
    subtopic: str | None = None
    source_attempt_id: uuid.UUID | None = None
    question_ids: list[str] | None = Field(default=None, max_length=250)
    filters: CustomAttemptFilters | None = None
    title: str | None = Field(default=None, min_length=1, max_length=200)
    subtitle: str | None = Field(default=None, max_length=200)
    duration_sec: int | None = Field(default=None, ge=60, le=86400)
    marking_scheme: MarkingSchemeIn | None = None
    limit: int | None = Field(default=None, ge=1, le=200)
    shuffle: bool = False
    include_secondary: bool = False
    resume: bool = True


class ExamAttemptSummaryOut(CamelModel):
    """Per-paper rollup of the user's timed full-paper attempts."""

    exam_id: uuid.UUID
    submitted_count: int
    best: "AttemptSummaryOut | None" = None
    active: "AttemptSummaryOut | None" = None
    recent: list["AttemptSummaryOut"] = Field(default_factory=list)
    """Most recent submitted attempts (newest first, at most 5)."""


class AttemptAnswerStateOut(CamelModel):
    """Exam-safe saved answer state (no `is_correct` or `marks_awarded`)."""

    question_id: uuid.UUID
    selected_options: list[str] = Field(default_factory=list)
    answer_text: str | None = None
    is_flagged: bool = False
    time_spent_sec: int = 0
    updated_at: datetime


class AttemptAnswerUpsertIn(CamelModel):
    question_id: uuid.UUID
    selected_options: list[str] | None = None
    answer_text: str | None = Field(default=None, max_length=20000)
    is_flagged: bool | None = None
    time_spent_sec: int | None = Field(default=None, ge=0, le=86400)


class SaveAttemptAnswersRequest(CamelModel):
    current_index: int | None = Field(default=None, ge=0)
    answers: list[AttemptAnswerUpsertIn] = Field(default_factory=list, max_length=250)


class SaveAttemptAnswersOut(CamelModel):
    attempt_id: uuid.UUID
    saved_count: int
    current_index: int
    updated_at: datetime


class SubmitAttemptRequest(CamelModel):
    answers: list[AttemptAnswerUpsertIn] = Field(default_factory=list, max_length=250)


class AttemptSummaryOut(CamelModel):
    id: uuid.UUID
    kind: AttemptKind
    status: AttemptStatus
    title: str
    subtitle: str | None = None
    exam_id: uuid.UUID | None = None
    section_id: uuid.UUID | None = None
    topic_id: uuid.UUID | None = None
    subtopic_id: uuid.UUID | None = None
    source_attempt_id: uuid.UUID | None = None
    question_count: int
    duration_sec: int | None = None
    current_index: int
    started_at: datetime
    expires_at: datetime | None = None
    submitted_at: datetime | None = None
    time_used_sec: int | None = None
    score_total: float | None = None
    score_max: float | None = None
    correct_count: int | None = None
    wrong_count: int | None = None
    blank_count: int | None = None
    unscored_count: int | None = None
    accuracy: float | None = None


class AttemptActiveOut(CamelModel):
    """Active attempt payload — strictly excludes solutions and group solutions."""

    id: uuid.UUID
    kind: AttemptKind
    status: AttemptStatus
    title: str
    subtitle: str | None = None
    exam_id: uuid.UUID | None = None
    section_id: uuid.UUID | None = None
    topic_id: uuid.UUID | None = None
    subtopic_id: uuid.UUID | None = None
    source_attempt_id: uuid.UUID | None = None
    question_ids: list[uuid.UUID] = Field(default_factory=list)
    marking_scheme: MarkingSchemeOut
    duration_sec: int | None = None
    current_index: int
    started_at: datetime
    expires_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    groups: list[GroupOut] = Field(default_factory=list)
    questions: list[QuestionOut] = Field(default_factory=list)
    answers: dict[str, AttemptAnswerStateOut] = Field(default_factory=dict)


class ReviewGroupOut(GroupOut):
    """Post-submission group payload including shared group solution."""

    solution: GroupSolutionOut | None = None


class AttemptAnswerReviewOut(CamelModel):
    question_id: uuid.UUID
    selected_options: list[str] = Field(default_factory=list)
    answer_text: str | None = None
    is_flagged: bool = False
    time_spent_sec: int = 0
    is_correct: bool | None = None
    marks_awarded: float = 0.0
    outcome: Literal["correct", "wrong", "blank", "unscored"]


class AttemptReviewItemOut(CamelModel):
    question: QuestionOut
    answer: AttemptAnswerReviewOut
    solution: SolutionOut | None = None
    group_solution: GroupSolutionOut | None = None


class ScoreBreakdownOut(CamelModel):
    id: uuid.UUID
    slug: str | None = None
    name: str
    total: int
    correct: int
    wrong: int
    blank: int
    unscored: int
    score: float
    max_score: float
    accuracy: float | None = None


class AttemptBreakdownsOut(CamelModel):
    by_subject: list[ScoreBreakdownOut] = Field(default_factory=list)
    by_section: list[ScoreBreakdownOut] = Field(default_factory=list)
    by_topic: list[ScoreBreakdownOut] = Field(default_factory=list)


class AttemptReviewOut(AttemptSummaryOut):
    question_ids: list[uuid.UUID] = Field(default_factory=list)
    marking_scheme: MarkingSchemeOut
    groups: list[ReviewGroupOut] = Field(default_factory=list)
    items: list[AttemptReviewItemOut] = Field(default_factory=list)
    breakdowns: AttemptBreakdownsOut


# ---------------------------------------------------------------------------
# Untimed Practice
# ---------------------------------------------------------------------------


class PracticeCheckRequest(CamelModel):
    question_id: str = Field(min_length=1, max_length=120)
    selected_options: list[str] = Field(default_factory=list)
    answer_text: str | None = Field(default=None, max_length=20000)
    reveal: bool = False
    scope_key: str | None = Field(default=None, max_length=200)
    session_title: str | None = Field(default=None, max_length=200)


class PracticeCheckOut(CamelModel):
    question_id: uuid.UUID
    question_slug: str
    result: PracticeResult
    """Verdict for this check."""
    recorded_result: PracticeResult
    """Outcome stored for the session (the first one recorded; later checks don't change it)."""
    is_correct: bool | None = None
    solution: SolutionOut
    group_solution: GroupSolutionOut | None = None
    scope_key: str | None = None


class PracticeEntryOut(CamelModel):
    question_id: uuid.UUID
    selected_options: list[str] = Field(default_factory=list)
    answer_text: str | None = None
    result: PracticeResult | None = None
    checked_at: datetime | None = None
    updated_at: datetime


class PracticeEntryUpsertIn(CamelModel):
    question_id: str = Field(min_length=1, max_length=120)
    selected_options: list[str] = Field(default_factory=list)
    answer_text: str | None = Field(default=None, max_length=20000)
    result: PracticeResult | None = None
    """Ignored: outcomes are recorded only by POST /practice/check."""


class UpsertPracticeSessionRequest(CamelModel):
    title: str = Field(min_length=1, max_length=200)
    question_ids: list[str] = Field(default_factory=list, max_length=500)
    current_index: int = Field(default=0, ge=0)
    entries: list[PracticeEntryUpsertIn] | None = Field(default=None, max_length=500)


class PracticeSessionSummaryOut(CamelModel):
    id: uuid.UUID
    scope_key: str
    title: str
    question_count: int
    answered_count: int
    correct_count: int
    wrong_count: int
    revealed_count: int
    done_count: int
    current_index: int
    created_at: datetime
    updated_at: datetime


class PracticeSessionDetailOut(CamelModel):
    id: uuid.UUID
    scope_key: str
    title: str
    question_ids: list[uuid.UUID] = Field(default_factory=list)
    current_index: int
    created_at: datetime
    updated_at: datetime
    entries: dict[str, PracticeEntryOut] = Field(default_factory=dict)


# ---------------------------------------------------------------------------
# Bookmarks
# ---------------------------------------------------------------------------


class CreateBookmarkRequest(CamelModel):
    item_type: BookmarkItemType
    item_id: str = Field(min_length=1, max_length=160)
    note: str | None = Field(default=None, max_length=2000)


class BookmarkQuestionPreviewOut(CamelModel):
    id: uuid.UUID
    slug: str
    stem: str
    difficulty: Difficulty
    answer_type: AnswerType
    exam_id: uuid.UUID
    exam_slug: str
    exam_title: str
    subject_slug: str
    topic_id: uuid.UUID
    topic_slug: str
    topic_name: str


class BookmarkTopicPreviewOut(CamelModel):
    id: uuid.UUID
    slug: str
    name: str
    subject_id: uuid.UUID
    subject_slug: str
    module_id: uuid.UUID
    module_slug: str
    question_count: int


class BookmarkKeyTermPreviewOut(CamelModel):
    id: uuid.UUID
    term: str
    normalized_term: str
    question_count: int


class BookmarkOut(CamelModel):
    id: uuid.UUID
    item_type: BookmarkItemType
    item_id: uuid.UUID
    note: str | None = None
    created_at: datetime
    preview: (
        BookmarkQuestionPreviewOut | BookmarkTopicPreviewOut | BookmarkKeyTermPreviewOut | None
    ) = None


# ---------------------------------------------------------------------------
# Progress Analytics
# ---------------------------------------------------------------------------


class SubjectProgressOut(CamelModel):
    subject_id: uuid.UUID
    subject_slug: str
    subject_name: str
    total_questions: int
    attempted: int
    unique_attempted: int
    correct: int
    wrong: int
    accuracy: float | None = None


class TopicProgressOut(CamelModel):
    topic_id: uuid.UUID
    topic_slug: str
    topic_name: str
    subject_id: uuid.UUID
    subject_slug: str
    module_id: uuid.UUID
    module_slug: str
    study_only: bool
    total_questions: int
    attempted: int
    unique_attempted: int
    unique_correct: int
    correct: int
    wrong: int
    accuracy: float | None = None
    coverage: float = 0.0
    mastery_level: Literal["unstarted", "needs_work", "developing", "strong"]
    last_practiced_at: datetime | None = None


class ProgressStreakOut(CamelModel):
    timezone: str = "Asia/Dhaka"
    current_days: int = 0
    longest_days: int = 0
    active_days_last_30: int = 0
    last_active_date: date | None = None


class ProgressOverviewOut(CamelModel):
    total_answered: int
    total_correct: int
    total_wrong: int
    unique_questions_solved: int
    unique_questions_correct: int
    accuracy: float | None = None
    submitted_attempts_count: int
    total_time_sec: int
    streak: ProgressStreakOut
    by_subject: list[SubjectProgressOut] = Field(default_factory=list)
    weak_topics: list[TopicProgressOut] = Field(default_factory=list)
    recent_attempts: list[AttemptSummaryOut] = Field(default_factory=list)


ExamAttemptSummaryOut.model_rebuild()
