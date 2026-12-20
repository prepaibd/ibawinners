# Past Questions Module — Final QA Report

- **Date:** 2026-12-20
- **Sources:** Gemini's browser audit (`docs/past-questions-bug-report.md`), a full code review of the backend, frontend and deploy config, and checks against the local API (`localhost:8000`).
- **Scope:** `/papers`, `/papers/[slug]`, `/solve/*`, `/test/[id]`, `/results/[id]`, and the entry and exit points (`/dashboard`, Quick Jump, `/saved`, `/progress`, `/study/[topic]`).
- **Summary:** All 13 of Gemini's findings are confirmed, and 22 more issues were found (N1–N22). **32 of the 35 are fixed. 2 are partly fixed: N7 needs official timing and marking data, and N21 has backend tests but no frontend test runner. 1 is deferred: N19, because Bangla is not enabled yet.** See section 0 for the status of each item.

| Severity | Count |
|---|---|
| Critical | 1 (N1, deploy blocker) |
| High | 3 (N2, N3, G1) |
| Medium-High / Medium | 15 |
| Low-Medium / Low | 16 |

---

## 0. Fix status (all items)

Checks: backend `uv run pytest` **112 passed** and `ruff check` is clean. Frontend `tsc --noEmit` is clean. Pages render on a local dev server: `/papers`, a paper page, paper-scoped and cross-paper `/solve`, `/study/{topic}?program=…&from=…` and `/dashboard` return 200, and unknown slugs return 404.

| # | Status | What changed |
|---|---|---|
| N1 | ✅ Fixed | `docker-compose.prod.yml` passes `NEXT_PUBLIC_API_BASE_URL`/`NEXT_PUBLIC_AUTH_API_URL` (`https://ibawinners.com/api/v1`) and `MEDIA_PROXY_ORIGIN=http://backend:8000` as build args, and sets `API_INTERNAL_URL=http://backend:8000/api/v1`. The `frontend/Dockerfile` defaults are back to `""`, and the build fails if they are empty. |
| N2 | ✅ Fixed | `exam-runner.tsx`: per-question revision numbers (only a still-current revision is marked clean), one save in flight at a time (later saves queue), and a keepalive flush on `pagehide`/`visibilitychange`. Submit flushes first. |
| N3 | ✅ Fixed | The server owns the result. The first recorded outcome per question sticks (reveal then check stays `revealed`, wrong then correct stays `wrong`). The check response returns `result` (this attempt) and `recordedResult`. PUT ignores `result`. After a reload, "Show solution" loads the solution with `getQuestionSolution` instead of calling check again. The UI says "Not counted" when the verdict differs from what was recorded. |
| N4 | ✅ Fixed (decision: **clock keeps running**, as in the real exam) | The server rejects saves after `expires_at + 30 s` (409 `attempt_expired`) and finalizes expired attempts lazily on get, list, resume and progress. A late submit grades only what was saved in time and records `submitted_at = expires_at`. The client locks answers at 00:00, shows a "Time is up" banner, and retries the automatic submit every 5 s. The exit button reads "Save & exit (timer keeps running)". |
| N5 | ✅ Fixed | New `use-draft-sync.ts`: debounced (1.2 s) PUT of selected options and essay text, flushed when the tab is hidden and on unmount. Used by both untimed runners. |
| N6 | ✅ Fixed | Hydration merges `{...restored, ...local}` and restores the position by question ID. It re-runs when the user changes. |
| N7 | ⚠️ Partly fixed | The UI now says "90 min (timed-test default)" and "Timed-test marking" instead of claiming real rules. **Per-program durations and marking need official data**, which the export does not have (`time_allowed` is null for all 44 papers). Set `duration_min`/`marking_scheme` per exam when known; ingestion preserves them. |
| N8 | ✅ Fixed | Cross-paper practice pages through results up to 300 questions and shows "showing X of Y". Only 404/422 become `notFound()`; other errors reach the error boundary; `premium_required` shows the premium notice. |
| N9 | ✅ Fixed | See section 1. |
| N10 | ✅ Fixed | Study links from a paper pass `?program=&from=`. The study page loads program-specific counts, filters worked examples by program, shows "MBA papers only" (or "BBA + MBA papers"), and has a "Back to {paper}" link. |
| N11 | ✅ Fixed | See section 1. |
| N12 | ✅ Fixed | `question/` sessions are hidden on the dashboard and titled "Saved question · {paper}". Saved cards link to "Open {paper} →". |
| N13 | ✅ Fixed | Retry covers **wrong + skipped** scorable questions (not open-ended or flagged-error ones), the button shows when either count is above 0, and it resumes an existing in-progress retry for the same source attempt. |
| N14 | ✅ Fixed | In results review the passage shows once per group; later questions say "Uses the same passage as the question above." |
| N15 | ✅ Fixed | New `GET /attempts/exam-summary` returns, per exam: submitted count, best, active and recent attempts. The browser, sidebar and paper actions use it (with a 3 s shared cache, so one request per page). |
| N16 | ✅ Fixed | New `GET /questions/groups?ids=…` (premium-gated) replaces fetching every source exam in full. |
| N17 | ✅ Fixed | Quick Jump matches every word across title, program, session and year ("mba 2017" and "dec 2017" now work). A failed load is retried, not cached as empty. |
| N18 | ✅ Fixed | New `PremiumRefreshRetry`: when a signed-in user hits the premium wall on SSR, the browser refreshes the token once and re-renders. Refresh is not done in SSR because the refresh cookie is path-scoped and rotates. `getQuestionDetail` now forwards cookies. |
| N19 | ⏸ Deferred (not a bug today) | Bangla is **not enabled**: `src/i18n/routing.ts` has `locales: ["en"]`, and `messages/bn.json` covers about 200 of 701 keys **across the whole app**. No user can reach a Bangla page, so translating only these components would change nothing on screen. Do it as part of the Bangla launch: move hardcoded strings to `useTranslations` (the `exam`, `results`, `solve` and `papers` namespaces already exist in `en.json`) and complete `bn.json`. |
| N20 | ✅ Fixed | `getExamDetail` is wrapped in React `cache()`. `/papers` shows an error card if `listExams` fails. |
| N21 | ⚠️ Backend done, frontend deferred | New backend tests in `tests/test_past_questions_fixes.py` and `tests/test_practice.py`: CORS PUT preflight, month order, timer enforcement, expired attempts not resumable, late submit, mistake retry, the exam summary, batch groups with premium gating, server-owned outcomes, and whole-paper session counts. There is also a metadata-cleanup test in `tests/test_ingestion.py`. The frontend has no test runner; adding Vitest/Playwright is a tooling decision left to you. |
| N22 | ✅ Fixed | Finished sessions show "Practice complete" with **Review**. Recent attempts show Review, Resume (only if still in progress) or Open paper. |
| G1 | ✅ Fixed | `PUT` added to CORS `allow_methods` (`backend/app/main.py`). |
| G2 | ✅ Fixed | Counts include only answers whose question is in the session. Exam-scope sessions are seeded with the whole paper, and a check appends missing IDs. **Migration `0007`** repairs existing sessions (tested in a rolled-back transaction: `exam/mba-2017-june` went from 1 to 72 question IDs). |
| G3 | ✅ Fixed | "Resume" appears only for `in_progress` attempts that have not expired. Abandoned attempts offer "Open paper". |
| G4 | ✅ Fixed | The paper page lists "Your timed attempts", each with "Review results →". Results has a "Back to paper" link. The subtitle shows "In progress" before "Best" (now in the sidebar too). |
| G5 | ✅ Fixed | `exam_chronological_order()`: year, then a month rank parsed from the session (Dec > Nov > … > Jan), then slug. Used by exam lists, attempts and custom tests. |
| G6 | ✅ Fixed | Subject pills on `/papers` are added up by subject, not per raw label. |
| G7 | ✅ Fixed at ingestion (instructions partly) | The export is generated upstream ("do not edit by hand"), so `backend/app/services/ingestion.py` now tidies it on import:<br>- A paper `total_marks` equal to a section or part total is dropped (BBA 2005-09 "30 marks", MBA 2000-01 "80 marks", MBA 2009-10 "75 marks").<br>- Bare "30 Questions" lines are removed from general instructions.<br>- Lowercase labels are title-cased ("Section II: Language and Communication", "Part II: Written Section").<br>- Multi-line marks are joined ("30 Questions \| 30 marks") and brackets removed ("[70 marks]" → "70 marks").<br>The Mathematics instructions ("Solve… DO NOT USE CALCULATOR…") stay at paper level: no calculator applies to the whole paper, and sections have no instruction field to move the text to. **Re-run ingestion to apply this to the database**, and report the source issues to the export owner too. |
| G8 | ✅ Fixed | `GET /practice/sessions/{scope}` returns `200 null` for a session that has not started. |
| G9 | ✅ Fixed | Results: the filter includes "Unscored", the grid labels open-ended questions W1…, a meter with no scorable questions is drawn empty (not 0 %), and subject rows show marks with accuracy as a caption. |
| G10 | ✅ Fixed | KPIs show "…" while loading, and the subtitle depends on whether you have attempts. |
| G11 | ✅ Fixed | Sidebar totals are computed from the filtered list. |
| G12 | ✅ Fixed | The program and search filters live in the URL on `/papers` (`?program=&q=`), shared by the browser and the sidebar. |
| G13 | ✅ Fixed | Duplicate attempt fetches are merged into one summary request. Search inputs have `id`/`name`. The subtopic title and exit were fixed earlier. |

### To deploy
1. **Restart the backend** so `alembic upgrade head` applies migration `0007` (the entrypoint runs it). The local dev DB is still at `0006`.
2. **Re-run content ingestion** to apply the G7 metadata cleanup.
3. **Rebuild the frontend** (`docker compose up -d --build frontend`); `localhost:3000` serves an old build.
4. Production: `docker-compose.prod.yml` changed (N1). The Dockerfile now refuses to build without the public API URLs.

---

## 1. "Paper breakdown & topic analytics": counts and links

### Does it show topic-wise question counts?
Yes. On each section tab, every topic row shows `N Qs (x%)`, and every subtopic chip shows `· N`. The counts come from each question's primary `topicId`/`subtopicId` (`frontend/src/app/[locale]/(app)/papers/[paperId]/page.tsx:118-211`). Every question in every paper resolves to a topic and subtopic in the taxonomy (0 missing), so the counts are complete.

### Where the links went (before this change), and why
| Click | Went to | Why | Problem |
|---|---|---|---|
| Topic name | `/study/{topic}` | Intended as "click a topic to study" (concept page) | Showed the topic across **all papers, BBA and MBA combined**. Example: `Percentage` is 3 Qs in MBA Dec 2025, but the page said 107. Worked examples were the 6 newest from any paper. No way back to the paper. |
| Subtopic chip | `/solve/subtopic/{subtopic}` | "Practise {subtopic}" | Practice over **all papers**, capped at 50, newest first. `Single-Slot Schedules · 5` opened 33 questions. On older papers this paper's questions could be **missing entirely**: BBA 2005-06 `Double-Blank Logic · 5` showed 50 of 80 with none from that paper, and MBA 2000-01 had 4 such chips. The title came from the URL slug ("Base Shift Tax Commission Election"). Exit went to `/study`. Questions showed no source paper. |

### Where they go now (fixed)
| Click | Goes to | What the page shows |
|---|---|---|
| Topic name | `/solve/paper/{exam}/topic/{topic}` | Only this paper's questions for that topic, in paper order. The count always equals the analytics count. |
| 📖 icon next to the topic | `/study/{topic}` | The concept/study page (unchanged). |
| Subtopic chip | `/solve/paper/{exam}/subtopic/{subtopic}` | Only this paper's questions for that subtopic. |

On the target page:
- **Title:** the real taxonomy name plus the paper, e.g. "Single-Slot Schedules · IBA (DU) MBA December 2025".
- **Subtitle:** "Subtopic practice · this paper" (or "Topic practice · this paper").
- **Progress:** "0/5 checked" and "Question 1 of 5", with a "Paper Q26" badge showing the question's original number.
- **Header link:** "Practise across all papers (33) →", which goes to the cross-paper practice.
- **Exit (✕):** back to `/papers/{exam}`.
- **Sessions:** the practice session is saved under `paper/{exam}/{kind}/{slug}`, so the dashboard's **Continue** button reopens the same page, at the same question.

Cross-paper practice (`/solve/topic|subtopic|key-term/...`) also improved:
- Every question shows a source badge ("IBA (DU) MBA December 2025 · Q2").
- The subtopic title uses the taxonomy name.
- Subtopic exit goes to the parent topic's study page.
- Ask AI and Report titles include the source paper.
- A resumed session restores the position by question ID instead of index.

**Verified:** typecheck passes. I rendered the pages on a local dev server: MBA Dec 2025 `Single-Slot Schedules` gives 5/5 with the all-papers link at 33, `Percentage` gives 3/3, and BBA 2005-06 `Double-Blank Logic` gives exactly 5. A sampled check of 40 topic and subtopic links across 10 random papers found **0 count mismatches**. Unknown paper or slug returns 404.

**Files changed:**
- `frontend/src/app/[locale]/(exam)/solve/[...scope]/page.tsx`: new `paper` scope, real subtopic names, source titles, premium notice instead of 404.
- `frontend/src/components/papers/paper-section-analytics.tsx`: new link targets and study icon.
- `frontend/src/app/[locale]/(app)/papers/[paperId]/page.tsx`: passes `examSlug`.
- `frontend/src/components/exam/practice-runner.tsx`: source badge, all-papers link, position restore by question ID.

> Note: the frontend on `localhost:3000` is the Docker production build. Rebuild it (`docker compose up -d --build frontend`) to see the change there.

---

## 2. Review of Gemini's report

| # | Gemini severity | Verdict | Notes |
|---|---|---|---|
| G1 CORS missing `PUT` | Critical | ✅ Confirmed → **High** | Production serves `/api/` on the same origin through nginx, so there is no preflight; only dev and cross-origin setups break. Its claim that essay drafts sync through PUT is **wrong**: the PUT never sends `entries` (N5). |
| G2 `3/1 done` | High | ✅ Confirmed → **Medium** | Happens only while G1 is broken. The suggested `Math.max` clamp would hide the symptom; count only entries whose question is in `question_ids`, and repair existing 1-element sessions. |
| G3 Resume on abandoned | High | ✅ Confirmed → **Medium** | A dead-end link, not data loss. Expired `in_progress` attempts have the same problem (N4). |
| G4 No past results / back link | Med-High | ✅ Confirmed (feature gap) | Also, when an attempt is in progress, the button subtitle still shows `Best` (`paper-actions.tsx:130-134`). |
| G5 June above December | Medium | ✅ Confirmed, wider | Also affects custom attempts (`backend/app/services/attempts.py:602`) and the `November 2014`/`May 2018` sessions. Sort by a session-month rank. |
| G6 Duplicate/truncated pills | Medium | ✅ Confirmed | |
| G7 Corrupted metadata | Medium | ✅ Confirmed, wider | `time_allowed` is null for **all 44** papers (N7). Also check MBA 2000-01 `80 marks` and MBA 2009-10 `75 marks`. |
| G8 404 noise on unstarted sessions | Medium | ✅ Confirmed | Also comes from `paper-section-runner.tsx:183` and `practice-runner.tsx:105`. |
| G9 Results filter/grid/meter | Medium | ✅ Confirmed | All three sub-issues. |
| G10 Stale KPI subtitle | Low | ✅ Confirmed | |
| G11 Sidebar totals ignore search | Low | ✅ Confirmed | |
| G12 Filters not in URL | Low | ✅ Confirmed | |
| G13 Duplicate fetches, subtopic title/exit, a11y | Low | ✅ Confirmed, **title and exit fixed** | Duplicate fetches and missing input `id`/`name` remain. |

---

## 3. New findings

### N1 [CRITICAL, deploy blocker] The next production build calls `localhost:8000`
- `frontend/Dockerfile:14` (uncommitted change) defaults `NEXT_PUBLIC_API_BASE_URL` to `http://localhost:8000/api/v1`.
- `docker-compose.prod.yml` passes only `NEXT_PUBLIC_AUTH_API_URL`, but `frontend/src/lib/api/http.ts:11-15` prefers `NEXT_PUBLIC_API_BASE_URL`.
- No `API_INTERNAL_URL` is set for the production frontend, so SSR also falls back to localhost inside the container.
- **Impact:** on ibawinners.com every page that loads data returns 404 or errors, and every browser API call fails.
- **Fix:** pass `NEXT_PUBLIC_API_BASE_URL=https://ibawinners.com/api/v1` as a build arg, and set `API_INTERNAL_URL=http://<backend service>:8000/api/v1` on the frontend service. Set the Dockerfile defaults back to `""` so a missing value fails loudly. Check that `MEDIA_PROXY_ORIGIN` matches the production backend service name.

### N2 [HIGH] Timed exam: answers changed during an autosave are lost
- `frontend/src/components/exam/exam-runner.tsx:330-346` (also `406-416`). When a save returns, `flushSave` clears every question it sent from `dirtyRef`. If the student changed one of those questions while the request was in flight, the newer answer is marked clean and never sent. `handleSubmit` sends only dirty answers, so the server grades the old one.
- The 1.2 s interval can also start overlapping saves that arrive out of order.
- **Fix:** keep a per-question revision counter and clear only when the saved revision is still current. Allow one flush in flight at a time. Flush on `visibilitychange` and `pagehide` (`keepalive`).

### N3 [HIGH] Practice results can be inflated or corrupted, and the numbers feed Progress
- After a reload, restored entries have a `result` but no `solution` (`paper-section-runner.tsx:186-193`). The UI therefore shows "Show solution", which calls check with `reveal=true` (`:1015-1018`) and **changes an earlier `correct` or `wrong` to `revealed`**. Correct/wrong option highlights are also missing after reload.
- Reveal, then Check, records `correct`. The server overwrites the result with no history (`backend/app/services/practice.py:204-213`).
- `PUT /practice/sessions/{scope}` accepts a client-supplied `result` (`practice.py:370-395`).
- `backend/app/services/progress.py:168-203` counts practice `correct`/`wrong` toward topic mastery.
- **Fix:** make `result` server-owned (ignore it in PUT). Never upgrade a `revealed` entry to `correct`, or store the first-try result separately. For already-checked entries, load the solution with `getQuestionSolution` instead of calling check again.

### N4 [MEDIUM-HIGH] The exam timer is enforced only in the browser
- `save_attempt_answers` and `submit_attempt` (`attempts.py:832-968`) never check `expires_at`, so answers can be saved and submitted after time is up.
- If the automatic submit at 00:00 fails, `autoSubmittedRef` stays `true` and nothing retries (`exam-runner.tsx:382-385`). The student is stuck at 00:00 and can still edit.
- The clock keeps running after "Save & exit (resume later)". Resuming the next day submits right away. Expired attempts still show as "Resume" on `/papers`, the sidebar and the dashboard.
- **Fix:** the server rejects saves after `expires_at` plus a short grace period, and finalizes expired attempts lazily on read or list. The client retries the automatic submit.
- **Product decision needed:** pause the timer on Save & exit, or label the button "timer keeps running".

### N5 [MEDIUM] Untimed practice drafts and selections are never saved
- The PUT never includes `entries` (`paper-section-runner.tsx:249-253, 326-330`; same in `practice-runner.tsx`). Essay drafts and selected-but-unchecked options are lost on reload or navigation.
- **Fix:** debounce a PUT that sends changed `selectedOptions`/`answerText` (no `result`).

### N6 [MEDIUM] Session hydration overwrites work done before it loads
- When `getPracticeSession` returns, `setEntries(restored)` replaces local state (`paper-section-runner.tsx:180-207`, `practice-runner.tsx:102-125`). Anything checked or typed before the GET resolved disappears from the UI.
- **Fix:** merge restored entries into local state, local first, and hydrate once per scope.

### N7 [MEDIUM] Every paper uses the same default duration and marking
- `time_allowed` is null for all 44 exports. `duration_min` defaults to 90 and the marking scheme to +1/−0.25 (`backend/app/models/content.py:98-106`). BBA and MBA papers from 2000 to 2025 all get identical timed rules, yet `/papers` calls them "Real IBA exam rules".
- **Fix:** set `duration_min` and `marking_scheme` per program or era from the official rules. Ingestion already preserves these as platform-owned fields.

### N8 [MEDIUM] Topic/subtopic practice is capped, and errors become 404s
- Cross-paper topic and subtopic practice loads at most 50 questions, newest first, with no "showing 50 of N" notice (`solve/[...scope]/page.tsx`). Sections are capped at 100.
- Any API error (a 500, network failure) still shows a 404. `premium_required` now shows a premium notice instead (fixed in this change).
- **Fix:** paginate or raise the limit and show the total. Let 5xx errors reach the error boundary.

### N9 [MEDIUM] Analytics links opened other papers' questions — ✅ FIXED (see section 1)

### N10 [MEDIUM] The topic study page ignores program and paper
- `/study/[topic]` calls `getTopicDetail` with no `program`, so counts and difficulty combine BBA and MBA. Worked examples come from any paper.
- **Fix:** pass the program (from the user's profile, or `?program=`) and show program-specific counts.

### N11 [LOW-MEDIUM] Cross-paper practice gave no source paper — ✅ FIXED (see section 1)

### N12 [LOW-MEDIUM] Saved questions create one-question sessions on the dashboard
- Each bookmarked question opened from `/saved` (`/solve/question/{slug}`) creates its own practice session titled with the paper name. The dashboard fills with `1/1 done` cards that look like paper sessions.
- Saved cards also have no "Open in paper" link, although `examSlug` is in the bookmark preview.
- **Fix:** skip session persistence for the `question/` scope (or title it "Saved question"), and add an "Open in paper" link.

### N13 [LOW-MEDIUM] Mistake retry ignores blanks and creates duplicate attempts
- Retry selects only `is_correct = False` (`attempts.py:633-641`). The button is hidden when `wrongCount = 0`, even with blanks (`result-view.tsx:235`).
- Mistake retry never looks for an existing attempt to resume, so each click creates another `in_progress` attempt.
- **Fix:** offer "Retry wrong + skipped", and resume an in-progress retry for the same source attempt.

### N14 [LOW] The results review repeats passages
- `review-card.tsx:101` renders the full passage on every question in a group, so a 5-question passage appears 5 times. Render it once per group.

### N15 [LOW] "Best" and "attempted" are calculated in the browser from capped lists
- `papers-browser.tsx:32` and `papers-sidebar.tsx:49` use the latest 100 submitted attempts. `paper-actions.tsx:47` uses the latest 20 of any status. Heavy users get an undercounted "Papers Attempted" and a wrong "Best".
- **Fix:** add one per-exam summary endpoint (best score, attempt count, active attempt). This also removes G13's duplicate fetches.

### N16 [LOW] Cross-paper practice fetches every source exam in full
- To find passages, the solve page fetches the full detail of every distinct source exam. A subtopic spread over 30 papers means 30 large SSR requests, and failures are swallowed, so passages go missing without notice.
- **Fix:** have `/questions` return each question's group, or add a batch groups endpoint.

### N17 [LOW] Quick Jump search is too literal
- The whole query is matched against one field at a time, so "mba 2017" and "dec 2017" find nothing (`quick-jump-dialog.tsx:83-90`). A failed exam load is cached as empty for the rest of the session.
- **Fix:** split the query into words and match every word across title, program, session and year.

### N18 [LOW, latent while all papers are free] Premium access breaks after token expiry on server-rendered pages
- SSR forwards cookies but never refreshes them, and the access token lasts 15 minutes (`access_token_ttl_min = 15`). A premium user who hard-reloads a premium paper after that sees the paywall (`/papers/[slug]`) or the premium notice (`/solve`).
- `getQuestionDetail` (`lib/api/questions.ts:37`) forwards no cookies.
- **Fix:** refresh the token in middleware before SSR.

### N19 [LOW → deferred] Bengali locale is mostly untranslated (Bangla is not enabled yet; see section 0)
- `papers-sidebar`, `paper-section-analytics`, `result-view`, `exam-runner`, `paper-section-runner` and `practice-runner` use no translations. `paper-actions`, `papers-browser` and the premium card mix in hardcoded English.

### N20 [LOW] Redundant SSR fetches
- `/papers/[slug]` calls `getExamDetail` twice per request (`generateMetadata` and the page), and `no-store` means the full payload is fetched twice. Wrap it in React `cache()`.
- `listExams()` on `/papers` has no error guard, so an API outage breaks the whole page.

### N21 [LOW] Test gaps
- Backend tests don't cover CORS methods, `expires_at` enforcement, exam sort order, practice-session counts, or trust in client-sent results.
- The frontend has no tests.

### N22 [LOW] Dashboard polish
- Finished practice sessions (answered = total) still say "Continue". They should say "Review" or show a completed state.

---

## 4. Consolidated list and recommended fix order

| Priority | Items |
|---|---|
| 1. Before the next deploy | **N1** |
| 2. Data integrity | **N2**, **N3**, **G1** (→ G2, then repair 1-element sessions), **N4** |
| 3. Practice UX | N5, N6, N8, G8, G3, N12 *(N9, N11 done)* |
| 4. Content & data | G5, G7, N7, G6, N10 |
| 5. Results & navigation | G4, G9, N13, N14, N15 |
| 6. Polish & performance | G10, G11, G12, G13 (rest), N16–N22 |

## 5. Verified working (from Gemini's audit, still valid)
Navigation and breadcrumbs, invalid-slug 404s, section distribution bars and tabs, KaTeX in light and dark mode, Check answer, Show solution, EN/বাংলা solution toggle, Ask AI, Report, bookmarks, Writing textarea and model approach, Reset session, timed countdown, flagging, word counter, Save & exit with resume banners, Review & Submit, +1/−0.25 grading that excludes unscored Writing, redirect from a submitted test to results, Retry mistakes, and mobile/dark-mode layout.
