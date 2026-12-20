import uuid
from decimal import Decimal

from app.models.content import AnswerType, QuestionStatus
from app.services.scoring import (
    MarkingScheme,
    QuestionToScore,
    UserAnswer,
    is_free_response_match,
    score_attempt,
    score_question,
)


def _q(
    *,
    answer_type: AnswerType = AnswerType.single_choice,
    status: QuestionStatus = QuestionStatus.ok,
    marks: int | None = 1,
    correct_options: list[str] | None = None,
    answer_text: str | None = None,
    subject_id: uuid.UUID | None = None,
    subject_slug: str | None = None,
    subject_name: str | None = None,
    section_id: uuid.UUID | None = None,
    section_label: str | None = None,
    topic_id: uuid.UUID | None = None,
    topic_slug: str | None = None,
    topic_name: str | None = None,
) -> QuestionToScore:
    return QuestionToScore(
        question_id=uuid.uuid4(),
        status=status,
        answer_type=answer_type,
        marks=marks,
        correct_options=correct_options or [],
        answer_text=answer_text,
        subject_id=subject_id,
        subject_slug=subject_slug,
        subject_name=subject_name,
        section_id=section_id,
        section_label=section_label,
        topic_id=topic_id,
        topic_slug=topic_slug,
        topic_name=topic_name,
    )


def test_single_choice_correct_wrong_blank_and_weighted():
    q = _q(correct_options=["C"], marks=2)
    scheme = MarkingScheme(correct=Decimal("1"), wrong=Decimal("-0.25"), blank=Decimal("0"))

    g_ok = score_question(q, UserAnswer(selected_options=["c"]), scheme)
    assert g_ok.outcome == "correct"
    assert g_ok.is_correct is True
    assert g_ok.marks_awarded == Decimal("2.00")
    assert g_ok.max_marks == Decimal("2.00")

    g_wrong = score_question(q, UserAnswer(selected_options=["A"]), scheme)
    assert g_wrong.outcome == "wrong"
    assert g_wrong.is_correct is False
    assert g_wrong.marks_awarded == Decimal("-0.50")

    # Selecting two options on a single_choice is wrong
    g_two = score_question(q, UserAnswer(selected_options=["A", "C"]), scheme)
    assert g_two.outcome == "wrong"
    assert g_two.is_correct is False

    g_blank = score_question(q, UserAnswer(selected_options=[]), scheme)
    assert g_blank.outcome == "blank"
    assert g_blank.is_correct is None
    assert g_blank.marks_awarded == Decimal("0.00")


def test_multi_choice_exact_set_match():
    q = _q(answer_type=AnswerType.multi_choice, correct_options=["A", "C"], marks=None)

    assert score_question(q, UserAnswer(selected_options=["c", "a"])).outcome == "correct"
    assert score_question(q, UserAnswer(selected_options=["A"])).outcome == "wrong"
    assert score_question(q, UserAnswer(selected_options=["A", "B", "C"])).outcome == "wrong"
    assert score_question(q, None).outcome == "blank"


def test_free_response_ae_group_shared_accepts_options_or_text():
    q = _q(answer_type=AnswerType.free_response, answer_text="E")

    # Via selected_options (MCQ-style radio for Data Sufficiency)
    g1 = score_question(q, UserAnswer(selected_options=["e"]))
    assert g1.outcome == "correct"
    assert g1.is_correct is True

    # Via answer_text
    g2 = score_question(q, UserAnswer(answer_text="  E "))
    assert g2.outcome == "correct"
    assert g2.is_correct is True

    # Wrong letter
    g3 = score_question(q, UserAnswer(selected_options=["D"]))
    assert g3.outcome == "wrong"
    assert g3.is_correct is False

    # Blank when both empty
    g4 = score_question(q, UserAnswer(selected_options=[], answer_text="   "))
    assert g4.outcome == "blank"
    assert g4.is_correct is None


def test_free_response_numeric_and_short_text_normalization():
    assert is_free_response_match("9,500", "9500")
    assert is_free_response_match("25.0", "25")
    assert is_free_response_match("06", "6")
    assert is_free_response_match("2π - 4", "2π − 4")
    assert is_free_response_match("2π-4", "2π − 4")
    assert is_free_response_match("1 : 1", "1:1")
    assert is_free_response_match("  infinitely   many ", "Infinitely many")
    assert is_free_response_match("aberrations", "Aberrations")
    assert is_free_response_match("85 °", "85°")
    assert is_free_response_match("93.18 %", "93.18%")
    assert is_free_response_match("16x-64", "16x - 64")
    assert not is_free_response_match("26", "25")
    assert not is_free_response_match("", "25")

    q = _q(answer_type=AnswerType.free_response, answer_text="9500")
    assert score_question(q, UserAnswer(answer_text="9,500")).outcome == "correct"
    assert score_question(q, UserAnswer(answer_text="9501")).outcome == "wrong"
    assert score_question(q, UserAnswer(answer_text="")).outcome == "blank"


def test_open_ended_and_question_error_are_unscored():
    q_essay = _q(answer_type=AnswerType.open_ended, marks=15)
    g_essay = score_question(q_essay, UserAnswer(answer_text="My essay response"))
    assert g_essay.outcome == "unscored"
    assert g_essay.is_correct is None
    assert g_essay.marks_awarded == Decimal("0.00")
    assert g_essay.max_marks == Decimal("0.00")

    q_err = _q(status=QuestionStatus.question_error, correct_options=["A"], marks=1)
    g_err = score_question(q_err, UserAnswer(selected_options=["B"]))
    assert g_err.outcome == "unscored"
    assert g_err.is_correct is None
    assert g_err.marks_awarded == Decimal("0.00")
    assert g_err.max_marks == Decimal("0.00")


def test_score_attempt_totals_and_breakdowns():
    math_id, lang_id = uuid.uuid4(), uuid.uuid4()
    sec1_id, sec2_id = uuid.uuid4(), uuid.uuid4()
    t_tri, t_syn = uuid.uuid4(), uuid.uuid4()

    q1 = _q(
        correct_options=["C"],
        marks=1,
        subject_id=math_id,
        subject_slug="mathematics",
        subject_name="Mathematics",
        section_id=sec1_id,
        section_label="Section I: Math",
        topic_id=t_tri,
        topic_slug="triangles",
        topic_name="Triangles",
    )
    q2 = _q(
        answer_type=AnswerType.free_response,
        answer_text="25",
        marks=2,
        subject_id=math_id,
        subject_slug="mathematics",
        subject_name="Mathematics",
        section_id=sec1_id,
        section_label="Section I: Math",
        topic_id=t_tri,
        topic_slug="triangles",
        topic_name="Triangles",
    )
    q3 = _q(
        correct_options=["A"],
        marks=1,
        subject_id=lang_id,
        subject_slug="language",
        subject_name="Language",
        section_id=sec2_id,
        section_label="Section II: Language",
        topic_id=t_syn,
        topic_slug="synonyms",
        topic_name="Synonyms",
    )
    q4 = _q(
        answer_type=AnswerType.open_ended,
        marks=10,
        subject_id=lang_id,
        subject_slug="language",
        subject_name="Language",
        section_id=sec2_id,
        section_label="Section II: Language",
        topic_id=t_syn,
        topic_slug="synonyms",
        topic_name="Synonyms",
    )

    answers = {
        q1.question_id: UserAnswer(selected_options=["C"]),  # +1.00
        q2.question_id: UserAnswer(answer_text="99"),  # -0.50 (2 * -0.25)
        # q3 left blank -> 0.00
        q4.question_id: UserAnswer(answer_text="Essay"),  # unscored -> 0.00
    }
    res = score_attempt([q1, q2, q3, q4], answers)

    assert res.correct_count == 1
    assert res.wrong_count == 1
    assert res.blank_count == 1
    assert res.unscored_count == 1
    assert res.score_total == Decimal("0.50")
    assert res.score_max == Decimal("4.00")
    assert res.accuracy == 50.0

    assert len(res.by_subject) == 2
    math_row = next(r for r in res.by_subject if r.slug == "mathematics")
    assert math_row.correct == 1
    assert math_row.wrong == 1
    assert math_row.score == Decimal("0.50")
    assert math_row.max_score == Decimal("3.00")
    assert math_row.accuracy == 50.0

    lang_row = next(r for r in res.by_subject if r.slug == "language")
    assert lang_row.blank == 1
    assert lang_row.unscored == 1
    assert lang_row.score == Decimal("0.00")
    assert lang_row.max_score == Decimal("1.00")
    assert lang_row.accuracy is None

    assert len(res.by_section) == 2
    assert len(res.by_topic) == 2
