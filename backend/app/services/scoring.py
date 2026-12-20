"""Pure, DB-free scoring engine for IBA Winners questions and timed attempts.

Handles all real dataset nuances:
- `status == "question_error"` or `answer_type == "open_ended"` -> unscored (`is_correct=None`,
  `marks_awarded=0`, counted in `unscored_count`, excluded from `score_max`).
- `single_choice`: exact match on `correct_options`.
- `multi_choice`: exact set match on `correct_options`.
- `free_response`:
  - Group-shared A-E items (`answer_text` in A..E): accepts EITHER `selected_options` OR
    `answer_text`.
  - Numeric / short-text items: trimmed, case-insensitive, unicode-minus & thousands-comma
    normalized, with exact `Decimal` equivalence for pure numbers.
"""

from __future__ import annotations

import re
import unicodedata
import uuid
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Literal

from app.models.content import DEFAULT_MARKING_SCHEME, AnswerType, QuestionStatus

TWO_PLACES = Decimal("0.01")
ZERO = Decimal("0.00")
AE_CHOICES = frozenset({"A", "B", "C", "D", "E"})

_MINUS_TRANSLATION = str.maketrans({"\u2212": "-", "\u2013": "-", "\u2014": "-"})
_THOUSANDS_COMMA_RE = re.compile(r"(?<=\d),(?=\d)")
_WHITESPACE_RE = re.compile(r"\s+")
_OPERATOR_SPACE_RE = re.compile(r"\s*([-+:=])\s*")
_SUFFIX_SPACE_RE = re.compile(r"\s*([%°])$")

Outcome = Literal["correct", "wrong", "blank", "unscored"]


def _q2(val: Decimal) -> Decimal:
    return val.quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def compute_accuracy(correct: int, wrong: int) -> float | None:
    graded = correct + wrong
    if graded <= 0:
        return None
    return round((correct / graded) * 100.0, 1)


@dataclass(frozen=True)
class MarkingScheme:
    correct: Decimal = Decimal("1")
    wrong: Decimal = Decimal("-0.25")
    blank: Decimal = Decimal("0")

    @classmethod
    def from_dict(cls, raw: dict | None) -> MarkingScheme:
        src = raw or DEFAULT_MARKING_SCHEME
        return cls(
            correct=Decimal(str(src.get("correct", 1))),
            wrong=Decimal(str(src.get("wrong", -0.25))),
            blank=Decimal(str(src.get("blank", 0))),
        )

    def to_dict(self) -> dict[str, float]:
        return {
            "correct": float(self.correct),
            "wrong": float(self.wrong),
            "blank": float(self.blank),
        }


@dataclass(frozen=True)
class QuestionToScore:
    question_id: uuid.UUID
    status: QuestionStatus
    answer_type: AnswerType
    marks: int | None
    correct_options: list[str] = field(default_factory=list)
    answer_text: str | None = None
    subject_id: uuid.UUID | None = None
    subject_slug: str | None = None
    subject_name: str | None = None
    section_id: uuid.UUID | None = None
    section_label: str | None = None
    topic_id: uuid.UUID | None = None
    topic_slug: str | None = None
    topic_name: str | None = None


@dataclass(frozen=True)
class UserAnswer:
    selected_options: list[str] = field(default_factory=list)
    answer_text: str | None = None


@dataclass(frozen=True)
class QuestionGrade:
    question_id: uuid.UUID
    outcome: Outcome
    is_correct: bool | None
    marks_awarded: Decimal
    max_marks: Decimal


@dataclass(frozen=True)
class BreakdownRow:
    id: uuid.UUID
    slug: str | None
    name: str
    total: int
    correct: int
    wrong: int
    blank: int
    unscored: int
    score: Decimal
    max_score: Decimal
    accuracy: float | None


@dataclass(frozen=True)
class AttemptGrade:
    score_total: Decimal
    score_max: Decimal
    correct_count: int
    wrong_count: int
    blank_count: int
    unscored_count: int
    accuracy: float | None
    grades: dict[uuid.UUID, QuestionGrade]
    by_subject: list[BreakdownRow]
    by_section: list[BreakdownRow]
    by_topic: list[BreakdownRow]


def normalize_options(options: list[str] | None) -> set[str]:
    if not options:
        return set()
    return {opt.strip().upper() for opt in options if opt and opt.strip()}


def normalize_free_response(text: str) -> str:
    """Normalize short-answer / numeric free-response text for deterministic comparison."""
    s = unicodedata.normalize("NFC", text).translate(_MINUS_TRANSLATION).strip()
    s = _THOUSANDS_COMMA_RE.sub("", s)
    s = _WHITESPACE_RE.sub(" ", s)
    s = _OPERATOR_SPACE_RE.sub(r"\1", s)
    s = _SUFFIX_SPACE_RE.sub(r"\1", s)
    return s.lower()


def _try_decimal(text: str) -> Decimal | None:
    try:
        d = Decimal(text)
    except InvalidOperation:
        return None
    if not d.is_finite():
        return None
    return d


def is_free_response_match(given: str, expected: str) -> bool:
    norm_given = normalize_free_response(given)
    norm_expected = normalize_free_response(expected)
    if not norm_given or not norm_expected:
        return False
    if norm_given == norm_expected:
        return True
    dec_given = _try_decimal(norm_given)
    dec_expected = _try_decimal(norm_expected)
    return dec_given is not None and dec_expected is not None and dec_given == dec_expected


def is_ae_free_response(question: QuestionToScore) -> bool:
    expected = (question.answer_text or "").strip().upper()
    return question.answer_type == AnswerType.free_response and expected in AE_CHOICES


def score_question(
    question: QuestionToScore,
    answer: UserAnswer | None,
    scheme: MarkingScheme | None = None,
) -> QuestionGrade:
    """Grade a single question according to the marking scheme and question weight."""
    ms = scheme or MarkingScheme()

    if (
        question.status == QuestionStatus.question_error
        or question.answer_type == AnswerType.open_ended
    ):
        return QuestionGrade(
            question_id=question.question_id,
            outcome="unscored",
            is_correct=None,
            marks_awarded=ZERO,
            max_marks=ZERO,
        )

    weight = (
        Decimal(question.marks)
        if question.marks is not None and question.marks > 0
        else Decimal(1)
    )
    max_marks = _q2(weight * ms.correct)

    selected = normalize_options(answer.selected_options if answer else None)
    raw_text = (answer.answer_text or "").strip() if answer else ""

    if question.answer_type == AnswerType.single_choice:
        if not selected:
            return QuestionGrade(
                question_id=question.question_id,
                outcome="blank",
                is_correct=None,
                marks_awarded=_q2(weight * ms.blank),
                max_marks=max_marks,
            )
        expected_opts = normalize_options(question.correct_options)
        correct = bool(expected_opts) and len(selected) == 1 and selected == expected_opts
        return QuestionGrade(
            question_id=question.question_id,
            outcome="correct" if correct else "wrong",
            is_correct=correct,
            marks_awarded=_q2(weight * (ms.correct if correct else ms.wrong)),
            max_marks=max_marks,
        )

    if question.answer_type == AnswerType.multi_choice:
        if not selected:
            return QuestionGrade(
                question_id=question.question_id,
                outcome="blank",
                is_correct=None,
                marks_awarded=_q2(weight * ms.blank),
                max_marks=max_marks,
            )
        expected_opts = normalize_options(question.correct_options)
        correct = bool(expected_opts) and selected == expected_opts
        return QuestionGrade(
            question_id=question.question_id,
            outcome="correct" if correct else "wrong",
            is_correct=correct,
            marks_awarded=_q2(weight * (ms.correct if correct else ms.wrong)),
            max_marks=max_marks,
        )

    # free_response
    expected_text = (question.answer_text or "").strip()
    if expected_text.upper() in AE_CHOICES:
        # Group-shared A-E item (Data Sufficiency / word-box): accept options OR answer_text.
        if selected:
            candidate = selected
        elif raw_text:
            candidate = {raw_text.upper()}
        else:
            return QuestionGrade(
                question_id=question.question_id,
                outcome="blank",
                is_correct=None,
                marks_awarded=_q2(weight * ms.blank),
                max_marks=max_marks,
            )
        correct = candidate == {expected_text.upper()}
        return QuestionGrade(
            question_id=question.question_id,
            outcome="correct" if correct else "wrong",
            is_correct=correct,
            marks_awarded=_q2(weight * (ms.correct if correct else ms.wrong)),
            max_marks=max_marks,
        )

    # Numeric / short-text free_response
    if not raw_text:
        return QuestionGrade(
            question_id=question.question_id,
            outcome="blank",
            is_correct=None,
            marks_awarded=_q2(weight * ms.blank),
            max_marks=max_marks,
        )
    correct = is_free_response_match(raw_text, expected_text)
    return QuestionGrade(
        question_id=question.question_id,
        outcome="correct" if correct else "wrong",
        is_correct=correct,
        marks_awarded=_q2(weight * (ms.correct if correct else ms.wrong)),
        max_marks=max_marks,
    )


class _Bucket:
    __slots__ = (
        "id",
        "slug",
        "name",
        "total",
        "correct",
        "wrong",
        "blank",
        "unscored",
        "score",
        "max_score",
    )

    def __init__(self, item_id: uuid.UUID, slug: str | None, name: str) -> None:
        self.id = item_id
        self.slug = slug
        self.name = name
        self.total = 0
        self.correct = 0
        self.wrong = 0
        self.blank = 0
        self.unscored = 0
        self.score = ZERO
        self.max_score = ZERO

    def add(self, grade: QuestionGrade) -> None:
        self.total += 1
        if grade.outcome == "correct":
            self.correct += 1
        elif grade.outcome == "wrong":
            self.wrong += 1
        elif grade.outcome == "blank":
            self.blank += 1
        else:
            self.unscored += 1
        self.score = _q2(self.score + grade.marks_awarded)
        self.max_score = _q2(self.max_score + grade.max_marks)

    def to_row(self) -> BreakdownRow:
        return BreakdownRow(
            id=self.id,
            slug=self.slug,
            name=self.name,
            total=self.total,
            correct=self.correct,
            wrong=self.wrong,
            blank=self.blank,
            unscored=self.unscored,
            score=self.score,
            max_score=self.max_score,
            accuracy=compute_accuracy(self.correct, self.wrong),
        )


def score_attempt(
    questions: list[QuestionToScore],
    answers: dict[uuid.UUID, UserAnswer],
    scheme: MarkingScheme | None = None,
) -> AttemptGrade:
    """Grade all questions in an attempt and compute subject, section, and topic breakdowns."""
    ms = scheme or MarkingScheme()
    grades: dict[uuid.UUID, QuestionGrade] = {}

    score_total = ZERO
    score_max = ZERO
    correct_count = 0
    wrong_count = 0
    blank_count = 0
    unscored_count = 0

    subj_buckets: dict[uuid.UUID, _Bucket] = {}
    sec_buckets: dict[uuid.UUID, _Bucket] = {}
    topic_buckets: dict[uuid.UUID, _Bucket] = {}

    for q in questions:
        grade = score_question(q, answers.get(q.question_id), ms)
        grades[q.question_id] = grade

        score_total = _q2(score_total + grade.marks_awarded)
        score_max = _q2(score_max + grade.max_marks)

        if grade.outcome == "correct":
            correct_count += 1
        elif grade.outcome == "wrong":
            wrong_count += 1
        elif grade.outcome == "blank":
            blank_count += 1
        else:
            unscored_count += 1

        if q.subject_id is not None:
            bucket = subj_buckets.get(q.subject_id)
            if bucket is None:
                bucket = _Bucket(q.subject_id, q.subject_slug, q.subject_name or str(q.subject_id))
                subj_buckets[q.subject_id] = bucket
            bucket.add(grade)

        if q.section_id is not None:
            bucket = sec_buckets.get(q.section_id)
            if bucket is None:
                bucket = _Bucket(q.section_id, None, q.section_label or "Section")
                sec_buckets[q.section_id] = bucket
            bucket.add(grade)

        if q.topic_id is not None:
            bucket = topic_buckets.get(q.topic_id)
            if bucket is None:
                bucket = _Bucket(q.topic_id, q.topic_slug, q.topic_name or str(q.topic_id))
                topic_buckets[q.topic_id] = bucket
            bucket.add(grade)

    return AttemptGrade(
        score_total=score_total,
        score_max=score_max,
        correct_count=correct_count,
        wrong_count=wrong_count,
        blank_count=blank_count,
        unscored_count=unscored_count,
        accuracy=compute_accuracy(correct_count, wrong_count),
        grades=grades,
        by_subject=[b.to_row() for b in subj_buckets.values()],
        by_section=[b.to_row() for b in sec_buckets.values()],
        by_topic=[b.to_row() for b in topic_buckets.values()],
    )
