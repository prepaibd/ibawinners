# IBA Winners — frontend

Exam preparation for IBA (DU) BBA and MBA admission tests. Frontend only; runs on mock data until a REST API is connected.

## Quick start

```bash
npm install
npm run dev        # http://localhost:3000  (rebuilds content first)
npm run build && npm start
npm run typecheck
```

Requires Node 20+.

## Stack

Next.js 16 (App Router, Turbopack) · TypeScript · Tailwind CSS v4 · next-intl (i18n) · next-themes (light/dark) · KaTeX (server-rendered math) · lucide-react icons · self-hosted fonts via Fontsource (Inter, Plus Jakarta Sans, Hind Siliguri for Bangla).

## Project structure

```
content/
  source/<paper-id>/        Your files, never edited by scripts
    paper.json              questions as extracted
    solutions.json          answers + EN/BN explanations (source of truth for answers)
    topic-map.json          "section-number" -> topic name
    patches.json            editorial fixes: stem fixes, flags, topic overrides, notes
  papers.config.json        per-paper settings: program, access (free/premium), duration, marking
  topics.json               topic catalog (ids, EN/BN names, aliases matching topic-map names)
  concepts.json             formula/rule/method ids used by solutions (links to study materials later)
  generated/                built by `npm run content` (git-ignored)
scripts/build-content.mjs   merges + validates the above
messages/en.json            all UI strings (bn.json started)
src/
  app/[locale]/             routes (page.tsx = landing; [...rest] = "coming soon" for unbuilt routes)
  components/ui/            Button, Card, Badge, Container
  components/layout/        header, footer, logo, theme + mobile menu
  components/landing/       landing page sections
  components/shared/        MathText (renders $LaTeX$ inside text)
  lib/api/                  REST client + content API (mock <-> real switch)
  types/content.ts          shared data models
  i18n/                     locale routing and message loading
  proxy.ts                  locale handling (Next 16's replacement for middleware)
```

## Adding a past paper

1. Create `content/source/<paper-id>/` with `paper.json`, `solutions.json`, `topic-map.json` (and optionally `patches.json`).
2. Add an entry to `content/papers.config.json`.
3. Run `npm run content`. It prints a warning for any missing answer key, unknown topic or concept, answer that isn't an option, or patch that didn't match.

Question ids are `<paper-id>:<section>-<number>`, e.g. `iba-mba-2015-dec:2-31`.

### Patches (`patches.json`)

| Key | Effect |
|---|---|
| `stemReplace` | Exact text replacements in a stem (e.g. broken LaTeX) |
| `flags` | `defective` → shown, not scored · `multipleValid` + `acceptedAnswers` → every listed option is marked correct |
| `topicOverrides` | Re-tag a question with a topic id |
| `groupNotes` | Note shown above a question group (keyed by its first question) |

Changes currently applied to the Dec 2015 MBA paper: Q31 LaTeX fixed; Q56 marked defective; Q44 (B, C) and Q64 (A, E) accept both valid answers; Q61–65 re-tagged Ordering & Arrangement, Q19 Prepositions, Q15 Pronouns & Modifiers, Q37 Number Properties; note added that RC line numbers refer to the printed paper.

## Exam settings to confirm

`durationMin: 120` and marking `+1 / −0.25 / 0` in `papers.config.json` are editable defaults (`formatVerified: false`). Replace them with the official IBA pattern when confirmed.

## Connecting the backend

Set `NEXT_PUBLIC_API_BASE_URL`. Every function in `src/lib/api/` then calls REST endpoints instead of reading mock files:

| Endpoint | Returns |
|---|---|
| `GET /papers?program=` | `PaperSummary[]` |
| `GET /papers/:id` | `Paper` |
| `GET /topics` | `Topic[]` |
| `GET /concepts` | `Concept[]` |

Models are in `src/types/content.ts`. Auth (email/password + Google), attempts, bookmarks and payments (bKash/Nagad, handled server-side) come in the next builds.

## Adding Bangla

Content is already localized (`{ en, bn? }`). For the UI: complete `messages/bn.json` to mirror `en.json`, then add `"bn"` to `locales` in `src/i18n/routing.ts`. Bangla pages are served under `/bn/...`.

## Design tokens

Colors live as CSS variables in `src/app/globals.css` (`:root` for light, `.dark` for dark) and are exposed to Tailwind as `bg-primary`, `text-muted`, `bg-success-tint`, etc. Change values there to re-theme the whole app.
