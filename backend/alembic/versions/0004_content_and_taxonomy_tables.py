"""content and taxonomy tables

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-17 18:40:00.000000
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Existing PG enum from 0001_auth_tables.py
PROGRAM_ENUM = postgresql.ENUM("bba", "mba", name="program", create_type=False)

# New PG enums created in this migration
ACCESS_TIER_ENUM = postgresql.ENUM("free", "premium", name="access_tier", create_type=False)
QUESTION_STATUS_ENUM = postgresql.ENUM(
    "ok", "question_error", name="question_status", create_type=False
)
DIFFICULTY_ENUM = postgresql.ENUM("easy", "medium", "hard", name="difficulty", create_type=False)
ANSWER_TYPE_ENUM = postgresql.ENUM(
    "single_choice",
    "multi_choice",
    "free_response",
    "open_ended",
    name="answer_type",
    create_type=False,
)
TAG_ROLE_ENUM = postgresql.ENUM("primary", "secondary", name="tag_role", create_type=False)

NEW_ENUMS = (
    ACCESS_TIER_ENUM,
    QUESTION_STATUS_ENUM,
    DIFFICULTY_ENUM,
    ANSWER_TYPE_ENUM,
    TAG_ROLE_ENUM,
)


def upgrade() -> None:
    bind = op.get_bind()
    for pg_enum in NEW_ENUMS:
        pg_enum.create(bind, checkfirst=True)

    # 1. Taxonomy: subjects -> modules -> topics -> subtopics
    op.create_table(
        "subjects",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("slug", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("order", sa.SmallInteger(), nullable=False),
        sa.Column("taxonomy_version", sa.String(length=32), nullable=False),
        sa.Column(
            "question_formats",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column("question_count", sa.Integer(), server_default="0", nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_subjects")),
        sa.UniqueConstraint("slug", name=op.f("uq_subjects_slug")),
    )

    op.create_table(
        "modules",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("slug", sa.String(length=100), nullable=False),
        sa.Column("subject_id", sa.UUID(), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("order", sa.SmallInteger(), nullable=False),
        sa.Column("study_only", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("program_focus", sa.String(length=32), server_default="all", nullable=False),
        sa.Column("era", sa.String(length=32), nullable=True),
        sa.Column("ui_collapsed", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("question_count", sa.Integer(), server_default="0", nullable=False),
        sa.ForeignKeyConstraint(
            ["subject_id"],
            ["subjects.id"],
            name=op.f("fk_modules_subject_id_subjects"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_modules")),
        sa.UniqueConstraint("slug", name=op.f("uq_modules_slug")),
    )
    op.create_index("ix_modules_subject_order", "modules", ["subject_id", "order"], unique=False)

    op.create_table(
        "topics",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("slug", sa.String(length=100), nullable=False),
        sa.Column("subject_id", sa.UUID(), nullable=False),
        sa.Column("module_id", sa.UUID(), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("order", sa.SmallInteger(), nullable=False),
        sa.Column("study_only", sa.Boolean(), server_default="false", nullable=False),
        sa.Column("question_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("secondary_count", sa.Integer(), server_default="0", nullable=False),
        sa.ForeignKeyConstraint(
            ["subject_id"],
            ["subjects.id"],
            name=op.f("fk_topics_subject_id_subjects"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["module_id"],
            ["modules.id"],
            name=op.f("fk_topics_module_id_modules"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_topics")),
        sa.UniqueConstraint("slug", name=op.f("uq_topics_slug")),
    )
    op.create_index("ix_topics_subject_id", "topics", ["subject_id"], unique=False)
    op.create_index("ix_topics_module_order", "topics", ["module_id", "order"], unique=False)

    op.create_table(
        "subtopics",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("slug", sa.String(length=120), nullable=False),
        sa.Column("subject_id", sa.UUID(), nullable=False),
        sa.Column("module_id", sa.UUID(), nullable=False),
        sa.Column("topic_id", sa.UUID(), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("order", sa.SmallInteger(), nullable=False),
        sa.Column("question_count", sa.Integer(), server_default="0", nullable=False),
        sa.ForeignKeyConstraint(
            ["subject_id"],
            ["subjects.id"],
            name=op.f("fk_subtopics_subject_id_subjects"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["module_id"],
            ["modules.id"],
            name=op.f("fk_subtopics_module_id_modules"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["topic_id"],
            ["topics.id"],
            name=op.f("fk_subtopics_topic_id_topics"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_subtopics")),
        sa.UniqueConstraint("slug", name=op.f("uq_subtopics_slug")),
    )
    op.create_index("ix_subtopics_subject_id", "subtopics", ["subject_id"], unique=False)
    op.create_index("ix_subtopics_module_id", "subtopics", ["module_id"], unique=False)
    op.create_index("ix_subtopics_topic_order", "subtopics", ["topic_id", "order"], unique=False)

    # 2. Content: exams -> sections -> question_groups -> questions -> solutions
    op.create_table(
        "exams",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("slug", sa.String(length=64), nullable=False),
        sa.Column("code", sa.String(length=64), nullable=False),
        sa.Column("program", PROGRAM_ENUM, nullable=False),
        sa.Column("program_name", sa.String(length=32), nullable=False),
        sa.Column("institute", sa.String(length=100), nullable=True),
        sa.Column("session", sa.String(length=64), nullable=False),
        sa.Column("year", sa.SmallInteger(), nullable=True),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("time_allowed", sa.String(length=64), nullable=True),
        sa.Column("total_marks", sa.String(length=64), nullable=True),
        sa.Column("general_instructions", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("question_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("access", ACCESS_TIER_ENUM, server_default="free", nullable=False),
        sa.Column("duration_min", sa.SmallInteger(), server_default="90", nullable=False),
        sa.Column(
            "marking_scheme",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text('\'{"correct": 1, "wrong": -0.25, "blank": 0}\'::jsonb'),
            nullable=False,
        ),
        sa.Column("is_published", sa.Boolean(), server_default="true", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_exams")),
        sa.UniqueConstraint("slug", name=op.f("uq_exams_slug")),
        sa.UniqueConstraint("code", name=op.f("uq_exams_code")),
    )
    op.create_index(
        "ix_exams_program_year", "exams", ["program", sa.text("year DESC")], unique=False
    )
    op.create_index("ix_exams_year", "exams", ["year"], unique=False)

    op.create_table(
        "sections",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("slug", sa.String(length=64), nullable=False),
        sa.Column("exam_id", sa.UUID(), nullable=False),
        sa.Column("part_no", sa.SmallInteger(), nullable=False),
        sa.Column("part_label", sa.String(length=160), nullable=True),
        sa.Column("part_marks_display", sa.String(length=120), nullable=True),
        sa.Column("part_instruction", sa.Text(), nullable=True),
        sa.Column("section_no", sa.SmallInteger(), nullable=False),
        sa.Column("label", sa.String(length=200), nullable=True),
        sa.Column("marks_display", sa.String(length=120), nullable=True),
        sa.Column("subject_id", sa.UUID(), nullable=False),
        sa.Column("order", sa.SmallInteger(), nullable=False),
        sa.Column("question_count", sa.Integer(), server_default="0", nullable=False),
        sa.ForeignKeyConstraint(
            ["exam_id"],
            ["exams.id"],
            name=op.f("fk_sections_exam_id_exams"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["subject_id"],
            ["subjects.id"],
            name=op.f("fk_sections_subject_id_subjects"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_sections")),
        sa.UniqueConstraint("slug", name=op.f("uq_sections_slug")),
    )
    op.create_index("ix_sections_exam_order", "sections", ["exam_id", "order"], unique=False)
    op.create_index("ix_sections_subject_id", "sections", ["subject_id"], unique=False)

    op.create_table(
        "question_groups",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("slug", sa.String(length=64), nullable=False),
        sa.Column("exam_id", sa.UUID(), nullable=False),
        sa.Column("section_id", sa.UUID(), nullable=False),
        sa.Column("order", sa.SmallInteger(), nullable=False),
        sa.Column("label", sa.String(length=160), nullable=True),
        sa.Column("marks_display", sa.String(length=120), nullable=True),
        sa.Column("instruction", sa.Text(), nullable=True),
        sa.Column("passage", sa.Text(), nullable=True),
        sa.Column("table", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("word_box", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("image", sa.String(length=255), nullable=True),
        sa.Column(
            "layout",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column("solution", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.ForeignKeyConstraint(
            ["exam_id"],
            ["exams.id"],
            name=op.f("fk_question_groups_exam_id_exams"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["section_id"],
            ["sections.id"],
            name=op.f("fk_question_groups_section_id_sections"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_question_groups")),
        sa.UniqueConstraint("slug", name=op.f("uq_question_groups_slug")),
    )
    op.create_index("ix_question_groups_exam_id", "question_groups", ["exam_id"], unique=False)
    op.create_index(
        "ix_question_groups_section_order",
        "question_groups",
        ["section_id", "order"],
        unique=False,
    )

    op.create_table(
        "questions",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("slug", sa.String(length=100), nullable=False),
        sa.Column("exam_id", sa.UUID(), nullable=False),
        sa.Column("section_id", sa.UUID(), nullable=False),
        sa.Column("group_id", sa.UUID(), nullable=False),
        sa.Column("order", sa.SmallInteger(), nullable=False),
        sa.Column("number", sa.SmallInteger(), nullable=True),
        sa.Column("label", sa.String(length=120), nullable=True),
        sa.Column("question_type", sa.String(length=64), nullable=False),
        sa.Column("question_format", sa.String(length=64), nullable=False),
        sa.Column("stem", sa.Text(), server_default="", nullable=False),
        sa.Column(
            "options",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column("table", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column(
            "images",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column("marks", sa.SmallInteger(), nullable=True),
        sa.Column("marks_display", sa.String(length=64), nullable=True),
        sa.Column("status", QUESTION_STATUS_ENUM, server_default="ok", nullable=False),
        sa.Column("difficulty", DIFFICULTY_ENUM, nullable=False),
        sa.Column("answer_type", ANSWER_TYPE_ENUM, nullable=False),
        sa.Column("subject_id", sa.UUID(), nullable=False),
        sa.Column("module_id", sa.UUID(), nullable=False),
        sa.Column("topic_id", sa.UUID(), nullable=False),
        sa.Column("subtopic_id", sa.UUID(), nullable=False),
        sa.Column("hash", sa.String(length=32), nullable=False),
        sa.Column(
            "search_vector",
            postgresql.TSVECTOR(),
            sa.Computed("to_tsvector('english', coalesce(stem, ''))", persisted=True),
            nullable=True,
        ),
        sa.ForeignKeyConstraint(
            ["exam_id"], ["exams.id"], name=op.f("fk_questions_exam_id_exams"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["section_id"],
            ["sections.id"],
            name=op.f("fk_questions_section_id_sections"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["group_id"],
            ["question_groups.id"],
            name=op.f("fk_questions_group_id_question_groups"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["subject_id"],
            ["subjects.id"],
            name=op.f("fk_questions_subject_id_subjects"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["module_id"],
            ["modules.id"],
            name=op.f("fk_questions_module_id_modules"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["topic_id"],
            ["topics.id"],
            name=op.f("fk_questions_topic_id_topics"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["subtopic_id"],
            ["subtopics.id"],
            name=op.f("fk_questions_subtopic_id_subtopics"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_questions")),
        sa.UniqueConstraint("slug", name=op.f("uq_questions_slug")),
    )
    op.create_index("ix_questions_exam_order", "questions", ["exam_id", "order"], unique=False)
    op.create_index(
        "ix_questions_section_order", "questions", ["section_id", "order"], unique=False
    )
    op.create_index("ix_questions_group_order", "questions", ["group_id", "order"], unique=False)
    op.create_index(
        "ix_questions_taxonomy",
        "questions",
        ["subject_id", "module_id", "topic_id", "subtopic_id"],
        unique=False,
    )
    op.create_index(
        "ix_questions_topic_difficulty", "questions", ["topic_id", "difficulty"], unique=False
    )
    op.create_index("ix_questions_question_type", "questions", ["question_type"], unique=False)
    op.create_index("ix_questions_question_format", "questions", ["question_format"], unique=False)
    op.create_index("ix_questions_difficulty", "questions", ["difficulty"], unique=False)
    op.create_index("ix_questions_answer_type", "questions", ["answer_type"], unique=False)
    op.create_index(
        "ix_questions_search_vector",
        "questions",
        ["search_vector"],
        unique=False,
        postgresql_using="gin",
    )

    op.create_table(
        "solutions",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("question_id", sa.UUID(), nullable=False),
        sa.Column("answer_type", ANSWER_TYPE_ENUM, nullable=False),
        sa.Column(
            "correct_options",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.Column("answer_text", sa.Text(), nullable=True),
        sa.Column("bn_mix", sa.Text(), nullable=False),
        sa.Column("en", sa.Text(), nullable=False),
        sa.Column("shortcut_bn_mix", sa.Text(), nullable=True),
        sa.Column("shortcut_en", sa.Text(), nullable=True),
        sa.Column(
            "figures",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["question_id"],
            ["questions.id"],
            name=op.f("fk_solutions_question_id_questions"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_solutions")),
        sa.UniqueConstraint("question_id", name=op.f("uq_solutions_question_id")),
    )

    # 3. Tags, Key Terms & Ingestion Audit
    op.create_table(
        "question_tags",
        sa.Column("question_id", sa.UUID(), nullable=False),
        sa.Column("topic_id", sa.UUID(), nullable=False),
        sa.Column("role", TAG_ROLE_ENUM, nullable=False),
        sa.Column("subject_id", sa.UUID(), nullable=False),
        sa.Column("module_id", sa.UUID(), nullable=False),
        sa.Column("subtopic_id", sa.UUID(), nullable=True),
        sa.ForeignKeyConstraint(
            ["question_id"],
            ["questions.id"],
            name=op.f("fk_question_tags_question_id_questions"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["topic_id"],
            ["topics.id"],
            name=op.f("fk_question_tags_topic_id_topics"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["subject_id"],
            ["subjects.id"],
            name=op.f("fk_question_tags_subject_id_subjects"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["module_id"],
            ["modules.id"],
            name=op.f("fk_question_tags_module_id_modules"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["subtopic_id"],
            ["subtopics.id"],
            name=op.f("fk_question_tags_subtopic_id_subtopics"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("question_id", "topic_id", name=op.f("pk_question_tags")),
    )
    op.create_index(
        "ix_question_tags_topic_role",
        "question_tags",
        ["topic_id", "role", "question_id"],
        unique=False,
    )
    op.create_index(
        "ix_question_tags_module_role", "question_tags", ["module_id", "role"], unique=False
    )
    op.create_index(
        "ix_question_tags_subtopic",
        "question_tags",
        ["subtopic_id"],
        unique=False,
        postgresql_where=sa.text("subtopic_id IS NOT NULL"),
    )

    op.create_table(
        "key_terms",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("term", sa.String(length=120), nullable=False),
        sa.Column("normalized_term", sa.String(length=120), nullable=False),
        sa.Column("question_count", sa.Integer(), server_default="0", nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_key_terms")),
        sa.UniqueConstraint("term", name=op.f("uq_key_terms_term")),
        sa.UniqueConstraint("normalized_term", name=op.f("uq_key_terms_normalized_term")),
    )
    op.create_index(
        "ix_key_terms_count_term",
        "key_terms",
        [sa.text("question_count DESC"), "term"],
        unique=False,
    )
    op.create_index(
        "ix_key_terms_normalized_prefix",
        "key_terms",
        ["normalized_term"],
        unique=False,
        postgresql_ops={"normalized_term": "varchar_pattern_ops"},
    )

    op.create_table(
        "key_term_questions",
        sa.Column("key_term_id", sa.UUID(), nullable=False),
        sa.Column("question_id", sa.UUID(), nullable=False),
        sa.ForeignKeyConstraint(
            ["key_term_id"],
            ["key_terms.id"],
            name=op.f("fk_key_term_questions_key_term_id_key_terms"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["question_id"],
            ["questions.id"],
            name=op.f("fk_key_term_questions_question_id_questions"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("key_term_id", "question_id", name=op.f("pk_key_term_questions")),
    )
    op.create_index(
        "ix_key_term_questions_question_id",
        "key_term_questions",
        ["question_id"],
        unique=False,
    )

    op.create_table(
        "dataset_imports",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("dataset", sa.String(length=100), nullable=False),
        sa.Column("version", sa.String(length=32), nullable=False),
        sa.Column("generated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("counts", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("file_hashes", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("enums_snapshot", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "import_stats",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column(
            "imported_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_dataset_imports")),
    )
    op.create_index(
        "ix_dataset_imports_imported_at",
        "dataset_imports",
        [sa.text("imported_at DESC")],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_dataset_imports_imported_at", table_name="dataset_imports")
    op.drop_table("dataset_imports")

    op.drop_index("ix_key_term_questions_question_id", table_name="key_term_questions")
    op.drop_table("key_term_questions")

    op.drop_index("ix_key_terms_normalized_prefix", table_name="key_terms")
    op.drop_index("ix_key_terms_count_term", table_name="key_terms")
    op.drop_table("key_terms")

    op.drop_index("ix_question_tags_subtopic", table_name="question_tags")
    op.drop_index("ix_question_tags_module_role", table_name="question_tags")
    op.drop_index("ix_question_tags_topic_role", table_name="question_tags")
    op.drop_table("question_tags")

    op.drop_table("solutions")

    op.drop_index("ix_questions_search_vector", table_name="questions")
    op.drop_index("ix_questions_answer_type", table_name="questions")
    op.drop_index("ix_questions_difficulty", table_name="questions")
    op.drop_index("ix_questions_question_format", table_name="questions")
    op.drop_index("ix_questions_question_type", table_name="questions")
    op.drop_index("ix_questions_topic_difficulty", table_name="questions")
    op.drop_index("ix_questions_taxonomy", table_name="questions")
    op.drop_index("ix_questions_group_order", table_name="questions")
    op.drop_index("ix_questions_section_order", table_name="questions")
    op.drop_index("ix_questions_exam_order", table_name="questions")
    op.drop_table("questions")

    op.drop_index("ix_question_groups_section_order", table_name="question_groups")
    op.drop_index("ix_question_groups_exam_id", table_name="question_groups")
    op.drop_table("question_groups")

    op.drop_index("ix_sections_subject_id", table_name="sections")
    op.drop_index("ix_sections_exam_order", table_name="sections")
    op.drop_table("sections")

    op.drop_index("ix_exams_year", table_name="exams")
    op.drop_index("ix_exams_program_year", table_name="exams")
    op.drop_table("exams")

    op.drop_index("ix_subtopics_topic_order", table_name="subtopics")
    op.drop_index("ix_subtopics_module_id", table_name="subtopics")
    op.drop_index("ix_subtopics_subject_id", table_name="subtopics")
    op.drop_table("subtopics")

    op.drop_index("ix_topics_module_order", table_name="topics")
    op.drop_index("ix_topics_subject_id", table_name="topics")
    op.drop_table("topics")

    op.drop_index("ix_modules_subject_order", table_name="modules")
    op.drop_table("modules")

    op.drop_table("subjects")

    for enum_name in ("tag_role", "answer_type", "difficulty", "question_status", "access_tier"):
        op.execute(f"DROP TYPE IF EXISTS {enum_name}")
