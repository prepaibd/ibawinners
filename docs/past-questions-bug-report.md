# Past Questions Module — QA Bug Report

- **Application:** IBA Winners (`http://localhost:3000` / API `http://localhost:8000`)
- **Date:** 2026-12-20
- **Scope Audited:**
  - `/papers` — Past Questions Archive Overview Hub (desktop, mobile `375×812`, light & dark mode, hard reload)
  - `/papers/[slug]` — Paper Detail & Topic Analytics (`mba-2025-dec`, `mba-2017-june`, `bba-2005-2006`, invalid slug `does-not-exist`)
  - `/solve/exam/[slug]`, `/solve/subtopic/[slug]`, `/solve/question/[key]` — Untimed Practice flows
  - `/test/[attemptId]` — Timed Exam flows (active, save & exit, resume, submit, automatic redirect on submitted attempt, abandoned attempt)
  - `/results/[attemptId]` — Exam Results, Analytics, Detailed Review & Mistake Retry flow
  - Entry/exit integration points: `/dashboard`, Quick Jump (`Cmd+K`), `/saved`, `/progress`
- **Summary:** **13 bugs found** (1 Critical, 2 High, 6 Medium, 4 Low).

---

## Critical & High Priority Bugs

### 1. [CRITICAL] CORS Preflight Rejects `PUT /api/v1/practice/sessions/{scope}` — Untimed Practice Sync Broken
- **Routes:** `/solve/exam/[slug]` (all untimed practice scopes)
- **File:** `backend/app/main.py` (lines 41–47)
- **Repro Steps:**
  1. Open `/solve/exam/mba-2025-dec`.
  2. Select an option and click **Check answer**, click **Show solution**, switch sections, or click **Show model approach** on Writing.
- **Expected:** Session state (`questionIds`, `currentIndex`, essay drafts) syncs cleanly via `PUT /api/v1/practice/sessions/exam/mba-2025-dec`.
- **Actual:** Preflight `OPTIONS` request with `access-control-request-method: PUT` returns **400 Bad Request**. Backend responds with `access-control-allow-methods: GET, POST, PATCH, DELETE, OPTIONS` (`PUT` is missing), causing CORS `net::ERR_FAILED` console errors on every interaction.
- **Root Cause:** `CORSMiddleware` in `backend/app/main.py` omits `"PUT"` from `allow_methods` (even though `backend/app/core/csrf.py` line 11 already includes `"PUT"` in `UNSAFE`).
- **Recommended Fix:** Add `"PUT"` to `allow_methods` in `backend/app/main.py`.

---

### 2. [HIGH] Impossible Practice Progress Counts (`3/1 done`) on Dashboard
- **Routes:** `/dashboard` ("Pick up where you left off") ← `GET /api/v1/practice/sessions`
- **Files:**
  - `backend/app/services/practice.py` (lines 173–190, 274)
  - `frontend/src/components/dashboard/dashboard-view.tsx` (lines 338–340)
- **Repro Steps:**
  1. Practice 3 questions in `/solve/exam/mba-2025-dec` (or `/solve/exam/mba-2017-june`).
  2. Navigate to `/dashboard`.
- **Expected:** Displays `3/42 done` (for MBA Dec 2025) and `3/72 done` (for MBA June 2017).
- **Actual:** Displays **`3/1 done · 1✓`** and **`3/1 done · 0✓`**.
- **Root Cause:** `check_practice_answer` seeds a new `PracticeSession` with `question_ids=[str(q.id)]` (length 1) and does not update `question_ids` on conflict. Because Bug #1 blocks the `PUT` session upsert, `question_count` stays `1` while `answered_count` grows to `3+`.
- **Recommended Fix:** Fix Bug #1 so `PUT` syncs the full `question_ids` array; also guard the denominator on the backend/UI (e.g., resolve exam total or clamp `Math.max(s.questionCount, s.answeredCount)`) and repair existing 1-element sessions.

---

### 3. [HIGH] Dashboard "Recent Attempts" Renders Broken `Resume` Links for `abandoned` Attempts
- **Routes:** `/dashboard` → `/test/[abandonedAttemptId]`
- **File:** `frontend/src/components/dashboard/dashboard-view.tsx` (lines 467–473)
- **Repro Steps:**
  1. Go to `/dashboard` → scroll to **Recent Attempts**.
  2. Click **Resume** on an attempt labeled `exam · abandoned`.
- **Expected:** Abandoned attempts should not offer a `Resume` CTA (either omit the action, show status only, or link to `/papers/[slug]` to start a new attempt).
- **Actual:** Navigates to a dead-end error screen (with no navbar): `"Attempt abandoned — This attempt was discarded and can no longer be resumed."`
- **Root Cause:** Line 468 checks only `a.status === "submitted"` and defaults every other status (including `"abandoned"`) to `Resume` → `/test/${a.id}`.
- **Recommended Fix:** Render `Resume` only when `a.status === "in_progress"`.

---

## Medium Priority Bugs

### 4. [MEDIUM-HIGH] No Attempt History or Link to Past Exam Results on `/papers/[slug]` (and No Back-to-Paper Link on `/results/[id]`)
- **Routes:** `/papers/[slug]`, `/results/[attemptId]`
- **Files:**
  - `frontend/src/components/papers/paper-actions.tsx` (lines 47–58, 129–135)
  - `frontend/src/components/results/result-view.tsx` (lines 220–225)
- **Expected:** After submitting a timed exam, `/papers/[slug]` should allow reviewing past attempts (`/results/[attemptId]`), and `/results/[attemptId]` for an exam should link back to `/papers/[slug]`.
- **Actual:** `/papers/[slug]` fetches submitted attempts and shows `Best: X/Y` on the **Take timed test** button, but clicking it starts a brand-new attempt with no link to view past results. Conversely, `/results/[attemptId]` only shows `Back to dashboard`.
- **Recommended Fix:** Render a past attempts section (or "Review results" link) on `/papers/[slug]`, and add a contextual "Back to paper" link on exam result pages.

---

### 5. [MEDIUM] Chronological Sorting Bug: MBA June Sorted Above December in the Same Year
- **Routes:** `/papers` (sidebar and main grid), question search, key terms
- **File:** `backend/app/services/content.py` (lines 232, 475, 624)
- **Expected:** Descending chronological order (`December 2017` above `June 2017`, `December 2016` above `June 2016`, etc.).
- **Actual:** `June` appears above `December` for 2017, 2016, 2015, 2012, and 2011.
- **Root Cause:** Query orders by `Exam.year.desc().nullslast(), Exam.slug.desc()`. Alphabetically, `'mba-2017-june' > 'mba-2017-dec'` (`'j' > 'd'`).
- **Recommended Fix:** Order by a numeric month/session rank (e.g., Dec/Nov > June/May) or add a sortable exam date/session order column.

---

### 6. [MEDIUM] Duplicate & Truncated Section Pills on Paper Cards Hide Entire Sections
- **Route:** `/papers` (main grid)
- **File:** `frontend/src/components/papers/papers-browser.tsx` (lines 266–276)
- **Expected:** Section pills should aggregate by subject (or show distinct subsection names / `+N more`) and reflect all sections of the paper.
- **Actual:** `exam.sections.slice(0, 5)` maps raw sections directly to subject labels without deduplicating:
  - `BBA 2005-2006` (83 Qs) shows `Mathematics (30)`, `Language (5)`, `Language (10)`, `Language (5)`, `Language (10)` (60 Qs), completely hiding `Analytical (20)` and `Writing (3)`.
  - Older papers (`BBA 2008-2009`, `MBA 2000-2001`, `MBA 2008-2009`, `BBA 2019-2020`, `BBA 2013-2014`, `BBA 2009-2010`) display duplicate `Writing (...)` pills and drop trailing sections.
- **Recommended Fix:** Aggregate question counts by `subjectSlug` before rendering the pills.

---

### 7. [MEDIUM] Corrupted Paper Metadata (`total_marks` & `general_instructions`) on Older Papers
- **Routes:** `/papers`, `/papers/bba-2005-2006`, `/papers/mba-2017-june`
- **Files:** `export/exams.json` (lines 12–35), `export/sections.json`
- **Actual:**
  - `BBA 2005-2006` (83 Qs), `BBA 2006-2007` (93 Qs), `BBA 2007-2008` (82 Qs), and `BBA 2008-2009` (81 Qs) all display `· 30 marks`.
  - `/papers/bba-2005-2006` renders Section I Mathematics instructions (`"30 Questions"`, `"DO NOT USE CALCULATOR..."`) in the paper-level **General instructions** box.
  - Minor metadata formatting issues: lowercase `Section II: language and communication` on `bba-2005-2006` and raw bracketed `[70 MARKS]` on `mba-2017-june`.
- **Recommended Fix:** Clean the exported exam/section metadata and re-ingest into the database.

---

### 8. [MEDIUM] Console 404 Errors on Every Unstarted Paper or Practice Page
- **Routes:** `/papers/[slug]`, `/solve/exam/[slug]`, `/solve/subtopic/[slug]`, `/solve/question/[key]`
- **Files:**
  - `backend/app/services/practice.py` (lines 300–305)
  - `frontend/src/components/papers/paper-actions.tsx` (line 61)
- **Actual:** Opening any unstarted paper or practice view calls `GET /api/v1/practice/sessions/{scope}` → **404 Not Found** (`practice_session_not_found`), logging console network errors on normal navigation.
- **Recommended Fix:** Return `200 OK` with `null` (or `204 No Content`) when a user has no session for an existing scope, or hydrate via the sessions list endpoint.

---

### 9. [MEDIUM] Exam Results Analytics, Navigator Filter & Question Grid Discrepancies
- **Route:** `/results/[attemptId]`
- **Files:**
  - `frontend/src/components/results/result-view.tsx` (lines 119, 149, 296, 321–325, 340)
  - `frontend/src/components/shared/meter.tsx` (lines 5–8)
- **Issues Found:**
  1. **Missing `Unscored` filter in sidebar:** Sidebar filter pills (line 119) include only `all`, `wrong`, `correct`, `blank`, `flagged`, omitting `unscored` (present in the main review bar at line 340).
  2. **Duplicate numbers in Question Jump Grid:** Line 149 renders `item.question.number`, causing Part II Writing items to appear as duplicate `1` and `2` buttons immediately after `40`.
  3. **Misleading `Meter` bars & counts:** Passing `row.accuracy ?? 0` into `Meter` renders a red `bg-error` dot (`Math.max(2, 0)%`) for unattempted `0/0` subjects/topics. Additionally, **By Topic** (line 321) displays `correct / (correct + wrong)` instead of total questions in that topic, and **By Subject** (line 296) draws an accuracy bar next to raw marks (`0.75/25`).
- **Recommended Fix:** Add `unscored` to sidebar filters; distinguish Part II items in the jump grid (e.g., `W1`/`W2` or grouped by part); render a neutral empty state in `Meter` when `value === null`; clarify attempted vs total question counts.

---

## Low Priority & Polish Bugs

### 10. [LOW] Stale KPI Subtitle `"Real IBA exam rules"` on `/papers`
- **Route:** `/papers`
- **File:** `frontend/src/components/papers/papers-browser.tsx` (lines 124–131)
- **Actual:** Once a user submits at least one exam, KPI card 4 switches from `Exam Marking` (`+1 / −0.25`) to `Avg Best Accuracy` (`50%`), but keeps the hardcoded subtitle `Real IBA exam rules`.
- **Recommended Fix:** Switch the subtitle conditionally when `avgAccuracy !== null` (e.g., `"Across attempted papers"`).

---

### 11. [LOW] Sidebar Accordion Question Totals Don't Reflect Search Filter
- **Route:** `/papers` (left sidebar)
- **File:** `frontend/src/components/papers/papers-sidebar.tsx` (lines 82–88, 201)
- **Actual:** Searching for a non-matching term updates headers to `MBA (0)` and `BBA (0)` while still displaying unfiltered totals (`2,018 Q` and `1,107 Q`).
- **Recommended Fix:** Compute the displayed question sum from the filtered `list`.

---

### 12. [LOW] `/papers` Filters Are Ephemeral and Desynced Between Sidebar & Main Grid
- **Route:** `/papers`
- **Files:**
  - `frontend/src/components/papers/papers-browser.tsx` (lines 19–20)
  - `frontend/src/components/papers/papers-sidebar.tsx` (lines 35–36)
- **Actual:** Program filter and search text live in independent local `useState` hooks; reloading or using browser Back resets them, and changing filters in one pane does not update the other.
- **Recommended Fix:** Sync `program` and `q` via URL search parameters (or shared state synced to URL).

---

### 13. [LOW] Duplicate API Fetches, Subtopic Title/Exit Link & Minor Accessibility Issues
- **Duplicate attempts fetches & KPI flash:** Both `papers-sidebar.tsx` (lines 41–71) and `papers-browser.tsx` (lines 24–50) independently call `listAttempts` (`submitted` and `in_progress`) on mount (4× calls in dev StrictMode), and `Papers Attempted` briefly flashes `0/44` before client hydration completes.
- **Subtopic practice title & exit destination:** `frontend/src/app/[locale]/(exam)/solve/[...scope]/page.tsx` (lines 127–134) formats the header directly from the URL slug (`"Base Shift Tax Commission Election"` instead of the taxonomy name `"Base-Shift, Tax, Commission & Election Problems"`) and hardcodes `exitHref = "/study"` even when navigated from `/papers/[slug]`.
- **Missing `id`/`name` on search inputs:** The `<input type="search">` elements in `papers-browser.tsx` (lines 175–182) and `papers-sidebar.tsx` (lines 158–165) lack `id`/`name` attributes (flagged by Chrome DevTools Issues).

---

## Verified Working Flows
- **Navigation & Routing:** Navbar (`Past Questions`), Dashboard Quick Launch, Quick Jump (`Cmd+K`), sidebar paper links, breadcrumbs, and 404 handling for invalid `/papers/[slug]` URLs.
- **Paper Detail Analytics (`/papers/[slug]`):** Section distribution bars synced with section tabs, expandable topic breakdowns, topic links (`/study/[slug]`), and subtopic drill links (`/solve/subtopic/[slug]`).
- **Untimed Practice UI (`/solve/exam/[slug]`, `/solve/question/[key]`):** KaTeX rendering (light & dark mode), empty-answer validation, `Check answer`, `Show solution`, `EN / বাংলা` toggle, `Ask AI` drawer, `Report a problem` modal, bookmarking/unbookmarking (syncs with `/saved` and navbar badge), Writing textarea + model approach, and `Reset session` (available via section navigator dialog on mobile).
- **Timed Exam & Grading (`/test/[attemptId]` → `/results/[attemptId]`):** Countdown timer, answer selection/deselection/clear, flagging, Writing word counter, `Save & exit (resume later)` with resume banners on `/papers` and `/papers/[slug]`, `Review & Submit` modal, `+1 / −0.25` grading (excluding unscored Writing), automatic redirect from submitted `/test/[id]` → `/results/[id]`, and `Retry mistakes` end-to-end flow.
- **Responsive & Dark Mode:** Clean layout with no horizontal overflow on mobile (`375×812`) or contrast issues in dark mode.
