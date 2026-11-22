# IBA Winners: Frontend Plan

Nov 22, 2026 · @Delowar

## Overview

IBA Winners is a mobile-first web app for students in Bangladesh preparing for the IBA (DU) BBA and MBA admission tests. This phase covers the frontend only, running on mock data, built so a REST backend can be connected later without rewriting pages.

**Status:** every page below is built in Next.js and runs locally. Accounts, attempts and bookmarks are saved in the browser; Google sign-in and bKash/Nagad payments are simulated.

**Core features**

1. Previous years' questions by program, year and section, solved in an exam-like interface with timer, instant scoring and explanations.
2. Study materials by subject and topic (notes, formulas, rules, tips) with search and bookmarks.
3. Practice: topic quizzes, timed mock tests and a progress dashboard (accuracy, weak topics, streaks, history).
4. Student account screens: sign up, log in, profile, saved items.

**Requirements:** responsive and mobile-first; clean, fast and accessible; reusable components; realistic mock data shaped for an API; English-first with Bangla-ready structure.

## Sitemap and pages

20 route patterns (about 90 pre-rendered pages) are built across four areas; dynamic routes are pre-rendered for every paper, section, topic and plan.

| Route | Page | Area |
| --- | --- | --- |
| / | Landing: hero with exam preview, programs, features, try-a-real-question, how it works, pricing, FAQ | Public |
| /pricing | Free, monthly and 6-month plans with comparison table | Public |
| /checkout/\[plan\] | bKash / Nagad checkout (simulated) | Public |
| /about, /contact, /privacy, /terms | Content pages (privacy and terms are drafts) | Public |
| /login, /signup | Email + password or Google; program choice at signup | Account |
| /forgot-password | Reset link request | Account |
| /dashboard | Greeting, test countdown, stats, continue card, weak topics, recent tests | App |
| /papers | Past papers by program (BBA, MBA) | App |
| /papers/\[paperId\] | Paper details, full test, practise by section | App |
| /test/\[testId\] | Exam screen for a full paper, a section or a topic quiz | Exam |
| /results/\[testId\] | Score, section and topic breakdown, answer review (EN / বাংলা) | App |
| /practice | Mock tests and topic quizzes by subject | App |
| /study | Topic browser with search, subject filter, saved filter | App |
| /study/\[topicId\] | Key concepts, worked examples, related topics | App |
| /progress | Accuracy by subject, activity, topic mastery, history | App |
| /saved | Bookmarked questions and topics | App |
| /profile | Details, plan, theme, language, log out, reset data | App |

Test ids: `paper-<paperId>` (full paper), `paper-<paperId>-s<n>` (one section), `topic-<topicId>` (topic quiz). Unknown URLs show a 404 page.

## Design direction

Blue signals trust, warm gold marks "winning" moments (streaks, achievements, key CTAs). The style is calm and clean: rounded cards (12 px), soft shadows, generous white space, 44 px tap targets, and a distraction-free exam screen with no navigation.

**Light mode**

| Role | Hex | Usage |
| --- | --- | --- |
| Primary | #1D4ED8 | Buttons, links, active nav, selected option |
| Primary hover | #1E3A8A | Hover / pressed states |
| Primary tint | #DBEAFE | Selected backgrounds, badges |
| Secondary | #0F766E | Study materials, mastery, tips |
| Accent | #F59E0B | Streaks, highlights, CTAs (dark text on top) |
| Background | #F8FAFC | Page background |
| Surface | #FFFFFF | Cards, dialogs |
| Border | #E2E8F0 | Dividers, inputs |
| Text / muted | #0F172A / #475569 | Body / secondary text |
| Success | #15803D (tint #DCFCE7) | Correct answers |
| Error | #DC2626 (tint #FEE2E2) | Wrong answers, validation |
| Warning | #B45309 | Timer under 5 min, flagged (text-safe amber) |

**Dark mode**

| Role | Hex |
| --- | --- |
| Background / surface | #0B1220 / #111A2E |
| Border | #1F2A44 |
| Text / muted | #E2E8F0 / #94A3B8 |
| Primary / secondary / accent | #60A5FA / #2DD4BF / #FBBF24 |
| Success / error / warning | #4ADE80 / #F87171 / #FBBF24 |

**Typography**

| Use | Font | Notes |
| --- | --- | --- |
| Headings | Plus Jakarta Sans 600–800 | Friendly, professional |
| Body / UI | Inter 400–600 | Legible on small screens |
| Bangla | Hind Siliguri | Fallback font, loads only for Bangla text |
| Timer / scores | Inter, tabular numbers | Digits don't jitter |
| Math | KaTeX (rendered on the server) | Fractions and formulas |

Scale: 14 / 16 (body) / 18 / 20 / 24 / 30 / 36 px, body line height 1.5.

**Accessibility:** all text pairs meet WCAG AA; right and wrong answers always show a ✓ / ✗ icon, not colour alone; visible focus rings, skip link, labelled forms, keyboard shortcuts in the exam (A–E answer, ← → move, F flag), reduced-motion respected. Colours live as CSS variables in `src/app/globals.css`, so the whole app re-themes from one file.

## Tech stack

Next.js with TypeScript and Tailwind was chosen for SEO on public pages, file-based routing and a clean path to a backend, while staying simple to maintain.

| Layer | Choice | Why |
| --- | --- | --- |
| Framework | Next.js 16 (App Router, Turbopack) + TypeScript | Static pre-rendering for speed and SEO; typed models shared with the API |
| Styling | Tailwind CSS v4 + CSS-variable design tokens | Mobile-first by default; dark mode is a token swap |
| Components | Own primitives (Button, Card, Badge, Dialog) in the shadcn style | Accessible, small, fully editable |
| State (mock phase) | Small localStorage store with `useSyncExternalStore` | Saves exams in progress, attempts and bookmarks; every action maps to a future REST call |
| i18n | next-intl, English live, Bangla ready | Locale routing in place; Bangla = complete `messages/bn.json` + one setting |
| Theme | next-themes | Light, dark, system |
| Math | KaTeX, rendered on the server | No math library shipped to phones |
| Icons / fonts | lucide-react; Fontsource (self-hosted) | No external font requests |
| Hosting (suggested) | Vercel | Zero-config deploys |

**Backend (later, not yet chosen):** REST + JSON. Two good fits: Supabase (database + auth, fastest launch) or Node.js (NestJS / Express) + PostgreSQL (more control). Payments go through a gateway that supports bKash and Nagad, server-side.

## Project and component structure

Pages are grouped by layout (public site, auth, app shell, full-screen exam); shared UI lives in small reusable components.

```
content/
  source/<paper-id>/     paper.json, solutions.json, topic-map.json, patches.json (your files, never edited)
  papers.config.json     per paper: program, access, duration, marking
  topics.json            topic catalog (EN/BN names)
  concepts.json          formula / rule / method ids
  study-notes.json       notes per concept
  generated/             built by `npm run content`
scripts/build-content.mjs  merges + validates content
messages/en.json, bn.json  all UI text
src/app/[locale]/
  page.tsx               landing
  (site)/                pricing, checkout, about, contact, privacy, terms
  (auth)/                login, signup, forgot-password
  (app)/                 dashboard, papers, practice, study, progress, saved, profile, results
  (exam)/test/[testId]   exam screen
src/components/
  ui/                    Button, Card, Badge, Dialog, Container
  layout/                site header/footer, logo, theme toggle, mobile menu
  app/                   sidebar, bottom tab bar, top bar, user menu
  landing/               landing sections
  exam/                  exam runner, server payload builders
  results/               result view, review card, language toggle
  dashboard/, study/, account/, site/, auth/
  shared/                MathText, Meter/Ring, BookmarkButton, BestScore
src/lib/
  api/                   client (mock/REST switch), content, tests
  store/app-store.ts     mock user, attempts, drafts, bookmarks
  scoring.ts, stats.ts, demo.ts, format.ts, nav.ts
src/types/content.ts     shared data models
```

**Layouts:** desktop uses a left sidebar; phones use a bottom tab bar (Home, Papers, Practice, Study, Progress). The exam screen hides all navigation and shows a timer, progress bar, question grid and Previous / Next.
