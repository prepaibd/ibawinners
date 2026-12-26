# IBA Winners: production checklist

Audited 2026-12-24 against the code, the local stack, the Contabo server (read-only) and https://ibawinners.com.

**The site is already public.** It has 20 user accounts and serves an old build (`87585f2`, database migration `0003`) that has no question bank. Treat this launch as an upgrade of a live site, not a first deploy.

Code fixes marked `[x]` were made on 2026-12-24 and tested locally. **They are not live until you commit and deploy.**

- **P0**: must be done before you announce the site
- **P1**: do in launch week
- **P2**: soon after

## Decisions only you can make

- [x] **Payments:** Manual **bKash & Nagad Send Money** — user sees bKash/Nagad numbers, submits a short form (method, transaction ID, total amount, sender mobile number), and admin manually verifies and upgrades the user from `free` to `premium`. See the payment section below.
- [x] **What is Premium?** Decided and enforced in ingestion + migration `0008`:
  - **Free (30 papers):** latest 2 distinct years + all papers from 2014 and earlier for both BBA (12 free) and MBA (18 free), all study notes/key terms, topic quizzes from free papers, progress tracking, and **5 typed Ask AI messages/day** (+ free cached chips).
  - **Premium (all 44 papers):** unlocks the remaining 14 papers (2015–2016 BBA, 2015–2023 MBA), full 3,125-question topic bank, and **60 typed Ask AI messages/day** + AI Tutor.
  - **Pricing tiers:** `৳799`/3 months (90 days) · `৳1,499`/6 months (180 days) (monthly excluded). Admin panel at `/admin` allows toggling any paper's `free`/`premium` status (preserved across re-ingests).
- [x] **Content rights:** Confirmed comfortable publishing past IBA papers under IBA Winners with independent/non-affiliation disclaimer and copyright/removal notice (`support@ibawinners.com`) added to Terms.
- [x] **Test rules:** Confirmed official IBA DU BBA & MBA written exam duration is **2 hours (120 min = 90 min MCQ + 30 min descriptive writing)** with **+1 / −0.25** MCQ negative marking. Full papers with a writing section (42/44) now default to `120 min`; MCQ-only papers (2/44) stay `90 min`; partial recalled papers (`< 50` Qs) are badged clearly.

## P0: blockers

### Pages and features
- [x] Fake checkout removed. `/checkout/*` redirects to pricing, which shows "Coming soon" (switch: `PAYMENTS_ENABLED` in `frontend/src/components/site/plans.ts`).
- [x] Payment wording now says Premium is not on sale yet.
- [x] **Fix the plan descriptions.** Pricing, landing page, signup, profile, FAQ, About and Terms in `en.json` now match the enforced 30-free / 14-premium paper split, 5 vs. 60 Ask AI daily limits, `৳299` / `৳799` / `৳1,499` tiers, and 120-min exam structure.
- [x] Privacy and Terms rewritten to match what the app really does.
- [ ] **Read both pages and approve them,** ideally with legal advice. They are my drafts, not legal advice.
- [x] Placeholder text removed from the contact page. It shows `support@ibawinners.com`.
- [ ] **Create the `support@ibawinners.com` mailbox.** Contact, Privacy and Terms all point to it, and the domain has no MX record, so mail would bounce. Cloudflare Email Routing can forward it to an existing inbox.
- [x] `/forgot-password` removed (redirects to login), along with the hidden mock email/password form.
- [x] Account deletion added to the profile page. It asks for a fresh sign-in first if the last one was over 10 minutes ago.
- [x] Error pages added. Papers and study topics also no longer show "Page not found" when the backend is down.

### Data safety and secrets
- [ ] **Back up the production database before deploying,** and copy the dump off the server.
- [ ] **Schedule daily backups:** the script is ready and tested (`deploy/backup.sh`). Add the cron line from its header on the server, and set `RCLONE_REMOTE` for an off-server copy.
- [x] Backup and restore tested locally with sample data.
- [ ] Test one restore of a real production dump.
- [ ] **Change the Postgres password.** It is a weak default, though the database is not exposed publicly. Change it in Postgres with `ALTER USER` as well as in `.env`.
- [ ] **Give production its own `JWT_SECRET` and `SESSION_SECRET`** if they still match local dev, as the deploy notes say.
- [ ] Set a spending cap and alert on the Gemini key. The app limits usage per user but has no overall cap.

### Deploy
- [ ] Commit everything, including the earlier `ingestion.py` change. Lint and all 112 backend tests pass with it.
- [ ] Merge to `main`.
- [ ] On the server, move aside the untracked `docker-compose.prod.yml` and `deploy/`. **`git pull` will refuse to overwrite them:** both are now tracked in `main`, and the server copies differ.
- [x] Migrations `0004` to `0007` and the question import rehearsed locally from the production schema version, using sample users and chats.
- [ ] Optional: repeat on a copy of the production database. `0006` turns AI chats about old questions into general chats and deletes unmatched question reports (currently 0 reports, 3 chats).
- [ ] Pull and rebuild: `docker compose -f docker-compose.prod.yml up -d --build --remove-orphans`. Migrations run automatically. The flag removes the old, unused mailpit container.
- [ ] Restart nginx so it loads the new config: `docker compose -f docker-compose.prod.yml restart ibawinners-nginx`
- [ ] Load the questions: `docker compose -f docker-compose.prod.yml exec backend python -m app.cli.ingest --export-dir /data/export --verify-media`
- [ ] Confirm 44 papers, 3,125 questions and 3,125 solutions in the production database.
- [ ] Write down the rollback: previous commit plus the database dump. The old code will not run safely on the new schema.

### Test on production after deploying
- [ ] Google sign-in, sign-out, and staying signed in after 15 minutes.
- [ ] One full timed test: start, save and exit, resume, submit, review.
- [ ] Untimed practice, bookmarks, progress and dashboard.
- [ ] Ask AI: a real answer, the daily limit message, and behaviour when Gemini fails.
- [ ] Math and figures display correctly on several papers.
- [ ] A real Android phone on mobile data, plus iPhone Safari.
- [ ] The rest of `docs/past-questions-browser-checklist.md`; every box there is still unticked.

### Manual bKash / Nagad payment (before opening Premium)
- [ ] You: set `BKASH_NUMBER`, `NAGAD_NUMBER`, and `ADMIN_EMAILS` in production `.env`, and confirm the refund wording in Terms.
- [x] Build: `/checkout/quarterly` and `/checkout/halfyear` pages showing bKash/Nagad numbers + form (method, transaction ID, total amount, sender mobile number), pending status, unique active TxID check, `/admin` approve/reject screen + paper free/premium toggle, and real expiry enforcement reverting expired Premium accounts to `free`.
- [x] Added live prices, manual payment verification, and refund terms to Terms, and payment submission data to Privacy.
- [x] Turned on `PAYMENTS_ENABLED` and removed the temporary `/checkout/:path*` redirect in `frontend/next.config.ts`.

## P1: launch week

### Security and operations
- [ ] Turn on "Always Use HTTPS" in Cloudflare. `http://ibawinners.com` returns the page instead of redirecting.
- [x] HSTS and a basic Content-Security-Policy added in nginx. A stricter script policy can come later.
- [x] Security headers now also apply to `/media/` and `/_next/static/`.
- [ ] Add an uptime monitor on `/api/v1/health/ready` (the plain `/health` does not check the database).
- [ ] Add error tracking for the frontend and backend, such as Sentry.
- [x] Docker logs capped at 50 MB per container.
- [x] Healthchecks added for backend and frontend, `uv` pinned, unused mailpit removed from production.

### Content
- [ ] Have a subject expert spot-check answers and solutions, for example 5 questions per paper.
- [ ] Review the 1 question flagged `question_error`.
- [ ] Review the 90 free-response and 125 open-ended questions, which are harder to score automatically.
- [ ] Decide who reads question reports. They are saved to the database, but there is no screen or alert for them.
- [ ] Hide or fill topics that show "Study guide coming soon".

### Search and sharing
- [x] `sitemap.xml` (145 pages) and `robots.txt` added.
- [x] Social sharing image and Open Graph tags added.
- [ ] Register the site in Google Search Console.
- [ ] Add analytics, and mention it in the privacy policy.

## P2: soon after

- [ ] Confirm the new CI workflow (`.github/workflows/ci.yml`) passes on its first pull request. It runs lint, tests, build and typecheck.
- [ ] Add browser tests for sign-in, the timed test and practice. The frontend has no tests.
- [ ] Shrink heavy pages: `/study` is about 550 KB of HTML and `/papers` 360 KB, before compression.
- [ ] Do an accessibility pass: keyboard use, screen reader, contrast.
- [ ] Finish Bangla before enabling it; about 200 of 701 strings are translated.
- [ ] Move rate limits to Redis if you ever run more than one backend process.
- [ ] Build the study module (`docs/study-module/MATH_STUDY_PLAN.md`). It is a plan of about 10 weeks and should not hold up launch.

## Already checked and fine

- [x] Backend: 112 tests pass and lint is clean
- [x] Frontend: typecheck is clean and `npm audit` finds 0 vulnerabilities in production packages
- [x] Local stack: the 19 main pages tested return 200, and an unknown page returns 404
- [x] Local database has all 44 papers, 3,125 questions and 3,125 solutions
- [x] Session cookies are HttpOnly and Secure in production; CSRF check and rate limits are in place
- [x] API docs are hidden in production, and the app refuses to start with the placeholder secrets
- [x] Premium access to papers is enforced on the server, not only in the browser
- [x] `www` redirects to the main domain
- [x] No 500 errors or tracebacks in the current production backend logs

Not covered by this audit: load testing, a full security review, hands-on browser testing, and the accuracy of the questions.
