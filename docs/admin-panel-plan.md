# Minimal Admin Panel Plan — IBA Winners

## Goal

Expand the existing `/admin` workspace (which currently handles **Payments** and **Papers Access**) into a lean, high-signal admin panel focused on:

1. **User Management** — search/filter students, add users, upgrade/downgrade Free ↔ Premium plans with custom expiry or lifetime access, deactivate/reactivate accounts (with instant session revocation), and permanently delete accounts safely.
2. **Student Saved Questions & Issues** — inspect any individual student's saved questions & personal notes, plus a class-wide view of the most-saved questions ("hotspots") and existing student `question_reports` so you can spot student weak points and content issues finely.

---

## Grounding in the Existing Codebase

| Area | What Already Exists | Key Technical Detail |
| --- | --- | --- |
| **Admin Auth** | `AdminUser` dependency in `backend/app/api/deps.py` checking `ADMIN_EMAILS` | Non-admins receive `403 admin_required`; CSRF origin check applies to mutations. |
| **Existing Admin Routes** | `backend/app/api/v1/routes/admin.py` (`/admin/payments`, `/admin/exams`) | Extend under `/api/v1/admin/*` with a dedicated `services/admin.py` and `schemas/admin.py`. |
| **Existing Admin UI** | `frontend/src/components/admin/admin-view.tsx` inside `AppWorkspaceShell` | Split the current 571-line file into clean tab components under `frontend/src/components/admin/`. |
| **User Model** | `backend/app/models/user.py` | Already has `plan`, `plan_renews_at`, `is_active`, `program`, `last_login_at`, `email_verified_at`. **No `users` schema migration needed.** |
| **Google-Only Login** | `backend/app/services/auth.py` | `login_with_google` rejects existing users if `email_verified_at is None`. Admin-created users **must** set `email_verified_at = now` (with `password_hash = None`) so students can seamlessly sign in with Google and keep their pre-assigned plan. |
| **Plan Expiry** | `_enforce_plan_expiry` in `backend/app/api/deps.py` | `plan == premium` with `plan_renews_at == None` acts as unlimited/lifetime Premium; past `plan_renews_at` auto-downgrades on next auth call. |
| **Saved Questions & Reports** | `Bookmark` (`backend/app/models/practice.py`) & `QuestionReport` (`backend/app/models/ai.py`) | Bookmarks already store `(user_id, item_type, item_id, note, created_at)`. Reports already collect student issue submissions via `POST /api/v1/reports` but have no admin UI yet. |

---

## Information Architecture (4 Minimal Tabs)

```mermaid
flowchart LR
    Admin["/admin Workspace"]
    Admin --> T1["1. Users (New)"]
    Admin --> T2["2. Student Issues (New)"]
    Admin --> T3["3. Payments (Existing)"]
    Admin --> T4["4. Papers Access (Existing)"]

    T1 --> Drawer["User Detail Drawer"]
    T2 --> Sub1["Most-Saved Hotspots"]
    T2 --> Sub2["All Saved Feed"]
    T2 --> Sub3["Question Reports"]
    T3 -. "Click student" .-> Drawer
    T2 -. "Click student" .-> Drawer
```

1. **Users** — KPI strip (Total / Active / Inactive / Premium / Free), search & filter bar, user list, **Add User** modal, and **User Detail Drawer**.
2. **Student Issues** — 3 lightweight sub-views:
   - **Most-Saved Hotspots**: Questions ranked by how many students saved them (with expandable student list & notes).
   - **Recent Saves Feed**: Fine-grained chronological stream of individual student question saves + personal notes, filterable by student, subject, topic, exam, or "has note".
   - **Question Reports**: Student-submitted reports (wrong answer key, typo, unclear solution) with Open / Resolved triage.
3. **Payments** — Existing bKash/Nagad verification queue (enhanced with a click-through to open the student's detail drawer).
4. **Papers Access** — Existing Free/Premium toggle for BBA & MBA past papers.

---

## Proposed Changes

### 1. Database Migration (Small & Non-Breaking)

#### `[NEW] backend/alembic/versions/0010_admin_indexes_and_report_status.py`
- Add indexes on `bookmarks` to keep class-wide saved-question analytics fast:
  - `ix_bookmarks_item_type_item_id` on `(item_type, item_id)`
  - `ix_bookmarks_item_type_created` on `(item_type, created_at DESC)`
- Add optional triage columns to `question_reports` (also reflected in `backend/app/models/ai.py`):
  - `status`: `String(16)`, default `"open"`, server default `"open"` (`open` | `resolved`)
  - `resolved_at`: `DateTime(timezone=True)`, nullable
  - `resolved_by_id`: `UUID` FK `users.id` (`ondelete="SET NULL"`), nullable
  - `admin_note`: `String(300)`, nullable
  - Index `ix_question_reports_status_created` on `(status, created_at DESC)`

---

### 2. Backend API & Services

#### `[NEW] backend/app/schemas/admin.py`
CamelCase Pydantic schemas (`CamelModel`):
- **Users**:
  - `AdminUserSummaryOut`: `id`, `name`, `email`, `program`, `plan`, `effectivePlan` (accounts for expired `plan_renews_at` before user's next login), `planRenewsAt`, `isActive`, `isAdmin`, `createdAt`, `lastLoginAt`, `savedQuestionsCount`, `attemptsCount`.
  - `AdminUserListOut`: `items`, `total`, `counts` (`total`, `active`, `inactive`, `premium`, `free`).
  - `AdminCreateUserRequest`: `name`, `email`, `program` (`mba` default), `plan` (`free` | `premium`), `durationDays` (`int | None`, e.g. `30`, `90`, `180`, or `None` for lifetime when `premium`), `planRenewsAt` (optional explicit datetime override).
  - `AdminUpdateUserRequest`: optional `name`, `program`, `isActive`, `plan`, `durationDays` (or `extendDays`), `planRenewsAt`, `clearPlanExpiry` (for lifetime Premium).
  - `AdminUserDetailOut`: full user record + activity summary (`savedQuestionsCount`, `savedTopicsCount`, `savedTermsCount`, `attemptsCount`, `practiceSolvedCount`, `wrongAnswersCount`) + recent `payments` + `weakTopics` (top 5 lowest-accuracy topics with ≥2 attempts).
- **Saved Questions & Student Issues**:
  - `AdminSavedQuestionEntryOut`: `bookmarkId`, `userId`, `userName`, `userEmail`, `userPlan`, `note`, `createdAt`, `studentLastResult` (`correct` | `wrong` | `unattempted`), `question` (`id`, `slug`, `stem`, `difficulty`, `answerType`, `examSlug`, `examTitle`, `subjectSlug`, `topicId`, `topicSlug`, `topicName`).
  - `AdminSavedQuestionListOut`: `items`, `total`, `hasMore`.
  - `AdminSavedHotspotItemOut`: `question` preview + `saveCount`, `notesCount`, `lastSavedAt`, `wrongRate` (optional % of student attempts wrong on this question), `recentNotes` (up to 3 snippets).
  - `AdminSavedHotspotListOut`: `items`, `total`, `hasMore`.
  - `AdminQuestionSaversOut`: list of students who saved a specific question, with their notes, timestamps, and last attempt/practice verdict on that question.
- **Question Reports**:
  - `AdminQuestionReportOut`: `id`, `reason`, `note`, `status`, `adminNote`, `createdAt`, `resolvedAt`, `user` (nullable id/name/email), `question` preview.
  - `AdminQuestionReportListOut`: `items`, `total`, `openCount`, `resolvedCount`.
  - `AdminUpdateReportRequest`: `status` (`open` | `resolved`), `adminNote`.

#### `[NEW] backend/app/services/admin.py`
Business logic with zero-N+1 SQL queries and strict safety guards:
- `list_admin_users(db, *, q, plan, status, program, sort, limit, offset)`:
  - Computes summary counts in a single aggregate query.
  - Joins aggregated `saved_questions_count` and `attempts_count` subqueries so user rows display engagement at a glance.
  - Computes `effective_plan` (`free` if `plan == premium` and `plan_renews_at <= now`).
- `create_admin_user(db, *, body)`:
  - Normalizes email (`strip().lower()`), rejects duplicates (`409 email_already_exists`).
  - Sets `email_verified_at = now`, `password_hash = None`, `is_active = True` so Google sign-in links automatically on first login.
  - Applies initial `plan` and `plan_renews_at` (from `plan_renews_at` or `now + timedelta(days=duration_days)`).
- `update_admin_user(db, *, user_id, admin, body)`:
  - Guards: blocks modifying `is_active` to `False` on `admin.id` or any email in `ADMIN_EMAILS` (`400 cannot_deactivate_admin`).
  - When `is_active` transitions to `False`, calls `revoke_all_sessions(db, user.id)` so the user is logged out immediately across all devices.
  - Plan updates:
    - Setting `plan = free` clears `plan_renews_at = None`.
    - Setting `plan = premium` supports: quick presets (`+30d`, `+90d`, `+180d`, extending from current active expiry if still valid), explicit `plan_renews_at` date, or lifetime (`plan_renews_at = None` when `clear_plan_expiry = True`).
- `delete_admin_user(db, *, user_id, admin)`:
  - Guards: blocks deleting `admin.id` or any email in `ADMIN_EMAILS` (`400 cannot_delete_admin`).
  - Deletes the `User` row (existing FK `ON DELETE CASCADE` cleans up sessions, OAuth links, attempts, practice sessions, bookmarks, payments, AI usage/threads; `SET NULL` preserves anonymized reports and payment reviewer history).
- `get_admin_user_detail(db, *, user_id)`:
  - Returns profile, stats, recent payments, and top weak topics.
- `list_admin_saved_questions(db, *, user_id, q, subject_slug, topic_id, exam_id, difficulty, has_note, limit, offset)`:
  - Shared query powering both the **User Detail Drawer** (`user_id` filtered) and the **Recent Saves Feed** (global).
  - Hydrates question metadata + student's latest result (`correct` / `wrong` / `unattempted`) from `attempt_answers` & `practice_entries` in batched queries.
- `list_admin_saved_hotspots(db, *, subject_slug, topic_id, exam_id, difficulty, days, q, limit, offset)`:
  - Groups `bookmarks` (`item_type = 'question'`) by `item_id`, ordered by `COUNT(*) DESC, MAX(created_at) DESC`.
- `list_question_savers(db, *, question_id)`:
  - Returns every student who saved `question_id`, their personal note, saved date, and whether they missed the question.
- `list_admin_reports` & `update_admin_report`:
  - Lists and resolves/reopens `question_reports`.

#### `[MODIFY] backend/app/api/v1/routes/admin.py`
Add endpoints (all guarded by `AdminUser`):
- `GET /api/v1/admin/users`
- `POST /api/v1/admin/users` (`201`)
- `GET /api/v1/admin/users/{user_id}`
- `PATCH /api/v1/admin/users/{user_id}`
- `DELETE /api/v1/admin/users/{user_id}` (`204`)
- `GET /api/v1/admin/users/{user_id}/saved-questions`
- `GET /api/v1/admin/saved-questions/hotspots`
- `GET /api/v1/admin/saved-questions/hotspots/{question_id}/savers`
- `GET /api/v1/admin/saved-questions`
- `GET /api/v1/admin/reports`
- `PATCH /api/v1/admin/reports/{report_id}`

---

### 3. Frontend Admin UI

#### `[MODIFY] frontend/src/types/api.ts` & `frontend/src/lib/api/admin.ts`
- Add TypeScript interfaces matching `backend/app/schemas/admin.py`.
- Add typed API client functions (`listAdminUsers`, `createAdminUser`, `getAdminUserDetail`, `updateAdminUser`, `deleteAdminUser`, `listAdminUserSavedQuestions`, `listAdminSavedHotspots`, `listAdminQuestionSavers`, `listAdminSavedQuestions`, `listAdminReports`, `updateAdminReport`).

#### `[MODIFY] frontend/src/components/admin/admin-view.tsx` & `[NEW]` Modular Tab Components
Keep styling strictly aligned with the existing design tokens (`Card`, `Badge`, `Button`, `Dialog`, `RichMathText`, `AppWorkspaceShell`) — clean, dense enough for admin work, responsive on mobile & desktop:

1. **`frontend/src/components/admin/admin-users-tab.tsx`**:
   - Top 4–5 compact stat cards (`Total`, `Active`, `Inactive`, `Premium`, `Free`) that also act as quick filter clicks.
   - Search input (name/email) + filter pills (Plan, Status, Program) + **"+ Add User"** button.
   - Clean responsive table/list: Name & Email, Program, Plan & Expiry badge (flags `Expired` distinctly), Status (`Active` / `Inactive`), Saved Qs count, Last Login, and quick action menu (`Inspect / Saved Qs`, `Upgrade / Manage Plan`, `Deactivate / Activate`).
   - **Add User Dialog**: Name, Email, Program (`MBA`/`BBA`), Initial Plan (`Free` / `Premium`), and Duration preset (`30d`, `90d`, `180d`, `Custom date`, `Lifetime`) with a clear helper note that the student can immediately sign in with Google using this email.

2. **`frontend/src/components/admin/admin-user-drawer.tsx`**:
   - Slide-over drawer (or wide `Dialog`) opened whenever clicking a student anywhere in `/admin`.
   - **Section 1 — Plan & Account Controls**:
     - One-click plan switcher (`Free` ↔ `Premium`) + quick extend buttons (`+30d`, `+90d`, `+180d`, custom date, `Lifetime`).
     - Edit Name / Program inline.
     - **Deactivate / Reactivate** toggle (with note that deactivation immediately logs the student out).
     - **Danger Zone — Delete User**: Opens confirmation dialog requiring typing the student's email to confirm permanent deletion.
   - **Section 2 — Student's Saved Questions (Fine-grained view)**:
     - Lists every saved question with `RichMathText` stem rendering, Exam / Subject / Topic / Difficulty badges, **student's personal note** highlighted, **verdict badge** (`Got wrong` / `Got right` / `Not attempted`), saved date, and direct link to `/solve/question/{slug}` (opens in new tab so admin doesn't lose place).
     - Filter inside drawer by subject or "only with notes".
   - **Section 3 — Quick Context (Compact)**:
     - Top weak topics (topic name + accuracy %) and recent payment submissions.

3. **`frontend/src/components/admin/admin-issues-tab.tsx`**:
   - Segmented sub-tabs: **Most-Saved Questions**, **All Saved Feed**, and **Reported Issues** (with open count badge).
   - Shared filters: Subject, Topic, Exam, Difficulty, Search, plus Timeframe (`7d` / `30d` / `All`) for Hotspots and `Only with notes` toggle for Feed.
   - **Hotspots view**: Ranked cards showing `N students saved`, `M notes`, rendered math stem, taxonomy badges, and an expandable **"View students & notes"** panel listing each student (clickable to open their User Drawer) + their note + verdict, plus **"Open question →"** link.
   - **Feed view**: Chronological stream of student saves with clickable student name, rendered question preview, highlighted note, and direct question link.
   - **Reports view**: Open/Resolved filter, reporter info, reason badge (`wrong_answer`, `typo`, `unclear`, etc.), student note, question stem, and one-click **Mark Resolved** (with optional admin note) or **Reopen**.

4. **`frontend/src/components/admin/admin-payments-tab.tsx`** & **`frontend/src/components/admin/admin-papers-tab.tsx`**:
   - Extracted cleanly from the current `admin-view.tsx` with no regressions; clicking a student name in Payments opens the `AdminUserDrawer`.

---

## Verification Plan

### Automated Backend Tests
- Add `backend/tests/test_admin.py` and run `uv run pytest`:
  1. **Authorization**: Non-admin user receives `403 admin_required` on all new `/api/v1/admin/*` routes.
  2. **Add User + Google Login handoff**: Admin creates a Premium user (`durationDays=90`); when that email subsequently signs in via `google_login`, login succeeds and the user keeps `plan == "premium"` and the expiry date.
  3. **Plan management**: Upgrade Free → Premium (preset days, custom date, lifetime `None`), extend active Premium, downgrade Premium → Free (clears expiry).
  4. **Inactive user**: Setting `is_active = False` revokes all sessions immediately (`GET /api/v1/me` and `/auth/refresh` fail with `401`), and `is_active = True` restores access. Self-deactivation and deactivating another admin return `400`.
  5. **Remove user**: Hard delete removes user and cascades bookmarks/sessions; self-delete and deleting another admin return `400`.
  6. **Saved questions & hotspots**: Multiple students bookmark overlapping questions with notes and attempt answers; verify per-user saved list (including `studentLastResult`), hotspot ranking (`saveCount`, `notesCount`), savers detail endpoint, and global feed filters (`hasNote`, `subject`, `q`).
  7. **Question reports**: Student submits a report via `POST /api/v1/reports`; admin lists open reports and resolves it with a note.
- Run `uv run ruff check` on `backend/`.

### Frontend Build & Manual Browser Verification
- Run `npm run typecheck` and `npm run build` in `frontend/`.
- Verify `/admin` end-to-end in the browser with an admin account:
  - Create a test student → upgrade/downgrade plan → deactivate → reactivate → delete.
  - Inspect a student's saved questions inside the User Detail Drawer (confirm LaTeX/math renders properly via `RichMathText` and external question links work).
  - Verify Student Issues tabs (Hotspots expand, All Saved Feed filters, Question Reports resolve).
  - Confirm existing Payments and Papers Access tabs continue working identically.

---

## Open Decisions to Confirm Before Implementation

1. **Email/password for Admin-added users**: Since login is currently Google OAuth only, pre-creating a user with `email_verified_at = now` lets them sign in immediately with Google and inherit the plan you assigned. Is that what you want for "Add user", or do you also want to enable email/password login?
2. **Question Reports tab**: Including the existing `question_reports` table inside the **Student Issues** tab takes minimal extra code and pairs naturally with Saved Questions. Would you like to keep it included?
3. **Default tab on `/admin`**: Should `/admin` open on **Users**, **Payments** (current default), or **Student Issues**?
