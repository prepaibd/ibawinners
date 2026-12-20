# IBA Winners: Frontend Architecture & UI/UX Refactor Plan (v2)

Updated Dec 19, 2026 · @Delowar  
**Status:** Implemented & verified (`npm run typecheck` and `npm run build` passing).

---

## 1. Product Context & Grounding

IBA Winners is a full-stack exam preparation platform for students in Bangladesh preparing for the **IBA (University of Dhaka) BBA and MBA admission tests**, backed by a FastAPI + PostgreSQL REST API and a curated dataset of **44 real past papers (2000–2024)**, **3,125 questions with English & বাংলা solutions**, **4 subjects / 20 modules / 91 topics / 347 subtopics**, **1,024 vocabulary & key terms**, timed exam simulations with negative marking, untimed practice sessions, progress analytics, and an AI Tutor.

### Why this UI refactor?
The v1 layout used a global left navigation sidebar for every app page. As the product grew to include 44 past papers, a 4-tier syllabus tree, and a multi-thread AI Tutor, that global sidebar created three UX problems:
1. **Double sidebars:** `/tutor` stacked a 320px chat-history list inside the main pane next to the 256px app sidebar, cramping the conversation.
2. **Lost context on deep navigation:** Opening a paper (`/papers/[paperId]`) or a topic (`/study/[topicId]`) hid the rest of the papers or syllabus, forcing constant "Back" clicks.
3. **Redundant hubs:** `/practice`, `/papers`, and `/study` repeated overlapping cards instead of giving each workspace one clear job.

### Core architectural shift (v2)
- **Top Navbar** takes over global app navigation (and renames **"Papers" → "Past Questions"**).
- **Left Contextual Sidebar (`280px–300px` desktop, slide-over drawer on mobile/tablet)** adapts to each page's actual domain (Exam Papers Index, Study Syllabus Tree, AI Chat History, Practice Sessions, Prep Snapshot, Result Navigator, etc.).
- **Consistent "Go Premium" Anchor:** The bottom slot of the left sidebar is reserved for the **Go Premium** card in the exact same position on **every authenticated app page** (hidden automatically for active Premium users).
- **Full-Screen Exam Isolation:** Timed exams (`/test/[testId]`) and untimed practice runners (`/solve/[...scope]`) remain 100% distraction-free with zero app chrome.

---

## 2. Visual Design System ("Examination Desk")

Calibrated specifically for intense IBA admission prep — calm under timed pressure, authoritative, high-contrast for math & dense passages, and unmistakably distinct from generic SaaS templates.

### 2.1 Color Tokens

**Light mode (Default — Cool Examination Paper)**

| Role | Hex | Usage |
| --- | --- | --- |
| Canvas (`--background`) | `#F6F7FA` | Page background behind cards and main workspace |
| Surface (`--surface`) | `#FFFFFF` | Top navbar, contextual sidebar, primary cards, dialogs |
| Recessed (`--surface-2`) | `#EEF1F6` | Segmented controls, sidebar hover states, telemetry strips |
| Border (`--border`) | `#DCE2EC` | Crisp 1px structural dividers (replaces heavy shadows) |
| Ink / Muted | `#0E172A` / `#4E5D78` | Primary body copy / secondary labels & metadata |
| Primary Cobalt (`--primary`) | `#1B45B4` | Active nav, primary CTAs, selected option, links (`hover #14348A`, `tint #E8EFFD`) |
| Study Teal (`--secondary`) | `#0D766E` | Study syllabus accents, untimed practice, mastery (`tint #DFF6F2`) |
| Winning Gold (`--accent`) | `#D98A0B` | Streaks, Go Premium card, achievements (`tint #FEF5E1`, AA text `#9A5B00`) |
| Success | `#15803D` | Correct answers, strong mastery (`tint #E3F9EB`) |
| Error | `#C81E1E` | Wrong answers, negative marking alerts, validation (`tint #FDE8E8`) |

**Dark mode ("Late-Night Study Desk")**

| Role | Hex | Usage |
| --- | --- | --- |
| Canvas / Surface / Recessed | `#0A101D` / `#11192B` / `#18233A` | Layered depth without pure-black harshness |
| Border | `#23314D` | Crisp low-glare structural hairlines |
| Ink / Muted | `#E6ECF5` / `#93A3BD` | Comfortable reading contrast for late-night study |
| Primary / Secondary / Gold | `#6B9BFF` / `#2DD4BF` / `#F5B73B` | Calibrated tints (`#15254A` / `#0F2F2C` / `#2D210B`) |
| Success / Error | `#4ADE80` / `#F87171` | Accessible icons + text on dark cards |

### 2.2 Typography System (4 intentional roles)

| Role | Typeface | Weight & Treatment | Where Used |
| --- | --- | --- | --- |
| Display / Headings | `Plus Jakarta Sans` | 600–800, `-0.025em` tracking, `text-wrap: balance` | Page titles, section headings, paper titles |
| Body / Reading | `Inter` | 400–600, `cv11`/`ss01` (clear `1`/`I`/`l`), `1.55` line height | Question stems, passages, UI controls, AI chat |
| **Exam Telemetry (New)** | `JetBrains Mono` (Fontsource) | 500–600, `tabular-nums`, tight sizes (`11–13px`) | Question counts (`80 Qs`), timers (`01:28:14`), scores (`64.25/75`), marking (`+1 / -0.25`), year codes (`MBA '24`) |
| Bangla & Bilingual | `Hind Siliguri` | 400, 600 (loaded seamlessly as fallback) | Bangla solutions, bilingual AI Tutor replies, future BN UI |
| Math | `KaTeX` | Baseline-aligned (`1.05em`), inherits ink color | Fractions, equations, inequalities in stems & solutions |

### 2.3 Signature UI Details & Restraint
- **Contextual Prep Rail + Telemetry Counts:** Every left sidebar uses compact, right-aligned monospace question counts (`42`) and **OMR-inspired mastery dots** (`○` unstarted, amber dot `needs_work`, cobalt dot `developing`, emerald dot `strong`) — echoing the physical IBA OMR bubble sheet with quiet discipline.
- **Hairline structure over shadow bloat:** Standard cards use `1px solid var(--border)` with subtle hover border elevation instead of heavy drop shadows, keeping dense 44-paper and 91-topic views crisp and scannable.
- **Motion with restraint:** 150ms transitions for accordion expand/collapse, active navbar indicator, and mobile drawer slide; zero decorative motion; full `prefers-reduced-motion` compliance.
- **Accessibility floor:** WCAG AA contrast across all token pairs, 44px minimum touch targets on mobile, `✓` / `✗` icons paired with color for every correctness state, visible focus rings, skip link, and keyboard shortcuts (`⌘K` quick jump, `A–E` / `← →` / `F` in exams).

### 2.4 Interface Copy Principles
- **Student-facing vocabulary:** Use *"Past Questions"* (not "Papers"), *"Study Syllabus"* (not "Taxonomy"), *"Saved"* (not "Bookmarks").
- **Active, specific verbs:** *"Start timed exam"*, *"Practise untimed"*, *"Resume attempt"*, *"Retry 14 mistakes"*, *"New chat"*.
- **Actionable empty & error states:** Every empty state includes a direct next step (e.g., *"No saved items yet — save any tricky question, topic, or word to review here"* + CTA).

---

## 3. Information Architecture & Navigation Refactor

### 3.1 What Changed (Added / Updated / Excluded)

| Area | Action | Change & UX Rationale |
| --- | --- | --- |
| Global Navigation | **Updated** | Moved from desktop left sidebar to a single-row sticky **Top Navbar** (`64px`), freeing the left column for domain sidebars. |
| Nav Label | **Updated** | Renamed **"Papers" → "Past Questions"** everywhere in UI copy, navbar, page headers, and mobile tab bar. *(Route stays `/papers` to preserve links/bookmarks, or can alias `/past-questions` → `/papers`.)* |
| Saved (`/saved`) | **Updated** | Moved from secondary left nav to a **1-click Bookmark icon button** (with subtle count badge) in the Top Navbar utility cluster + inside User Menu. |
| Profile (`/profile`) | **Updated** | Consolidated under the **User Menu** dropdown (`Profile & settings`), keeping the top navbar clean at 6 primary destinations. |
| Go Premium Card | **Kept & Standardized** | Pinned to the **exact same bottom slot of the Left Contextual Sidebar** on every `(app)` page for free users. |
| Global Quick Jump (`⌘K`) | **Added** | Lightweight command search trigger in the Top Navbar to jump straight to any of the 44 papers, 91 topics, or 1,024 vocabulary terms from anywhere. |
| Practice Hub (`/practice`) | **Streamlined (Excluded redundancy)** | Removed duplicated "Recent Full-Length Past Papers" and generic topic lists (which belong on Past Questions & Study). Refocused `/practice` on **Custom Timed Drill Builder (with live matching question count)**, **Mistake Retry**, **Quick Sprints**, and **Active Untimed Sessions**. |
| Study Vocabulary Banner | **Updated** | Replaced the oversized blue banner on `/study` with a dedicated **Vocabulary Index (`1,024`)** entry inside the Study Sidebar + a clean spotlight card on the Study overview. |
| Results Review (`/results/[testId]`) | **Enhanced** | Added a **Result Navigator Sidebar** with outcome filters (`All / Wrong / Correct / Blank / Flagged`) and a numbered question jump grid (`1..80`) for rapid post-exam review. |

### 3.2 Top Navbar Structure (Desktop `lg+` & Mobile)

```
┌────────────────────────────────────────────────────────────────────────────────────────────────┐
│ [Logo] IBA Winners │  Home  Past Questions  Practice  Study  AI Tutor  Progress │ [⌘K] [🔖] [☀] [SD▾] │
└────────────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Left:** Brand mark (`IBA Winners` → `/dashboard`). On `< lg` viewports, includes a **Sidebar Drawer toggle button** (labelled contextually: *"Papers"*, *"Syllabus"*, *"Chats"*, *"Filters"* depending on current page).
- **Center (Desktop `lg+`):** 6 primary navigation items with clean active underline / subtle pill highlight:
  1. **Home** (`/dashboard`)
  2. **Past Questions** (`/papers`)
  3. **Practice** (`/practice`)
  4. **Study** (`/study`)
  5. **AI Tutor** (`/tutor`)
  6. **Progress** (`/progress`)
- **Right Utility Cluster:**
  - **Quick Jump (`⌘K`)**: Opens modal search across papers, topics, and vocabulary.
  - **Saved (`/saved`)**: Icon button with subtle numeric pill when bookmarks > 0.
  - **Theme Toggle**: Light / Dark quick switch.
  - **User Menu**: Avatar initials + dropdown (`Plan badge`, `Progress`, `Saved`, `Profile & settings`, `Go Premium` CTA if free, `Log out`).
- **Mobile Bottom Tab Bar (`< lg`):** 5 primary slots (`Home`, `Past Qs`, `Practice`, `Study`, `AI Tutor`), with `Progress`, `Saved`, and `Profile` accessible from the top-right cluster & User Menu.

### 3.3 Unified App Shell & Consistent "Go Premium" Slot

Every `(app)` page shares one predictable **AppWorkspaceShell**:

```
┌─────────────────────────────────────────────────────────────────────────────────────────┐
│                                   STICKY TOP NAVBAR (64px)                              │
├──────────────────────────┬──────────────────────────────────────────────────────────────┤
│  LEFT CONTEXTUAL SIDEBAR │                                                              │
│  (280–300px, collapsible)│                                                              │
│                          │                                                              │
│  ┌────────────────────┐  │                   MAIN PAGE CANVAS                           │
│  │ Contextual Header  │  │       (Centered max-w-5xl for content pages,                 │
│  │ (Filter / Search / │  │        or full-bleed calc(100dvh-64px) for AI Tutor)         │
│  │  + New Chat)       │  │                                                              │
│  ├────────────────────┤  │                                                              │
│  │ Scrollable Domain  │  │                                                              │
│  │ List / Tree /      │  │                                                              │
│  │ Quick Controls     │  │                                                              │
│  │        ...         │  │                                                              │
│  │        ...         │  │                                                              │
│  ├────────────────────┤  │                                                              │
│  │ 👑 Go Premium      │  │   ← Pinned in the EXACT SAME bottom-left slot                │
│  │ Unlock all 44 IBA  │  │     on EVERY (app) page (hidden for Premium users).          │
│  │ papers & AI Tutor. │  │                                                              │
│  │ [  See plans  ]    │  │                                                              │
│  └────────────────────┘  │                                                              │
└──────────────────────────┴──────────────────────────────────────────────────────────────┘
```

- **Desktop collapse toggle:** A subtle icon button in the sidebar header lets students on 13" laptops collapse the sidebar to a thin rail when they want maximum horizontal space, and reopen it with one click.
- **Mobile & Tablet (`< lg`):** The contextual sidebar becomes a smooth left slide-over drawer triggered by a contextual pill button in the top bar (e.g., `☰ All 44 Papers`, `☰ Syllabus Tree`, `☰ Chat History`). The **Go Premium** card remains anchored at the bottom of that drawer as well.

---

## 4. Page-by-Page Experience & Contextual Sidebar Map

### Summary Matrix: Every `(app)` Page's Left Sidebar

| Route | Sidebar Title | Contextual Sidebar Contents | Main Canvas Purpose |
| --- | --- | --- | --- |
| `/dashboard` | **Prep Snapshot** | Target program + exam countdown, Dhaka streak & daily goal ring, quick actions (`Resume test`, `Mistake retry`, `Ask AI`), **Go Premium** | Greeting, 4 KPI metrics, in-progress resume strip, subject readiness, weak topics, recent attempts |
| `/papers` & `/papers/[paperId]` | **Exam Papers (44)** | `All / MBA / BBA` switch, search, scrollable list of all 44 papers with question counts, free/lock icon & best score pills, **Go Premium** | `/papers`: Exam Archive Overview hub. `/papers/[paperId]`: Selected paper workspace + sections |
| `/study`, `/study/[topicId]`, `/study/vocabulary` | **Study Syllabus** | `All / MBA / BBA` switch, search + Saved filter, 3-level collapsible `Subject → Module → Topic` tree with question counts & mastery dots, `Vocabulary Index (1,024)` link, **Go Premium** | `/study`: Subject overview & high-yield hub. `/study/[topicId]`: Topic mastery, subtopics, worked examples. `/study/vocabulary`: Key terms browser |
| `/practice` | **Practice Modes** | Mode jump links (`Custom Drill`, `Mistake Retry`, `Quick Sprints`), active untimed practice sessions with `done/total` counts, **Go Premium** | Custom Timed Drill Builder (live matching Q count), Mistake Retry card, curated 10–20 min Sprints |
| `/tutor` | **Chat History** | `+ New Chat` CTA, `All / Questions / General` filter tabs + counts, thread search, chronologically grouped threads (`Today`, `Yesterday`, `7d`, `Older`), **Go Premium** | Edge-to-edge full-height AI chat workspace with collapsible Question Context card & `EN / বাংলা` toggle |
| `/progress` | **Analytics Filters** | Program switch (`All / MBA / BBA`), subject quick-filter list with live accuracy % & question counts, mastery tier legend (`Strong / Developing / Needs work / Unstarted`), **Go Premium** | Summary KPI strip, accuracy by subject, sortable Topic Mastery cards with coverage & accuracy meters |
| `/saved` | **Saved Collections** | Category navigation (`All`, `Questions`, `Topics`, `Vocabulary`) with counts + quick info, **Go Premium** | Filtered list of bookmarked questions (with rich math preview), topics, and vocabulary terms |
| `/profile` | **Account Settings** | Section jump links (`Profile details`, `Plan & billing`, `Appearance & language`, `Account & data`), **Go Premium** | Editable profile form, subscription card, theme/language preferences, sign out / reset |
| `/results/[testId]` | **Result Navigator** | Score pill, filter pills (`All`, `Wrong`, `Correct`, `Blank`, `Flagged` with counts), numbered color-coded question jump grid (`1..N`), **Go Premium** | Score overview, section & topic breakdown charts, interactive answer review with `EN / বাংলা` & Ask AI |

---

### 4.1 Past Questions (`/papers` & `/papers/[paperId]`) — Persistent Master-Detail

Using a nested Next.js layout (`(app)/papers/layout.tsx`), the **Exam Papers Sidebar** stays mounted as students move between the main Past Questions hub and any individual paper — zero reload flicker, preserved search/program filter, and instant 1-click switching across all 44 exams.

```
┌───────────────────────────┬─────────────────────────────────────────────────────────────┐
│ PAST QUESTIONS            │  [ /papers Main Hub ]         OR   [ /papers/mba-2024-dec ] │
│ [All 44] [MBA 29] [BBA 15]│  ─────────────────────────────────────────────────────────  │
│ [🔍 Year or session...  ] │  MBA · Dec 2024   [Free]            [Start Timed Exam]      │
│                           │  75 scored · 80 total · 90 min · +1 / -0.25   [Untimed]     │
│ ▾ MBA (29)        2,018 Q │                                                             │
│ ● MBA · Dec 2024    80 Q  │  ┌─ Sections (4) ────────────────────────────────────────┐  │
│   Best 62/75 · Free       │  │ Part 1 · Language       30 Qs · ~34 min  [Timed][Prac]│  │
│   MBA · Dec 2023    80 Q  │  │   Vocabulary · 8  Reading · 6  Grammar · 16           │  │
│   MBA · Dec 2022 🔒 80 Q  │  │ Part 1 · Mathematics    30 Qs · ~34 min  [Timed][Prac]│  │
│   MBA · Dec 2021 🔒 80 Q  │  │ Part 1 · Analytical     15 Qs · ~17 min  [Timed][Prac]│  │
│   ...                     │  │ Part 2 · Writing         5 Qs · ~25 min  [Untimed]    │  │
│ ▸ BBA (15)        1,107 Q │  └───────────────────────────────────────────────────────┘  │
├───────────────────────────┤                                                             │
│ 👑 Go Premium             │                                                             │
│ [      See plans        ] │                                                             │
└───────────────────────────┴─────────────────────────────────────────────────────────────┘
```

- **Sidebar features:**
  - Compact segmented filter (`All 44` | `MBA 29` | `BBA 15`) + instant search by year/session + optional `Free` / `Attempted` filter pill.
  - Collapsible `MBA` and `BBA` groups showing total paper count and total question count (`2,018 Q`, `1,107 Q`).
  - Each paper row shows: Title/Session, monospace question count (`80 Q`), subtle lock icon (if premium & free user), green/cobalt best-score badge if attempted, or pulsing cobalt dot if an attempt is currently in progress.
- **Main Page (`/papers`) — Exam Archive Overview:**
  - Does **not** blindly duplicate the sidebar; instead gives a high-level strategic view:
    - **Archive KPI Strip:** `44 Past Papers` · `3,125 Real Questions` · `X/44 Attempted` · `Avg Timed Score`.
    - **Resume / Recommended First Paper Banner:** Surfaces any in-progress exam attempt immediately, or recommends the latest free paper for new users.
    - **Latest Papers Spotlight (2021–2024)** + structured **Program Matrix (MBA / BBA)** cards showing section-level question counts (`Math 30 · Lang 30 · Analytical 15 · Writing 5`) and direct **Open** / **Sit Timed** / **Practise** actions.
- **Paper Workspace (`/papers/[paperId]`):**
  - Selected paper stays highlighted in the left sidebar.
  - Header card with metadata strip (scored vs. total questions, time allowed, `+1 / -0.25` marking scheme in mono font), collapsible General Instructions, primary actions (**Start Timed Exam** / **Practise Untimed**), and user's past attempts on this specific paper (if any).
  - **Section Cards:** Each section lists subject, question count, estimated time, top tested topics with clickable chips (`Percentages · 4` → jumps to `/study/percentages`), and **Timed Section** / **Practise Untimed** actions.

---

### 4.2 Study (`/study`, `/study/[topicId]`, `/study/vocabulary`) — Persistent Syllabus Tree

Using a nested Next.js layout (`(app)/study/layout.tsx`), the **Study Syllabus Sidebar** stays mounted across the Study Hub, every Topic page, and the Vocabulary Index.

```
┌───────────────────────────┬─────────────────────────────────────────────────────────────┐
│ STUDY SYLLABUS            │  Study › Mathematics › Arithmetic & Commercial Math         │
│ [All] [MBA] [BBA]   [🔖]  │  ─────────────────────────────────────────────────────────  │
│ [🔍 Jump to topic...    ] │  Percentages                        [Save] [Untimed] [Drill]│
│                           │  6 subtopics · 58 primary Qs · 12 related · ● Strong (84%)  │
│ 📘 Vocabulary Index 1,024 │                                                             │
│ ───────────────────────── │  ┌─ Question & Difficulty Telemetry ─────────────────────┐  │
│ ▾ Mathematics      1,231  │  │ Easy: 18   Medium: 29   Hard: 11   [████▓▓▓░░]  14/58 │  │
│   ▸ Number System    231  │  └───────────────────────────────────────────────────────┘  │
│   ▸ Algebra          189  │                                                             │
│   ▾ Arithmetic       309  │  Subtopics (6)                                              │
│     ● Percentages     58  │  ┌─────────────────────┐ ┌─────────────────────┐            │
│     ○ Profit & Loss   64  │  │ Successive %  14 Qs │ │ % Change & Base 18Q │            │
│     ◐ Ratios          47  │  │ [Practise] [Timed]  │ │ [Practise] [Timed]  │            │
│   ▸ Word Problems    244  │  └─────────────────────┘ └─────────────────────┘            │
│   ▸ Geometry         191  │                                                             │
│ ▸ Language         1,112  │  Worked Past IBA Examples (EN / বাংলা)                      │
│ ▸ Analytical         657  │  ...                                                        │
│ ▸ Writing            125  │  ← Prev: Ratio & Proportion       Next: Profit & Loss →     │
├───────────────────────────┤                                                             │
│ 👑 Go Premium             │                                                             │
│ [      See plans        ] │                                                             │
└───────────────────────────┴─────────────────────────────────────────────────────────────┘
```

- **Sidebar features:**
  - Compact `All / MBA / BBA` switch at top — calls `getTaxonomyTree(program)` and updates every Subject, Module, and Topic question count live!
  - Quick search input (auto-expands matching modules/topics) + compact Bookmark icon filter toggle to view only Saved topics.
  - Pinned top shortcut: **`Vocabulary & Key Terms`** (`1,024`) linking to `/study/vocabulary`.
  - **3-Level Collapsible Tree:**
    - **Subject** (`Mathematics`, `Language`, `Analytical`, `Writing`) with subject icon & monospace question count.
    - **Module** (20 modules, respecting `uiCollapsed` for legacy writing formats) with module question count.
    - **Topic** (91 topics) linking to `/study/[topicSlug]`, showing **OMR mastery dot** (when signed in) and monospace question count. Auto-expands to the active topic on direct URL load.
- **Main Page (`/study`) — Study Hub:**
  - **4 Subject Overview Cards** (Mathematics, Language, Analytical, Writing) showing module/topic counts, total questions, and user's subject accuracy + coverage meter (when signed in).
  - **Recommended Next / Weak Topics Strip** (signed-in users) or **Highest-Yield IBA Topics** (guests / new users) ranked by question frequency.
  - **Vocabulary Spotlight Card** previewing top frequently tested IBA words with direct link to `/study/vocabulary`.
- **Topic Detail Page (`/study/[topicId]`):**
  - Breadcrumb (`Study › Subject › Module › Topic`) + Bookmark toggle + **Practise Untimed** & **Timed Drill (20 Qs)** actions.
  - **Question & Mastery Telemetry Bar:** Easy / Medium / Hard question counts with proportional bar + user's topic coverage (`14/58 solved`) and accuracy (`84%`) when signed in.
  - **Subtopics Grid:** Every subtopic with exact question count and direct Untimed / Timed launch.
  - **Worked Past IBA Examples:** Interactive worked examples with `EN / বাংলা` toggle and **"Ask AI Tutor"** button.
  - **Syllabus Prev / Next Footer:** Move seamlessly through the module in study order.

---

### 4.3 AI Tutor (`/tutor`) — Full-Height Dedicated Chat Workspace

Eliminates v1's nested card-inside-sidebar layout. `/tutor` uses `AppWorkspaceShell` in **full-height workspace mode (`h-[calc(100dvh-64px)]`)** where the left contextual sidebar *is* the Chat History panel.

```
┌───────────────────────────┬─────────────────────────────────────────────────────────────┐
│ [ + New chat            ] │  💬 Data Sufficiency Strategy     [EN | বাংলা]  [🗑]        │
│ [All 14] [Q 9] [Gen 5]    ├─────────────────────────────────────────────────────────────┤
│ [🔍 Search chats...     ] │                                                             │
│                           │        (Optional collapsible Question Context Card          │
│ TODAY                     │         when thread is linked to a past IBA question)       │
│ ● Data Sufficiency... 10m │                                                             │
│   General · How do I...   │             Centered readable chat stream                   │
│   Q14 · MBA Dec 2024  2h  │                 (max-w-3xl mx-auto)                         │
│                           │         with KaTeX math, steps, shortcuts, and              │
│ YESTERDAY                 │              issue reporting button                         │
│   Q42 · BBA 2019-20       │                                                             │
│   30-day Study Plan       │                                                             │
│                           ├─────────────────────────────────────────────────────────────┤
│ PREVIOUS 7 DAYS           │  [Explain step-by-step] [Why wrong?] [Shortcut] [Similar]   │
│   Q7 · MBA Dec 2023       │  ┌───────────────────────────────────────────────────┬───┐  │
│                           │  │ Ask anything about IBA prep or this question...   │ ➤ │  │
├───────────────────────────┤  └───────────────────────────────────────────────────┴───┘  │
│ 👑 Go Premium             │  Free plan · 7/10 AI messages left today                    │
│ [      See plans        ] │                                                             │
└───────────────────────────┴─────────────────────────────────────────────────────────────┘
```

- **Sidebar features:**
  - Full-width **`+ New Chat`** button at the top.
  - Compact 3-way filter (`All` | `Questions` | `General`) with live monospace counts + client-side search across thread titles/subtitles/previews.
  - **Chronological Date Grouping** (`Today`, `Yesterday`, `Previous 7 Days`, `Older`) with distinct icons for Question threads (`FileQuestion` teal) vs. General prep threads (`MessageSquare` cobalt), relative timestamps, and subtle hover delete button.
  - Pinned **Go Premium** card at the bottom.
- **Main Chat Canvas:**
  - Clean single-row thread header with title, context subtitle (plus `Open question ↗` link on question threads), `EN / বাংলা` reply language toggle, and delete action.
  - Centered `max-w-3xl` message stream so lines remain comfortably scannable on wide monitors.
  - Starter prompt cards for new general chats + contextual action chips (`Explain`, `Why wrong?`, `Shortcut`, `Similar`) for question chats.
  - Sticky bottom composer with live free-tier daily quota readout (`GET /api/v1/ai/usage`).

---

### 4.4 Home (`/dashboard`), Practice (`/practice`), Progress (`/progress`), Saved (`/saved`), Profile (`/profile`), Results (`/results/[testId]`)

- **Home (`/dashboard`):**
  - *Left Sidebar (`Prep Snapshot`):* Target program & exam date countdown widget (with quick link to edit in Profile), Dhaka-timezone daily streak indicator (`Xd streak · Best Yd`), bank coverage bar (`uniqueQuestionsSolved / 3,125`), and 3 quick-launch links (`Resume latest`, `Retry mistakes`, `New AI chat`) + pinned **Go Premium**.
  - *Main Canvas:* Greeting, 4 clean KPI cards (Questions Answered, Overall Accuracy, Active Streak, Timed Tests Completed), Resume In-Progress strip, Subject Readiness meters, Weak Topics to Fix Next (with 1-click Drill), and Recent Attempts list.
- **Practice (`/practice`):**
  - *Left Sidebar (`Practice Modes`):* Mode anchors (`Custom Timed Drill`, `Retry Mistakes`, `Quick Timed Sprints`) + list of active **Untimed Practice Sessions** with `answered/total` counts and instant resume links + pinned **Go Premium**.
  - *Main Canvas:*
    1. **Custom Timed Drill Builder** — filters for Program, Subject, Module/Topic, Difficulty, and Question Count (`10 / 15 / 20 / 30`), enhanced with a **live matching question count readout** (`GET /api/v1/questions?limit=1` → *"142 matching questions in bank"*) before launching.
    2. **Retry Recent Mistakes** — focused drill pulling up to 20 missed questions from past exams.
    3. **Quick Timed Sprints** — 3 curated 1-click preset drills (e.g., *15-min Math Speed Drill*, *10-min Vocabulary Blitz*, *20-min Analytical Puzzle Sprint*).
- **Progress (`/progress`):**
  - *Left Sidebar (`Analytics Filters`):* Program toggle (`All / MBA / BBA`), clickable Subject list with inline accuracy `%` and question counts (`Mathematics · 76% · 1,231`), and Mastery Tier filter pills (`All`, `Needs work`, `Developing`, `Strong`, `Unstarted`) + pinned **Go Premium**.
  - *Main Canvas:* Summary telemetry strip + sortable Topic Mastery grid showing `correct/attempted`, coverage (`uniqueAttempted/totalQuestions`), mastery badge, and direct `Study` / `Practise →` actions.
- **Saved (`/saved`):**
  - *Left Sidebar (`Saved Collections`):* Filterable collection list (`All`, `Questions`, `Topics`, `Vocabulary`) with live counts + pinned **Go Premium**.
  - *Main Canvas:* Clean list of bookmarked items with KaTeX math preview, personal notes, and 1-click remove or practise links.
- **Profile (`/profile`):**
  - *Left Sidebar (`Account Settings`):* Section jump links (`Profile details`, `Subscription & plan`, `Appearance & language`, `Account & data`) + pinned **Go Premium**.
  - *Main Canvas:* Single-column focused settings sections (cleaner scan path than the old 2-column mixed grid).
- **Results Review (`/results/[testId]`):**
  - *Left Sidebar (`Result Navigator`):* Compact score summary (`62.5 / 75 · 83%`), outcome filter pills (`All`, `Wrong`, `Correct`, `Blank`, `Flagged` with counts), and a **color-coded numbered Question Jump Grid (`1..80`)** that smoothly scrolls to any question card + pinned **Go Premium**.
  - *Main Canvas:* Score hero, section & topic breakdown tables, and question-by-question review cards with `EN / বাংলা` solution toggle, shortcut reveal, bookmark toggle, and "Ask AI Tutor" panel.

---

## 5. Strategic Placement of Analytics & Question Counts

Question counts and micro-analytics are displayed **only where they guide a student's next action**, rendered in quiet `JetBrains Mono` (`tabular-nums`) so they inform without cluttering:

| Surface | Question Count / Metric Shown | Why It Helps the Student |
| --- | --- | --- |
| Past Questions Sidebar | Per-program totals (`2,018 Q`, `1,107 Q`), per-paper question count (`80 Q`), best score (`62/75`) | Instantly tells full-length vs. shorter legacy papers and tracks completion |
| Past Questions Detail | Scored vs. total (`75 scored · 80 total`), section question counts, topic frequency chips (`Percentages · 4`) | Shows real IBA paper weighting before sitting an exam |
| Study Syllabus Sidebar | Dynamic `All / MBA / BBA` counts at Subject → Module → Topic tiers + OMR mastery dot | Reveals high-yield modules/topics for the student's target program |
| Topic Detail Page | `Easy / Medium / Hard` count split, primary + related counts, subtopic counts, user coverage (`14/58`) & accuracy | Helps students pick difficulty and track topic completion |
| Practice Builder | Live **matching question pool count** (`142 matching questions`) before starting | Prevents empty custom drills and calibrates drill size |
| AI Tutor Sidebar | Thread counts per filter (`All 14`, `Questions 9`, `General 5`) + daily quota in composer | Keeps chat history manageable and sets clear free-tier expectations |
| Dashboard & Progress | Bank coverage (`X / 3,125`), subject accuracy + attempted ratio, weak topic `correct/attempted`, Dhaka streak | Surfaces immediate weak spots and momentum |
| Top Navbar | **No counts on primary nav text**; only a subtle count pill on the `Saved` icon button when > 0 | Keeps global navigation calm and scannable |

---

## 6. Full Sitemap (All Route Groups)

| Route | Area | Layout Shell | Notes |
| --- | --- | --- | --- |
| `/` | Public | Site Header + Footer | Landing page (hero, exam preview, programs, live sample question, pricing, FAQ) |
| `/pricing`, `/checkout/[plan]` | Public | Site Header + Footer | Free vs. Premium (bKash / Nagad) |
| `/about`, `/contact`, `/privacy`, `/terms` | Public | Site Header + Footer | Informational & legal pages |
| `/login`, `/signup`, `/forgot-password` | Auth | Auth Shell | Google OAuth + email/password |
| `/dashboard` | App | Top Navbar + Prep Snapshot Sidebar | Student home |
| `/papers` | App | Top Navbar + Persistent Exam Papers Sidebar | Past Questions Archive Hub |
| `/papers/[paperId]` | App | Top Navbar + Persistent Exam Papers Sidebar | Selected paper overview & sections |
| `/practice` | App | Top Navbar + Practice Modes Sidebar | Custom drill builder, mistake retry, sprints |
| `/study` | App | Top Navbar + Persistent Study Syllabus Sidebar | Study hub & subject overview |
| `/study/[topicId]` | App | Top Navbar + Persistent Study Syllabus Sidebar | Topic mastery, subtopics, worked examples |
| `/study/vocabulary` & `/study/vocabulary/[term]` | App | Top Navbar + Persistent Study Syllabus Sidebar | 1,024 vocabulary words & idioms |
| `/tutor` | App | Top Navbar + Full-Height Chat History Sidebar | AI Tutor (`?thread=<id>` / `?new=1`) |
| `/progress` | App | Top Navbar + Analytics Filters Sidebar | Subject & topic mastery analytics |
| `/saved` | App | Top Navbar + Saved Collections Sidebar | Bookmarked questions, topics, vocabulary |
| `/profile` | App | Top Navbar + Account Settings Sidebar | Account details, plan, theme, language |
| `/results/[testId]` | App | Top Navbar + Result Navigator Sidebar | Post-exam score breakdown & answer review |
| `/test/[testId]` | Exam | Full-Screen Exam Shell (no nav) | Timed exam simulation with timer & OMR palette |
| `/solve/[...scope]` | Exam | Full-Screen Practice Shell (no nav) | Untimed solve-with-instant-feedback runner |

---

## 7. Technical Implementation Architecture (Zero Backend Breaking Changes)

Every feature in this plan runs on the **existing FastAPI `/api/v1` endpoints** — no required backend schema migrations:

- **Shared Shell Primitives (`src/components/app/`):**
  - `app-topbar.tsx` — Refactored into the full global navigation bar (Logo, 6 primary links, Quick Jump `⌘K` button, Saved icon button with count, ThemeToggle, UserMenu, plus mobile Contextual Sidebar trigger).
  - `app-workspace-shell.tsx` — Unified 2-column layout (`ContextSidebar` + `main`), supporting standard scroll mode, `fullHeight` mode (for `/tutor`), desktop collapse toggle (`localStorage`), and mobile slide-over drawer via `SidebarDrawerContext`.
  - `go-premium-card.tsx` — Extracted single source of truth for the "Go Premium" card, mounted automatically in the pinned bottom slot of `AppWorkspaceShell`'s sidebar whenever `user?.plan !== "premium"`.
  - `quick-jump-dialog.tsx` — Lightweight `⌘K` search dialog querying already-loaded/cached exams, taxonomy topics, and key terms.
  - `app-tabbar.tsx` — Updated mobile 5-slot bottom tab bar (`Home`, `Past Qs`, `Practice`, `Study`, `AI Tutor`).
- **Persistent Nested Layouts (App Router):**
  - `src/app/[locale]/(app)/papers/layout.tsx` — Server Component fetching `listExams()` once and wrapping children in `AppWorkspaceShell` with `PapersSidebar`.
  - `src/app/[locale]/(app)/study/layout.tsx` — Server Component fetching `getTaxonomyTree()` + key-term count once and wrapping children in `AppWorkspaceShell` with `StudySyllabusSidebar`.
- **Page-Specific Contextual Sidebars:**
  - `src/components/papers/papers-sidebar.tsx`
  - `src/components/study/study-syllabus-sidebar.tsx`
  - `src/components/tutor/tutor-history-sidebar.tsx` (extracted cleanly from `tutor-view.tsx`)
  - `src/components/dashboard/prep-snapshot-sidebar.tsx`
  - `src/components/practice/practice-modes-sidebar.tsx`
  - `src/components/account/progress-filters-sidebar.tsx`
  - `src/components/account/saved-collections-sidebar.tsx`
  - `src/components/account/profile-sections-sidebar.tsx`
  - `src/components/results/result-navigator-sidebar.tsx`
- **Design Tokens & Fonts:**
  - Update CSS variables in `src/app/globals.css` with the calibrated "Examination Desk" light & dark tokens.
  - Add `@fontsource-variable/jetbrains-mono` and expose `--font-mono` in `@theme inline` for telemetry numbers (`tabular-nums`).
- **i18n (`messages/en.json` & `messages/bn.json`):**
  - Update `app.nav.papers` → `"Past Questions"` (and mobile compact label `"Past Qs"`), plus new keys for contextual sidebar headers, Quick Jump, and Past Questions hub copy.

---

## 8. Phased Rollout Plan (Post-Approval)

1. **Phase 1 — Design Tokens & Unified App Shell:** Update `globals.css` tokens + `JetBrains Mono` font; build `AppTopBar` (with primary nav & "Past Questions" rename), `AppWorkspaceShell`, `GoPremiumCard`, `SidebarDrawerContext`, and updated `AppTabBar`; retire old global `AppSidebar`.
2. **Phase 2 — Core Domain Workspaces:** Implement persistent `papers/layout.tsx` + `PapersSidebar` + refreshed `/papers` hub; persistent `study/layout.tsx` + `StudySyllabusSidebar` + refreshed `/study` & `/study/[topicId]`; full-height `/tutor` with `TutorHistorySidebar`.
3. **Phase 3 — Supporting Workspaces & Polish:** Add contextual sidebars to `/dashboard`, `/practice` (with live matching question count + Quick Sprints), `/progress`, `/saved`, `/profile`, and `/results/[testId]` (Question Jump Grid); add `⌘K` Quick Jump dialog.
4. **Phase 4 — Verification & QA:** Typecheck (`npm run typecheck`), production build (`npm run build`), responsive checks (mobile drawer + bottom tab bar, tablet, desktop collapsed/expanded), dark mode contrast check, and keyboard accessibility pass.
