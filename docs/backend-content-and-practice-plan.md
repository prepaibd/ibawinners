# IBA Winners — Backend, Database & Ingestion Architecture Plan

**Status:** Approved for Phase 1 + Phase 2 (UUID Primary Keys + Unique Slugs; Study Notes deferred)  
**Target Stack:** FastAPI · SQLAlchemy 2.0 (async / `asyncpg`) · PostgreSQL 16 · Alembic · Pydantic v2 (`CamelModel`) · `uv`  
**Source Dataset:** `export/` (`iba-admission-question-bank` v1.0.0 — generated `2026-12-17`)

---

## 1. Executive Summary & Architectural Decisions

### 1.1 Approved Key Decisions
1. **Primary Key Strategy — Dual Identifier (`id: UUID` + `slug: VARCHAR UNIQUE`)**:
   - Every entity table (`subjects`, `modules`, `topics`, `subtopics`, `exams`, `sections`, `question_groups`, `questions`, `solutions`, `key_terms`, `dataset_imports`, plus future Phase 3 tables) uses **`UUID` primary keys** (`UUIDPrimaryKeyMixin`).
   - Exported entities also carry a unique **`slug`** (or `normalized_term` for `key_terms`) storing the stable identifier from `export/`.
   - **Deterministic `UUIDv5` for ingested rows + `UUIDv4` default**: Ingestion derives `uuid.uuid5(IBA_NAMESPACE, f"{entity}:{slug}")` so the same export produces identical UUIDs across local dev, tests, staging, and production. Model defaults remain `uuid.uuid4`, so future CMS/user-created rows work seamlessly.
   - **Composite UUID PKs for pure join tables**: `question_tags (question_id, topic_id)` and `key_term_questions (key_term_id, question_id)` enforce uniqueness and primary lookup in one B-tree index, matching existing `ai_usage (user_id, day)`.
   - **API lookup ergonomics**: Single-item routes (`/exams/{exam_ref}`, `/questions/{question_ref}`, `/taxonomy/topics/{topic_ref}`) accept **either UUID or slug** so both internal UUID references and clean SEO URLs work seamlessly.
2. **Study Notes**: Deferred to a later phase (`study_only` flags on `modules`/`topics` are preserved in the DB).
3. **Execution Scope**: **Phase 1 + Phase 2 first** (taxonomy & content models, migration `0004`, ingestion CLI, read-only content/taxonomy/key-terms APIs, media serving, and full pytest suite). Phase 3 (timed attempts, scoring, practice sessions, bookmarks, progress — migration `0005`) follows after Phase 1 + 2 are verified and ingested.

### 1.2 Real Dataset Audit (`export/`)
Verified directly against `export/manifest.json` and every JSON/JSONL file:

| Entity | File | Row Count | Notes |
|---|---|---:|---|
| Subjects | `taxonomy/subjects.json` | 4 | `mathematics`, `language`, `analytical`, `writing` |
| Modules | `taxonomy/modules.json` | 20 | 1 `study_only` (`writing-foundations`), 1 `bba_core`, 1 `era="2000-2010"` + `ui_collapsed=true` |
| Topics | `taxonomy/topics.json` | 91 | 1 `study_only` (`essay-foundations`); `question_count` (primary) & `secondary_count` |
| Subtopics | `taxonomy/subtopics.json` | 347 | All leaf nodes; every question has a non-null `subtopic_id` |
| Exams | `exams.json` | 44 | 1,107 BBA + 2,018 MBA questions; years `2000–2025` |
| Sections | `sections.json` | 179 | `part_no` ∈ `{1, 2}`; `subject_id` maps 100% to `subjects` |
| Question Groups | `groups.jsonl` | 528 | Shared instruction, passage, table (3), word_box (15), group solution (194) |
| Questions | `questions.jsonl` | 3,125 | 1,231 Math, 1,112 Language, 657 Analytical, 125 Writing; 105 with images; 13 with tables |
| Solutions | `solutions.jsonl` | 3,125 | Exact 1:1 with `questions`; 269 have shortcuts; 36 have solution figures |
| Question Tags | `question_tags.jsonl` | 3,537 | 3,125 `primary` + 412 `secondary`; `(question_id, topic_id)` 100% unique |
| Key Terms | `key_terms.jsonl` | 1,024 | Unique case-insensitive vocabulary words/idioms linked to questions |
| Media Files | `media/<exam_id>/*` | 279 | PNG + SVG figures; **0 missing, 0 unreferenced** |

### 1.3 Key Data Edge Cases Accounted For
1. **Existing PostgreSQL `program` enum**: `users.program` already created PG enum `program` (`bba`, `mba`). `exams.program` reuses it with `create_type=False` in Alembic.
2. **Export-owned vs. platform-owned exam fields**: `exams` carries platform-owned columns (`access`, `duration_min`, `marking_scheme`, `is_published`) that are **never overwritten** on re-ingestion.
3. **Polymorphic export fields**: `exams.total_marks` normalized to `str | None`; `exams.general_instructions` normalized to `list[str] | None`; `questions.marks` parsed to `int | None` (preserving `marks_display`).
4. **Empty stems**: 92 questions have `stem == ""` (prompt lives in `group.instruction`).
5. **`free_response` split (90 questions)**: 61 group-shared A–E items (Data Sufficiency / word-box) + 29 short-answer numeric/word items.
6. **Answer-key isolation**: `solutions` is a separate 1:1 table and `question_groups.solution` is omitted from active exam/question-browse payloads.

---

## 2. Database Schema & Entity-Relationship Diagram

```mermaid
erDiagram
    subjects ||--o{ modules : contains
    modules ||--o{ topics : contains
    topics ||--o{ subtopics : contains

    exams ||--o{ sections : has
    subjects ||--o{ sections : classifies
    sections ||--o{ question_groups : contains
    question_groups ||--o{ questions : groups
    exams ||--o{ questions : owns
    sections ||--o{ questions : owns

    subjects ||--o{ questions : primary_subject
    modules ||--o{ questions : primary_module
    topics ||--o{ questions : primary_topic
    subtopics ||--o{ questions : primary_subtopic

    questions ||--|| solutions : has_solution
    questions ||--o{ question_tags : tagged_with
    topics ||--o{ question_tags : tags

    key_terms ||--o{ key_term_questions : appears_in
    questions ||--o{ key_term_questions : tests_term
```

### PostgreSQL Enums

| PG Enum Name | Values | Migration |
|---|---|---|
| `program` | `bba`, `mba` | Existing (`0001` — reused via `create_type=False`) |
| `plan` | `free`, `premium` | Existing (`0001`) |
| `access_tier` | `free`, `premium` | Phase 1 (`0004`) |
| `difficulty` | `easy`, `medium`, `hard` | Phase 1 (`0004`) |
| `answer_type` | `single_choice`, `multi_choice`, `free_response`, `open_ended` | Phase 1 (`0004`) |
| `question_status` | `ok`, `question_error` | Phase 1 (`0004`) |
| `tag_role` | `primary`, `secondary` | Phase 1 (`0004`) |
| `attempt_kind`, `attempt_status`, `practice_result`, `bookmark_item_type` | See Phase 3 | Phase 3 (`0005`) |

---

## 3. SQLAlchemy 2.0 Models — Phase 1 & Phase 2

### 3.1 Taxonomy Models — `backend/app/models/taxonomy.py`

#### `subjects`
| Column | SQL Type | Constraints / Defaults |
|---|---|---|
| `id` | `UUID` | `PK` (`UUIDPrimaryKeyMixin`) |
| `slug` | `VARCHAR(64)` | `NOT NULL, UNIQUE` (`mathematics`, `language`, `analytical`, `writing`) |
| `name` | `VARCHAR(100)` | `NOT NULL` |
| `order` | `SMALLINT` | `NOT NULL` |
| `taxonomy_version` | `VARCHAR(32)` | `NOT NULL` |
| `question_formats` | `JSONB` | `NOT NULL, default=[]` |
| `question_count` | `INTEGER` | `NOT NULL, default=0` |

#### `modules`
| Column | SQL Type | Constraints / Defaults |
|---|---|---|
| `id` | `UUID` | `PK` (`UUIDPrimaryKeyMixin`) |
| `slug` | `VARCHAR(100)` | `NOT NULL, UNIQUE` |
| `subject_id` | `UUID` | `FK -> subjects.id ON DELETE CASCADE, NOT NULL, INDEX` |
| `name` | `VARCHAR(160)` | `NOT NULL` |
| `order` | `SMALLINT` | `NOT NULL` |
| `study_only` | `BOOLEAN` | `NOT NULL, default=false` |
| `program_focus` | `VARCHAR(32)` | `NOT NULL, default='all'` |
| `era` | `VARCHAR(32)` | `NULL` |
| `ui_collapsed` | `BOOLEAN` | `NOT NULL, default=false` |
| `question_count` | `INTEGER` | `NOT NULL, default=0` |

- Index: `ix_modules_subject_order (subject_id, "order")`

#### `topics`
| Column | SQL Type | Constraints / Defaults |
|---|---|---|
| `id` | `UUID` | `PK` (`UUIDPrimaryKeyMixin`) |
| `slug` | `VARCHAR(100)` | `NOT NULL, UNIQUE` |
| `subject_id` | `UUID` | `FK -> subjects.id ON DELETE CASCADE, NOT NULL, INDEX` |
| `module_id` | `UUID` | `FK -> modules.id ON DELETE CASCADE, NOT NULL, INDEX` |
| `name` | `VARCHAR(160)` | `NOT NULL` |
| `order` | `SMALLINT` | `NOT NULL` |
| `study_only` | `BOOLEAN` | `NOT NULL, default=false` |
| `question_count` | `INTEGER` | `NOT NULL, default=0` |
| `secondary_count` | `INTEGER` | `NOT NULL, default=0` |

- Index: `ix_topics_module_order (module_id, "order")`

#### `subtopics`
| Column | SQL Type | Constraints / Defaults |
|---|---|---|
| `id` | `UUID` | `PK` (`UUIDPrimaryKeyMixin`) |
| `slug` | `VARCHAR(120)` | `NOT NULL, UNIQUE` |
| `subject_id` | `UUID` | `FK -> subjects.id ON DELETE CASCADE, NOT NULL` |
| `module_id` | `UUID` | `FK -> modules.id ON DELETE CASCADE, NOT NULL` |
| `topic_id` | `UUID` | `FK -> topics.id ON DELETE CASCADE, NOT NULL, INDEX` |
| `name` | `VARCHAR(200)` | `NOT NULL` |
| `order` | `SMALLINT` | `NOT NULL` |
| `question_count` | `INTEGER` | `NOT NULL, default=0` |

- Index: `ix_subtopics_topic_order (topic_id, "order")`

---

### 3.2 Content & Question Bank Models — `backend/app/models/content.py`

#### `exams`
| Column | SQL Type | Constraints / Defaults | Owner |
|---|---|---|---|
| `id` | `UUID` | `PK` (`UUIDPrimaryKeyMixin`) | Deterministic `UUIDv5` / `UUIDv4` |
| `slug` | `VARCHAR(64)` | `NOT NULL, UNIQUE` | Export (`bba-2005-2006`) |
| `code` | `VARCHAR(64)` | `NOT NULL, UNIQUE` | Export (`du_iba_bba_2005_2006`) |
| `program` | `ENUM(program)` | `NOT NULL, INDEX` | Export (reuses existing PG enum) |
| `program_name` | `VARCHAR(32)` | `NOT NULL` | Export |
| `institute` | `VARCHAR(100)` | `NULL` | Export |
| `session` | `VARCHAR(64)` | `NOT NULL` | Export |
| `year` | `SMALLINT` | `NULL, INDEX` | Export |
| `title` | `VARCHAR(200)` | `NOT NULL` | Export |
| `time_allowed` | `VARCHAR(64)` | `NULL` | Export |
| `total_marks` | `VARCHAR(64)` | `NULL` | Export (normalized to string) |
| `general_instructions` | `JSONB` | `NULL` | Export (`list[str] \| None`) |
| `question_count` | `INTEGER` | `NOT NULL, default=0` | Export |
| `access` | `ENUM(access_tier)` | `NOT NULL, default='free'` | **Platform-owned** (preserved on re-ingest) |
| `duration_min` | `SMALLINT` | `NOT NULL, default=90` | **Platform-owned** |
| `marking_scheme` | `JSONB` | `NOT NULL, default='{"correct":1,"wrong":-0.25,"blank":0}'` | **Platform-owned** |
| `is_published` | `BOOLEAN` | `NOT NULL, default=true` | **Platform-owned** |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | `TimestampMixin` | System |

- Index: `ix_exams_program_year (program, year DESC)`

#### `sections`
| Column | SQL Type | Constraints / Defaults |
|---|---|---|
| `id` | `UUID` | `PK` (`UUIDPrimaryKeyMixin`) |
| `slug` | `VARCHAR(64)` | `NOT NULL, UNIQUE` |
| `exam_id` | `UUID` | `FK -> exams.id ON DELETE CASCADE, NOT NULL, INDEX` |
| `part_no` | `SMALLINT` | `NOT NULL` |
| `part_label` | `VARCHAR(160)` | `NULL` |
| `part_marks_display` | `VARCHAR(120)` | `NULL` |
| `part_instruction` | `TEXT` | `NULL` |
| `section_no` | `SMALLINT` | `NOT NULL` |
| `label` | `VARCHAR(200)` | `NULL` |
| `marks_display` | `VARCHAR(120)` | `NULL` |
| `subject_id` | `UUID` | `FK -> subjects.id ON DELETE RESTRICT, NOT NULL, INDEX` |
| `order` | `SMALLINT` | `NOT NULL` |
| `question_count` | `INTEGER` | `NOT NULL, default=0` |

- Index: `ix_sections_exam_order (exam_id, "order")`

#### `question_groups`
| Column | SQL Type | Constraints / Defaults |
|---|---|---|
| `id` | `UUID` | `PK` (`UUIDPrimaryKeyMixin`) |
| `slug` | `VARCHAR(64)` | `NOT NULL, UNIQUE` |
| `exam_id` | `UUID` | `FK -> exams.id ON DELETE CASCADE, NOT NULL` |
| `section_id` | `UUID` | `FK -> sections.id ON DELETE CASCADE, NOT NULL, INDEX` |
| `order` | `SMALLINT` | `NOT NULL` |
| `label` | `VARCHAR(160)` | `NULL` |
| `marks_display` | `VARCHAR(120)` | `NULL` |
| `instruction` | `TEXT` | `NULL` |
| `passage` | `TEXT` | `NULL` |
| `table_data` (col: `table`) | `JSONB` | `NULL` |
| `word_box` | `JSONB` | `NULL` |
| `image` | `VARCHAR(255)` | `NULL` |
| `layout` | `JSONB` | `NOT NULL, default='[]'` |
| `solution` | `JSONB` | `NULL` (`{"bn_mix", "en"}` — omitted on active exam payloads) |

- Index: `ix_question_groups_section_order (section_id, "order")`

#### `questions`
| Column | SQL Type | Constraints / Defaults |
|---|---|---|
| `id` | `UUID` | `PK` (`UUIDPrimaryKeyMixin`) |
| `slug` | `VARCHAR(100)` | `NOT NULL, UNIQUE` |
| `exam_id` | `UUID` | `FK -> exams.id ON DELETE CASCADE, NOT NULL` |
| `section_id` | `UUID` | `FK -> sections.id ON DELETE CASCADE, NOT NULL` |
| `group_id` | `UUID` | `FK -> question_groups.id ON DELETE CASCADE, NOT NULL` |
| `order` | `SMALLINT` | `NOT NULL` |
| `number` | `SMALLINT` | `NULL` |
| `label` | `VARCHAR(120)` | `NULL` |
| `question_type` | `VARCHAR(64)` | `NOT NULL, INDEX` |
| `question_format` | `VARCHAR(64)` | `NOT NULL, INDEX` |
| `stem` | `TEXT` | `NOT NULL, default=''` |
| `options` | `JSONB` | `NOT NULL, default='[]'` |
| `table_data` (col: `table`) | `JSONB` | `NULL` |
| `images` | `JSONB` | `NOT NULL, default='[]'` |
| `marks` | `SMALLINT` | `NULL` |
| `marks_display` | `VARCHAR(64)` | `NULL` |
| `status` | `ENUM(question_status)` | `NOT NULL, default='ok'` |
| `difficulty` | `ENUM(difficulty)` | `NOT NULL, INDEX` |
| `answer_type` | `ENUM(answer_type)` | `NOT NULL, INDEX` |
| `subject_id` | `UUID` | `FK -> subjects.id ON DELETE RESTRICT, NOT NULL` |
| `module_id` | `UUID` | `FK -> modules.id ON DELETE RESTRICT, NOT NULL` |
| `topic_id` | `UUID` | `FK -> topics.id ON DELETE RESTRICT, NOT NULL` |
| `subtopic_id` | `UUID` | `FK -> subtopics.id ON DELETE RESTRICT, NOT NULL` |
| `content_hash` (col: `hash`) | `VARCHAR(32)` | `NOT NULL` |
| `search_vector` | `TSVECTOR` | Generated stored `to_tsvector('english', coalesce(stem, ''))`, GIN indexed |

- Indexes: `(exam_id, "order")`, `(section_id, "order")`, `(group_id, "order")`, `(subject_id, module_id, topic_id, subtopic_id)`, `(topic_id, difficulty)`, GIN(`search_vector`).

#### `solutions`
| Column | SQL Type | Constraints / Defaults |
|---|---|---|
| `id` | `UUID` | `PK` (`UUIDPrimaryKeyMixin`) |
| `question_id` | `UUID` | `FK -> questions.id ON DELETE CASCADE, NOT NULL, UNIQUE` |
| `answer_type` | `ENUM(answer_type)` | `NOT NULL` |
| `correct_options` | `JSONB` | `NOT NULL, default='[]'` |
| `answer_text` | `TEXT` | `NULL` |
| `bn_mix` | `TEXT` | `NOT NULL` |
| `en` | `TEXT` | `NOT NULL` |
| `shortcut_bn_mix` | `TEXT` | `NULL` |
| `shortcut_en` | `TEXT` | `NULL` |
| `figures` | `JSONB` | `NOT NULL, default='[]'` |

#### `question_tags` *(Composite UUID PK)*
| Column | SQL Type | Constraints / Defaults |
|---|---|---|
| `question_id` | `UUID` | `PK, FK -> questions.id ON DELETE CASCADE` |
| `topic_id` | `UUID` | `PK, FK -> topics.id ON DELETE CASCADE` |
| `role` | `ENUM(tag_role)` | `NOT NULL` |
| `subject_id` | `UUID` | `FK -> subjects.id ON DELETE RESTRICT, NOT NULL` |
| `module_id` | `UUID` | `FK -> modules.id ON DELETE RESTRICT, NOT NULL` |
| `subtopic_id` | `UUID` | `FK -> subtopics.id ON DELETE RESTRICT, NULL` |

- Indexes: `(topic_id, role, question_id)`, `(module_id, role)`, partial `(subtopic_id) WHERE subtopic_id IS NOT NULL`.

#### `key_terms` & `key_term_questions`
**`key_terms`**
| Column | SQL Type | Constraints / Defaults |
|---|---|---|
| `id` | `UUID` | `PK` (`UUIDPrimaryKeyMixin`) |
| `term` | `VARCHAR(120)` | `NOT NULL, UNIQUE` |
| `normalized_term` | `VARCHAR(120)` | `NOT NULL, UNIQUE` |
| `question_count` | `INTEGER` | `NOT NULL, default=0` |

**`key_term_questions`** *(Composite UUID PK)*
| Column | SQL Type | Constraints / Defaults |
|---|---|---|
| `key_term_id` | `UUID` | `PK, FK -> key_terms.id ON DELETE CASCADE` |
| `question_id` | `UUID` | `PK, FK -> questions.id ON DELETE CASCADE` |

#### `dataset_imports`
| Column | SQL Type | Constraints / Defaults |
|---|---|---|
| `id` | `UUID` | `PK` (`UUIDPrimaryKeyMixin`) |
| `dataset` | `VARCHAR(100)` | `NOT NULL` |
| `version` | `VARCHAR(32)` | `NOT NULL` |
| `generated_at` | `TIMESTAMPTZ` | `NOT NULL` |
| `status` | `VARCHAR(24)` | `NOT NULL` (`running` \| `succeeded` \| `failed`) |
| `counts` | `JSONB` | `NOT NULL` |
| `file_hashes` | `JSONB` | `NOT NULL` |
| `enums_snapshot` | `JSONB` | `NOT NULL` |
| `import_stats` | `JSONB` | `NOT NULL, default='{}'` |
| `error` | `TEXT` | `NULL` |
| `imported_at` | `TIMESTAMPTZ` | `NOT NULL, server_default=now()` |

---

## 4. Phase 2 REST API Contract (`/api/v1`)

Every single-resource route accepts **either a UUID or a slug** (`{exam_ref}`, `{topic_ref}`, `{question_ref}`). All JSON payloads use `camelCase` (`CamelModel`) and return both `id` (UUID) and `slug` (string).

### 4.1 Taxonomy (`/api/v1/taxonomy`)
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/taxonomy/tree` | Public | 4-level tree (`subjects → modules → topics → subtopics`); `?program=bba\|mba` recomputes live program-filtered counts. |
| `GET` | `/taxonomy/subjects` | Public | Flat list of subjects ordered by `order`. |
| `GET` | `/taxonomy/topics` | Public | Filterable topic list (`?subject=&module=&program=&includeStudyOnly=false&q=`). Accepts UUID or slug for `subject`/`module`. |
| `GET` | `/taxonomy/topics/{topic_ref}` | Public | Topic details, ordered subtopics, primary/secondary counts, difficulty breakdown. |
| `GET` | `/taxonomy/enums` | Public | Allowed difficulties, formats, question types (with counts), answer types, statuses, programs. |

### 4.2 Exams, Questions & Key Terms
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/exams` | Public | List published exams (`?program=&year=&q=`) with section summaries. |
| `GET` | `/exams/{exam_ref}` | Optional Auth | Full exam with sections, groups (**without `group.solution`**), and ordered questions (**without `solutions`**). Enforces `premium` check when `access=premium`. |
| `GET` | `/questions` | Public | Multi-facet question search (`?program=&exam=&section=&subject=&module=&topic=&includeSecondary=true&subtopic=&difficulty=&questionFormat=&questionType=&answerType=&status=&hasImage=&keyTerm=&q=&limit=20&offset=0`). Accepts UUID or slug for hierarchy filters. Never includes solutions. |
| `GET` | `/questions/{question_ref}` | Public | Single question with parent group (without group solution), exam summary, secondary topic IDs/slugs, and linked key terms. |
| `GET` | `/questions/{question_ref}/solution` | Authenticated | Authoritative `SolutionOut` + `GroupSolutionOut` (rate-limited, checks exam `access` entitlement). |
| `GET` | `/key-terms` | Public | Paginated vocabulary/idiom index (`?q=&minCount=1&limit=50&offset=0`). |
| `GET` | `/key-terms/{term_ref}` | Public | Key term details (lookup by UUID or normalized term) + linked questions (without solutions). |

---

## 5. Media Serving & Ingestion CLI

### 5.1 Media Serving
- DB stores canonical relative paths (`media/bba-2005-2006/q_p2_2.svg`).
- `settings.media_base_url` (default `"/media"`) resolves URLs on serialization (`src`, `svg`, `group.image`).
- **Dev**: FastAPI mounts `StaticFiles` at `/media` when `settings.media_root` is set and contains `media/`.
- **Prod**: Nginx serves `/media/` directly from a read-only bind mount with `Cache-Control: public, max-age=31536000, immutable`.

### 5.2 Ingestion CLI (`app/cli/ingest.py` + `app/services/ingestion.py`)
```bash
# Dry-run validation (checks SHA-256 hashes, row structure, FKs, optional media files — writes nothing)
uv run python -m app.cli.ingest --export-dir ../export --dry-run --verify-media

# Real idempotent import
uv run python -m app.cli.ingest --export-dir ../export
```
- Deterministic UUIDv5 namespace: `IBA_EXPORT_NAMESPACE = uuid.UUID("c4f1d690-2b35-4d9a-9e84-7b1f0f7a9c12")` (fixed constant; `uuid.uuid5(IBA_EXPORT_NAMESPACE, f"{entity}:{slug}")`).
- Single atomic transaction; topological upsert order across all 12 tables; `exams` upsert explicitly preserves `access`, `duration_min`, `marking_scheme`, `is_published`; `questions` tracks `inserted`/`updated`/`unchanged` via `hash`; verifies post-ingest counts against `manifest.json`.

---

## 6. Deferred Phases (After Phase 1 + 2 Verification & Ingestion)

- **Phase 3 (`0005_practice_attempts_and_bookmarks.py`)**: `attempts`, `attempt_answers`, `practice_sessions`, `practice_entries`, `bookmarks` (all UUID PKs referencing `questions.id`, `exams.id`, etc.) + `scoring.py`, `/attempts`, `/practice`, `/bookmarks`, `/progress`.
- **Phase 4**: Upgrade `question_reports` & `ai_threads` to resolve/reference `questions.id` (UUID) and load authoritative DB context inside `ai_tutor.py`; add `study_notes` table when study content is ready.
