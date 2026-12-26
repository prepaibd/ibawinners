from pathlib import Path

import pytest
from sqlalchemy import select

from app.core.ids import export_uuid
from app.db.session import get_sessionmaker
from app.models import AccessTier, DatasetImport, Exam, Question, Solution
from app.services.ingestion import IngestionError, ingest_export
from tests.content_fixtures import build_mini_export


async def test_dry_run_validates_without_writing(tmp_path: Path):
    export_dir = build_mini_export(tmp_path / "export")
    res = await ingest_export(None, export_dir, dry_run=True, verify_media=True)
    assert res.dry_run is True
    assert res.counts["questions"] == 3
    assert res.media_verified == 3
    assert res.import_id is None


async def test_hash_mismatch_is_rejected(tmp_path: Path):
    export_dir = build_mini_export(tmp_path / "export")
    (export_dir / "exams.json").write_text("[]", encoding="utf-8")
    with pytest.raises(IngestionError, match="SHA-256 mismatch"):
        await ingest_export(None, export_dir, dry_run=True)


async def test_idempotent_ingest_and_platform_column_preservation(tmp_path: Path):
    export_dir = build_mini_export(tmp_path / "export")

    # 1. Initial ingest
    async with get_sessionmaker()() as db:
        first = await ingest_export(db, export_dir, verify_media=True)
    assert first.questions_inserted == 3
    assert first.questions_updated == 0
    assert first.questions_unchanged == 0
    assert first.import_id is not None

    # Verify deterministic UUIDv5 PKs & normalized polymorphic fields
    async with get_sessionmaker()() as db:
        mba_exam = await db.get(Exam, export_uuid("exam", "mba-2024-dec"))
        assert mba_exam is not None
        assert mba_exam.slug == "mba-2024-dec"
        assert mba_exam.total_marks == "80"
        assert mba_exam.general_instructions == ["Single instruction string"]

        # Customize platform-owned columns on exam
        mba_exam.access = AccessTier.premium
        mba_exam.duration_min = 120
        mba_exam.marking_scheme = {"correct": 1.0, "wrong": -0.5, "blank": 0.0}
        await db.commit()

    # 2. Re-run identical export: 0 inserted, 0 updated, 3 unchanged
    async with get_sessionmaker()() as db:
        second = await ingest_export(db, export_dir)
    assert second.questions_inserted == 0
    assert second.questions_updated == 0
    assert second.questions_unchanged == 3

    # 3. Update q1 stem + hash + solution, re-ingest -> only 1 updated, platform cols preserved
    build_mini_export(
        export_dir,
        q1_stem="Updated ladder problem stem.",
        q1_hash="1111111111111111",
        q1_en_solution="Updated solution text.",
    )
    async with get_sessionmaker()() as db:
        third = await ingest_export(db, export_dir)
    assert third.questions_inserted == 0
    assert third.questions_updated == 1
    assert third.questions_unchanged == 2

    async with get_sessionmaker()() as db:
        q1 = await db.get(Question, export_uuid("question", "bba-2020-2021-s1-q1"))
        assert q1 is not None and q1.stem == "Updated ladder problem stem."
        sol1 = (
            await db.execute(select(Solution).where(Solution.question_id == q1.id))
        ).scalar_one()
        assert sol1.en == "Updated solution text."

        # Platform-owned exam fields survived both re-ingests untouched
        mba_exam = await db.get(Exam, export_uuid("exam", "mba-2024-dec"))
        assert mba_exam is not None
        assert mba_exam.access == AccessTier.premium
        assert mba_exam.duration_min == 120
        assert mba_exam.marking_scheme["wrong"] == -0.5

        imports = list((await db.execute(select(DatasetImport))).scalars().all())
        assert len(imports) == 3


def test_metadata_tidy_helpers():
    from app.services.ingestion import (
        SectionRow,
        split_general_instructions,
        tidy_general_instructions,
        tidy_label,
        tidy_marks_display,
        tidy_total_marks,
    )

    def sec(**kw):
        base = dict(
            id="s", exam_id="e", part_no=1, part_label=None, part_marks_display=None,
            part_instruction=None, section_no=1, label=None, marks_display=None,
            subject_id="math", order=1, question_count=1,
        )
        base.update(kw)
        return SectionRow(**base)

    # Paper total equal to a section's marks (BBA 2005-06) or Part I total (MBA 2000-01)
    assert tidy_total_marks("30 marks", [sec(marks_display="30 Questions\n30 marks")]) is None
    assert tidy_total_marks("80 marks", [sec(part_marks_display="[80 marks]")]) is None
    # A real total that matches nothing is kept
    assert tidy_total_marks("100 marks", [sec(marks_display="30 marks")]) == "100 marks"
    assert tidy_total_marks("80", []) == "80"

    assert tidy_general_instructions(["30 Questions", "Do not use a calculator."]) == [
        "Do not use a calculator."
    ]
    assert tidy_general_instructions(["30 Questions"]) is None
    math_instr = (
        "Instructions: Solve each of the following problems and mark the correct answer "
        "on your Answer Sheet. DO NOT USE CALCULATOR. Figures are not drawn to scale."
    )
    assert split_general_instructions(["30 Questions", math_instr]) == (None, math_instr)

    bba_08_l1 = (
        "Instruction: Solve the following problems and mark the correct answers "
        "on your Answer Sheet."
    )
    bba_08_l2 = "Geometric figures are not drawn to scale."
    assert split_general_instructions([bba_08_l1, bba_08_l2]) == (
        None,
        f"{bba_08_l1} {bba_08_l2}",
    )

    general_line = (
        "Mark your answer sheet for answer choice A/B/C/D/E "
        "as appropriate for each of the questions."
    )
    assert split_general_instructions([general_line]) == ([general_line], None)

    assert tidy_label("Section II: language and communication") == (
        "Section II: Language and Communication"
    )
    assert tidy_label("Part ii: written section") == "Part II: Written Section"
    assert tidy_label("Section 1: Mathematics") == "Section 1: Mathematics"
    assert tidy_label("Writing Ability [30 marks]") == "Writing Ability · 30 marks"

    assert tidy_marks_display("30 Questions\n30 marks") == "30 Questions | 30 marks"
    assert tidy_marks_display("[70 marks]") == "70 marks"
    assert tidy_marks_display("30 × 1 = 30 marks") == "30 × 1 = 30 marks"


def test_default_exam_access_and_duration_rules():
    from app.models import Program
    from app.services.ingestion import (
        ExamRow,
        SectionRow,
        default_exam_access,
        default_exam_duration_min,
    )

    def _exam(slug: str, program: Program, year: int) -> ExamRow:
        return ExamRow(
            id=slug,
            code=slug.replace("-", "_"),
            program=program,
            program_name=program.value.upper(),
            institute="IBA (DU)",
            session=str(year),
            year=year,
            title=slug,
            time_allowed=None,
            total_marks=None,
            general_instructions=None,
            question_count=75,
        )

    exams = [
        _exam("bba-2013-2014", Program.bba, 2013),
        _exam("bba-2014-2015", Program.bba, 2014),
        _exam("bba-2015-2016", Program.bba, 2015),
        _exam("bba-2016-2017", Program.bba, 2016),
        _exam("bba-2017-2018", Program.bba, 2017),
        _exam("bba-2019-2020", Program.bba, 2019),
        _exam("mba-2014-nov", Program.mba, 2014),
        _exam("mba-2015-dec", Program.mba, 2015),
        _exam("mba-2023-dec", Program.mba, 2023),
        _exam("mba-2024-dec", Program.mba, 2024),
        _exam("mba-2025-dec", Program.mba, 2025),
    ]
    access = default_exam_access(exams)
    assert access["bba-2013-2014"] == AccessTier.free
    assert access["bba-2014-2015"] == AccessTier.free
    assert access["bba-2015-2016"] == AccessTier.premium
    assert access["bba-2016-2017"] == AccessTier.premium
    assert access["bba-2017-2018"] == AccessTier.free
    assert access["bba-2019-2020"] == AccessTier.free
    assert access["mba-2014-nov"] == AccessTier.free
    assert access["mba-2015-dec"] == AccessTier.premium
    assert access["mba-2023-dec"] == AccessTier.premium
    assert access["mba-2024-dec"] == AccessTier.free
    assert access["mba-2025-dec"] == AccessTier.free

    def _sec(subject_id: str) -> SectionRow:
        return SectionRow(
            id=f"ex-{subject_id}",
            exam_id="ex",
            part_no=1,
            part_label=None,
            part_marks_display=None,
            part_instruction=None,
            section_no=1,
            label=subject_id,
            marks_display=None,
            subject_id=subject_id,
            order=1,
            question_count=10,
        )

    assert default_exam_duration_min([_sec("mathematics"), _sec("language")]) == 90
    assert default_exam_duration_min([_sec("mathematics"), _sec("writing")]) == 120
