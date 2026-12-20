"""Minimal, valid `export/` bundle generator for fast, deterministic pytest suites."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _write_json(path: Path, data: Any) -> str:
    path.parent.mkdir(parents=True, exist_ok=True)
    raw = json.dumps(data, indent=1).encode("utf-8")
    path.write_bytes(raw)
    return _sha256_bytes(raw)


def _write_jsonl(path: Path, rows: list[dict[str, Any]]) -> str:
    path.parent.mkdir(parents=True, exist_ok=True)
    raw = ("\n".join(json.dumps(r) for r in rows) + "\n").encode("utf-8")
    path.write_bytes(raw)
    return _sha256_bytes(raw)


def build_mini_export(
    root: Path,
    *,
    q1_stem: str = "A ladder leans against a wall forming a right triangle.",
    q1_hash: str = "aaaaaaaaaaaaaaaa",
    q1_en_solution: str = "Use Pythagoras theorem to find hypotenuse 50 ft.",
) -> Path:
    """Create a complete, hash-verified export dir with 2 exams (BBA + MBA) and 3 questions."""
    root.mkdir(parents=True, exist_ok=True)
    files: dict[str, str] = {}

    # Media files
    media_png = root / "media/bba-2020-2021/q_p1_1.png"
    media_svg = root / "media/bba-2020-2021/q_p1_1.svg"
    sol_svg = root / "media/bba-2020-2021/s_p1_1.svg"
    for p, content in (
        (media_png, b"\x89PNG\r\n\x1a\nfake"),
        (media_svg, b"<svg xmlns='http://www.w3.org/2000/svg'></svg>"),
        (sol_svg, b"<svg xmlns='http://www.w3.org/2000/svg'><circle r='5'/></svg>"),
    ):
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_bytes(content)
        files[str(p.relative_to(root))] = _sha256_bytes(content)

    subjects = [
        {
            "id": "mathematics",
            "name": "Mathematics",
            "order": 1,
            "taxonomy_version": "1.1",
            "question_formats": ["problem_solving", "data_sufficiency"],
            "question_count": 2,
        },
        {
            "id": "language",
            "name": "Language",
            "order": 2,
            "taxonomy_version": "2.0",
            "question_formats": ["synonym_antonym"],
            "question_count": 1,
        },
    ]
    modules = [
        {
            "id": "geometry",
            "subject_id": "mathematics",
            "name": "Geometry",
            "order": 1,
            "study_only": False,
            "program_focus": "all",
            "era": None,
            "ui_collapsed": False,
            "question_count": 2,
        },
        {
            "id": "vocabulary",
            "subject_id": "language",
            "name": "Vocabulary",
            "order": 1,
            "study_only": False,
            "program_focus": "all",
            "era": None,
            "ui_collapsed": False,
            "question_count": 1,
        },
    ]
    topics = [
        {
            "id": "triangles",
            "subject_id": "mathematics",
            "module_id": "geometry",
            "name": "Triangles",
            "order": 1,
            "study_only": False,
            "question_count": 2,
            "secondary_count": 0,
        },
        {
            "id": "circles",
            "subject_id": "mathematics",
            "module_id": "geometry",
            "name": "Circles",
            "order": 2,
            "study_only": True,
            "question_count": 0,
            "secondary_count": 1,
        },
        {
            "id": "synonyms",
            "subject_id": "language",
            "module_id": "vocabulary",
            "name": "Synonyms",
            "order": 1,
            "study_only": False,
            "question_count": 1,
            "secondary_count": 0,
        },
    ]
    subtopics = [
        {
            "id": "pythagoras",
            "subject_id": "mathematics",
            "module_id": "geometry",
            "topic_id": "triangles",
            "name": "Pythagorean Theorem",
            "order": 1,
            "question_count": 2,
        },
        {
            "id": "word-meaning",
            "subject_id": "language",
            "module_id": "vocabulary",
            "topic_id": "synonyms",
            "name": "Word Meaning",
            "order": 1,
            "question_count": 1,
        },
    ]
    enums = {
        "difficulties": ["easy", "medium", "hard"],
        "question_formats": [
            {"id": "problem_solving", "subject_ids": ["mathematics"]},
            {"id": "synonym_antonym", "subject_ids": ["language"]},
        ],
        "question_types": [
            {"id": "problem-solving", "count": 2},
            {"id": "synonym", "count": 1},
        ],
        "answer_types": ["single_choice", "multi_choice", "free_response", "open_ended"],
        "question_statuses": ["ok", "question_error"],
        "programs": ["bba", "mba"],
    }

    exams = [
        {
            "id": "bba-2020-2021",
            "code": "du_iba_bba_2020_2021",
            "program": "bba",
            "program_name": "BBA",
            "institute": "IBA (DU)",
            "session": "2020-2021",
            "year": 2020,
            "title": "IBA (DU) BBA 2020-2021",
            "time_allowed": None,
            "total_marks": "30 marks",
            "general_instructions": ["Do not use calculator."],
            "question_count": 2,
        },
        {
            "id": "mba-2024-dec",
            "code": "du_iba_mba_2024_dec",
            "program": "mba",
            "program_name": "MBA",
            "institute": "IBA (DU)",
            "session": "Dec 2024",
            "year": 2024,
            "title": "IBA (DU) MBA Dec 2024",
            "time_allowed": None,
            "total_marks": 80,
            "general_instructions": "Single instruction string",
            "question_count": 1,
        },
    ]
    sections = [
        {
            "id": "bba-2020-2021-s1",
            "exam_id": "bba-2020-2021",
            "part_no": 1,
            "part_label": "Part I: MCQ",
            "part_marks_display": None,
            "part_instruction": None,
            "section_no": 1,
            "label": "Section I: Mathematics",
            "marks_display": "2 Questions",
            "subject_id": "mathematics",
            "order": 1,
            "question_count": 1,
        },
        {
            "id": "bba-2020-2021-s2",
            "exam_id": "bba-2020-2021",
            "part_no": 1,
            "part_label": "Part I: MCQ",
            "part_marks_display": None,
            "part_instruction": None,
            "section_no": 2,
            "label": "Section II: Language",
            "marks_display": None,
            "subject_id": "language",
            "order": 2,
            "question_count": 1,
        },
        {
            "id": "mba-2024-dec-s1",
            "exam_id": "mba-2024-dec",
            "part_no": 1,
            "part_label": "Part I: MCQ",
            "part_marks_display": None,
            "part_instruction": None,
            "section_no": 1,
            "label": "Section I: Mathematics",
            "marks_display": None,
            "subject_id": "mathematics",
            "order": 1,
            "question_count": 1,
        },
    ]
    groups = [
        {
            "id": "bba-2020-2021-s1-g01",
            "exam_id": "bba-2020-2021",
            "section_id": "bba-2020-2021-s1",
            "order": 1,
            "label": "Q1",
            "marks_display": None,
            "instruction": "Solve the geometry problem.",
            "passage": None,
            "table": None,
            "word_box": None,
            "image": None,
            "layout": ["instruction"],
            "solution": {"bn_mix": "Shared setup BN", "en": "Shared setup EN"},
            "question_ids": ["bba-2020-2021-s1-q1"],
        },
        {
            "id": "bba-2020-2021-s2-g01",
            "exam_id": "bba-2020-2021",
            "section_id": "bba-2020-2021-s2",
            "order": 1,
            "label": "Q2",
            "marks_display": None,
            "instruction": "Choose the closest synonym.",
            "passage": None,
            "table": None,
            "word_box": None,
            "image": None,
            "layout": ["instruction"],
            "solution": None,
            "question_ids": ["bba-2020-2021-s2-q2"],
        },
        {
            "id": "mba-2024-dec-s1-g01",
            "exam_id": "mba-2024-dec",
            "section_id": "mba-2024-dec-s1",
            "order": 1,
            "label": "Q1",
            "marks_display": None,
            "instruction": None,
            "passage": None,
            "table": None,
            "word_box": None,
            "image": None,
            "layout": [],
            "solution": None,
            "question_ids": ["mba-2024-dec-s1-q1"],
        },
    ]
    questions = [
        {
            "id": "bba-2020-2021-s1-q1",
            "exam_id": "bba-2020-2021",
            "section_id": "bba-2020-2021-s1",
            "group_id": "bba-2020-2021-s1-g01",
            "order": 1,
            "number": 1,
            "label": None,
            "question_type": "problem-solving",
            "stem": q1_stem,
            "options": [
                {"label": "A", "text": "30"},
                {"label": "B", "text": "40"},
                {"label": "C", "text": "50"},
            ],
            "table": None,
            "images": [
                {
                    "id": "q_p1_1",
                    "role": "question",
                    "placement": "below_stem",
                    "caption": "Right triangle",
                    "src": "media/bba-2020-2021/q_p1_1.png",
                    "svg": "media/bba-2020-2021/q_p1_1.svg",
                }
            ],
            "marks": 1,
            "marks_display": "1 mark",
            "status": "ok",
            "subject_id": "mathematics",
            "module_id": "geometry",
            "topic_id": "triangles",
            "subtopic_id": "pythagoras",
            "question_format": "problem_solving",
            "difficulty": "easy",
            "answer_type": "single_choice",
            "hash": q1_hash,
        },
        {
            "id": "bba-2020-2021-s2-q2",
            "exam_id": "bba-2020-2021",
            "section_id": "bba-2020-2021-s2",
            "group_id": "bba-2020-2021-s2-g01",
            "order": 2,
            "number": 2,
            "label": None,
            "question_type": "synonym",
            "stem": "Select the synonym of <u>averse</u>.",
            "options": [
                {"label": "A", "text": "Reluctant"},
                {"label": "B", "text": "Eager"},
            ],
            "table": None,
            "images": [],
            "marks": None,
            "marks_display": None,
            "status": "ok",
            "subject_id": "language",
            "module_id": "vocabulary",
            "topic_id": "synonyms",
            "subtopic_id": "word-meaning",
            "question_format": "synonym_antonym",
            "difficulty": "medium",
            "answer_type": "single_choice",
            "hash": "bbbbbbbbbbbbbbbb",
        },
        {
            "id": "mba-2024-dec-s1-q1",
            "exam_id": "mba-2024-dec",
            "section_id": "mba-2024-dec-s1",
            "group_id": "mba-2024-dec-s1-g01",
            "order": 1,
            "number": 1,
            "label": None,
            "question_type": "problem-solving",
            "stem": "Find the inscribed triangle area inside a circle of radius 5.",
            "options": [],
            "table": None,
            "images": [],
            "marks": "2",
            "marks_display": "2",
            "status": "ok",
            "subject_id": "mathematics",
            "module_id": "geometry",
            "topic_id": "triangles",
            "subtopic_id": "pythagoras",
            "question_format": "problem_solving",
            "difficulty": "hard",
            "answer_type": "free_response",
            "hash": "cccccccccccccccc",
        },
    ]
    solutions = [
        {
            "question_id": "bba-2020-2021-s1-q1",
            "answer_type": "single_choice",
            "correct_options": ["C"],
            "answer_text": None,
            "bn_mix": "Pythagoras ব্যবহার করে উত্তর 50।",
            "en": q1_en_solution,
            "shortcut_bn_mix": "3-4-5 triple",
            "shortcut_en": "3-4-5 triple",
            "figures": [
                {
                    "src": "media/bba-2020-2021/q_p1_1.png",
                    "svg": "media/bba-2020-2021/s_p1_1.svg",
                }
            ],
        },
        {
            "question_id": "bba-2020-2021-s2-q2",
            "answer_type": "single_choice",
            "correct_options": ["A"],
            "answer_text": None,
            "bn_mix": "Averse মানে অনিচ্ছুক = Reluctant।",
            "en": "Averse means reluctant.",
            "shortcut_bn_mix": None,
            "shortcut_en": None,
            "figures": [],
        },
        {
            "question_id": "mba-2024-dec-s1-q1",
            "answer_type": "free_response",
            "correct_options": [],
            "answer_text": "25",
            "bn_mix": "উত্তর 25।",
            "en": "Answer is 25.",
            "shortcut_bn_mix": None,
            "shortcut_en": None,
            "figures": [],
        },
    ]
    question_tags = [
        {
            "question_id": "bba-2020-2021-s1-q1",
            "role": "primary",
            "subject_id": "mathematics",
            "module_id": "geometry",
            "topic_id": "triangles",
            "subtopic_id": "pythagoras",
        },
        {
            "question_id": "bba-2020-2021-s2-q2",
            "role": "primary",
            "subject_id": "language",
            "module_id": "vocabulary",
            "topic_id": "synonyms",
            "subtopic_id": "word-meaning",
        },
        {
            "question_id": "mba-2024-dec-s1-q1",
            "role": "primary",
            "subject_id": "mathematics",
            "module_id": "geometry",
            "topic_id": "triangles",
            "subtopic_id": "pythagoras",
        },
        {
            "question_id": "mba-2024-dec-s1-q1",
            "role": "secondary",
            "subject_id": "mathematics",
            "module_id": "geometry",
            "topic_id": "circles",
            "subtopic_id": None,
        },
    ]
    key_terms = [
        {"term": "averse", "count": 1, "question_ids": ["bba-2020-2021-s2-q2"]},
        {"term": "reluctant", "count": 1, "question_ids": ["bba-2020-2021-s2-q2"]},
    ]

    files["taxonomy/subjects.json"] = _write_json(root / "taxonomy/subjects.json", subjects)
    files["taxonomy/modules.json"] = _write_json(root / "taxonomy/modules.json", modules)
    files["taxonomy/topics.json"] = _write_json(root / "taxonomy/topics.json", topics)
    files["taxonomy/subtopics.json"] = _write_json(root / "taxonomy/subtopics.json", subtopics)
    files["taxonomy/enums.json"] = _write_json(root / "taxonomy/enums.json", enums)
    files["exams.json"] = _write_json(root / "exams.json", exams)
    files["sections.json"] = _write_json(root / "sections.json", sections)
    files["groups.jsonl"] = _write_jsonl(root / "groups.jsonl", groups)
    files["questions.jsonl"] = _write_jsonl(root / "questions.jsonl", questions)
    files["solutions.jsonl"] = _write_jsonl(root / "solutions.jsonl", solutions)
    files["question_tags.jsonl"] = _write_jsonl(root / "question_tags.jsonl", question_tags)
    files["key_terms.jsonl"] = _write_jsonl(root / "key_terms.jsonl", key_terms)

    manifest = {
        "dataset": "iba-admission-question-bank",
        "version": "1.0.0",
        "generated_at": "2026-12-17T05:16:18+00:00",
        "markup": "markdown + $LaTeX$",
        "counts": {
            "exams": len(exams),
            "sections": len(sections),
            "groups": len(groups),
            "questions": len(questions),
            "solutions": len(solutions),
            "question_tags": len(question_tags),
            "key_terms": len(key_terms),
            "subjects": len(subjects),
            "modules": len(modules),
            "topics": len(topics),
            "subtopics": len(subtopics),
            "media_files": 3,
        },
        "files": files,
    }
    _write_json(root / "manifest.json", manifest)
    return root
