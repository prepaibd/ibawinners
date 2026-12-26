f# IBA Winners: Math Study Module, Plan

*Plan only, no application code. Drafted 2026-12-20. Scope: mathematics for the IBA (University of Dhaka) BBA and MBA admission tests. The schema is subject-agnostic, so English and Analytical can be added later.*

Legend: ⚠ = an assumption about the exam that must be confirmed (each one is listed again in *Open questions for the owner*). BBA/MBA relevance marks: ● core · ◐ secondary · ○ rare/optional · – not in this track. Relevance marks are **author priors only**. Exam DNA (§3) replaces them with values computed from tagged data.

## Executive summary

1. **One syllabus graph**: Subject → Module → Topic → Subtopic → Concept, plus a Question Pattern layer. It is shared by BBA and MBA, with a weight for each track on every node. Concepts form a prerequisite DAG. Node IDs never change; slugs are versioned. The draft taxonomy has 11 modules, 39 topics, 152 subtopics and 85 patterns.
2. **Honest question bank**: each question has full provenance (official / reconstructed / original / generated variant, plus a confidence level), solutions in several methods, wrong options coded by the mistake that produces them, and links between duplicate questions across years.
3. **Exam DNA** is computed only from tagged data and weighted by how complete each paper is. Missing questions are never read as "not asked". Trend labels come with small-sample caveats.
4. **Priority = expected marks gained per study hour**: exam weight × the gain the learner can still make (with negative marking ⚠ taken into account) ÷ hours needed, with missing prerequisites folded into the hours. This one number orders each learner's plan.
5. **Strict 13-block lesson template**, including a new *Key terms / পরিভাষা* block. A full sample lesson, *Successive percentage change*, is included with every number checked.
6. **Support for Bangla-medium students is a core feature.** Stems stay in English, as in the exam. Explanations can be read in English or in natural Bangla-English mix (`bn_mix`). Math terms can be tapped to see their Bangla meaning. There is an English↔Bangla math glossary, a phrase bank for English word problems, and a "misread the wording" error type.
7. **Learner model**: hierarchical Elo, compatible with Rasch, per concept and per pattern, plus a separate speed score. Misses are auto-tagged in the error log and the learner confirms the tag. Spaced review uses Leitner boxes in the MVP and FSRS later.
8. **Content pipeline**: a CMS with live KaTeX preview, SymPy checks of every answer and option, two-person review, templates that generate variants, and a queue for reports from students.
9. **Plugs into the existing FastAPI + Postgres 16 + Next.js 16 stack** through a new `study` Postgres schema and one worker container. No Redis or search engine is added. Answers never reach the client before the learner submits.
10. **Built for phones on slow data**: math is rendered to HTML on the server, so the phone never runs KaTeX layout. Lessons the learner has opened can be read offline, and events are queued until the phone is back online.
11. **MVP (~10 weeks ⚠)**: all 1,231 held past math questions re-tagged; 32 lessons covering the heaviest subtopics plus Data Sufficiency method and "Math English"; explorer, practice, error log, Exam DNA and a simple plan.

---

## 0. What this plugs into (reused plumbing)

Per the ground rules, the existing study, practice and question-bank code is **not** used as a design input. The new module sits beside it in its own Postgres schema (`study`), and the old tables are retired once the new module is live (§7.9). This is what is reused:

| Piece | Where | How the module uses it |
|---|---|---|
| FastAPI app, `/api/v1` router, error envelope (`AppError`) | `backend/app/main.py`, `api/v1/router.py`, `core/errors.py` | New routers `study_*` mounted under `/api/v1/study/...` and `/api/v1/admin/study/...` |
| Auth: cookie JWT + session rows; `CurrentUser`, `get_optional_user` | `backend/app/api/deps.py` | Every signed-in endpoint uses them; public endpoints use `get_optional_user` |
| `users` table: `program` (bba/mba), `target_date`, `plan` (free/premium), `locale` | `backend/app/models/user.py` | `program` → default track; `target_date` → exam date; `plan` → entitlements; `locale` → UI language. A new `study.learner_profile` holds the study-only fields |
| Postgres 16, async SQLAlchemy 2, Alembic (latest revision `0007`) | `backend/app/db`, `backend/alembic` | New migrations `0008_study_schema…` create schema `study` |
| Deterministic import IDs (`export_uuid`, UUIDv5) | `backend/app/core/ids.py` | Idempotent bulk import of past papers and seed taxonomy |
| Rate limiting (slowapi), CSRF | `core/ratelimit.py`, `core/csrf.py` | Applied to answer-check, report and AI endpoints |
| Gemini client | `backend/app/services/gemini.py` | AI-assisted *drafting* in the CMS (§6) and the optional "Ask tutor" in review |
| `export/` dataset (44 papers, 3,125 questions, **1,231 math**; `bn_mix` + `en` solutions; media) | `export/` | Seed source for past questions. Mapped onto the new taxonomy through a mapping file and a re-tag queue (§7.9) |
| Media serving (`/media/` via nginx), gzip, hashed `_next/static` caching | `deploy/nginx/ibawinners.conf` | Figures (SVG preferred) and lesson assets |
| Next.js 16 (App Router), next-intl (`en` live, `bn.json` scaffolded), Tailwind 4, KaTeX 0.19, Hind Siliguri font, entitlements helper | `frontend/` | All screens. KaTeX is rendered on the server in React Server Components. The Bangla font is already bundled |
| Docker Compose deploy on Contabo behind the shared Cloudflare tunnel | `docker-compose.prod.yml` | Adds one `worker` service (same backend image) for jobs |

**What the held data shows** (from `export/`; observations, not exam facts): BBA papers held for 2005–2017 and 2019 (14 papers, 25–30 math questions each). MBA papers held for 2000–2025 (30 sittings). Of these, MBA 2019–2025 have only 9–25 math questions each, so they are probably partial ⚠. By format: 1,167 problem solving, 60 data sufficiency (all MBA), 4 data interpretation. 73 math items are free-response, which may be written questions ⚠. Calculators are banned in the papers we have ("DO NOT USE CALCULATOR") ⚠ for current years.

---

## 1. Syllabus graph (the backbone)

### 1.1 Node model

A single generic tree serves every subject. Adding English or Analytical later means adding rows, not changing the schema.

| Level | `kind` | Example (`slug`) | Notes |
|---|---|---|---|
| Subject | `subject` | `math` | `english`, `analytical` later |
| Module | `module` | `percent-commerce` | 11 math modules |
| Topic | `topic` | `percentages` | 39 |
| Subtopic | `subtopic` | `successive-percentage-change` | Unit of a lesson, of Exam DNA cells and of priority scores |
| Concept | `concept` | `percent-to-multiplier` | One atomic skill. Unit of mastery tracking and of prerequisite edges |

Patterns are a **separate entity**, not a node kind. A pattern is a recurring exam shape (for example `two-pipes-and-a-leak`). It links many-to-many to the concepts it uses, has one `home_subtopic`, and has a `format` (`mcq`, `ds`, …). Questions are tagged with patterns independently of their concepts.

Every node has:
- `id` (UUID, immutable) and `slug`. The slug is unique among live nodes; old slugs stay valid as aliases (§1.5).
- `parent_id` and `kind`. A closure table `node_closure(ancestor_id, descendant_id, depth)` makes roll-ups a single join.
- `title_en`, `title_bn`, `summary_en`, `summary_bn_mix`.
- `node_track(node_id, track, relevance, prior_weight)`: per-track relevance (`core|secondary|rare|excluded`) and an author prior weight. **One tree, no duplicates.** A node marked `excluded` for a track is hidden from that track's learners.
- `study_only` (bool): the node has teaching material but nothing is expected in the exam (for example exam-craft lessons).
- `est_learn_minutes`: the author's estimate, later calibrated per learner by a pace factor (§3.6).

### 1.2 Prerequisite DAG

- Edges run **between concepts only**: `concept_prereq(concept_id, requires_id, strength ∈ {required, helpful})`. Prerequisites of a subtopic are *derived*: the union of its concepts' prerequisites that sit outside the subtopic. This keeps a single source of truth.
- The graph must stay acyclic. On every insert, a recursive CTE checks whether `requires_id` can already reach `concept_id`, and the CMS rejects any edge that would close a cycle.
- How it is used: when a learner fails an item, or fails a prerequisite check, the system walks `required` edges backwards to the weakest prerequisite concept whose mastery is below the gate (§5.2) and offers that concept's micro-lesson ("send back to the missing basic").
- Edges may cross modules. For example, `area-of-rectangle` → `area-percent-change` links geometry to percentages.

### 1.3 Track relevance and weight

`node_track.relevance` controls visibility and the default plan. `prior_weight` (0–1) is the author's belief about exam weight. It is used only as the smoothing prior in Exam DNA (§3.5), so once enough tagged data exists the data dominates. BBA-only and MBA-only items are simply nodes with `excluded` for the other track. For example, every Data Sufficiency node is `excluded` for BBA ⚠ until data shows otherwise.

### 1.4 Patterns

`pattern(id, slug, title_en, title_bn, home_subtopic_id, format, recognition_cue_en, recognition_cue_bn_mix, default_method, status)`, plus `pattern_concept(pattern_id, concept_id, role ∈ {core, supporting})` and `pattern_track(pattern_id, track, relevance)`. The *recognition cue* is the words or shape in a stem that should trigger the pattern. It is taught explicitly, flashcarded and practised in "name the pattern" drills (§5.6).

### 1.5 Stable slugs and a versioned taxonomy

| Change | What happens | Effect on tagged questions and history |
|---|---|---|
| **Rename** (title or slug) | `id` stays. The new slug goes live; the old slug goes into `node_slug_alias(slug, node_id, retired_in_release)` | None. URLs keep resolving through the alias |
| **Move** (new parent) | `parent_id` changes; the closure table is rebuilt | Roll-ups follow the move from the next refresh. Historical reports are stamped with the `taxonomy_release` they used |
| **Split** (A → A1, A2) | New nodes A1 and A2. A becomes `deprecated`. `node_lineage(from=A, to=A1, weight=w1)` and `(A, A2, w2)`. Questions tagged A go into the **re-tag queue** | Until re-tagged, analytics count those questions under A1/A2 fractionally, using the lineage weights (estimated from already re-tagged questions, else 0.5/0.5), and show a "being re-tagged" marker |
| **Merge** (A, B → C) | Lineage A→C (1.0) and B→C (1.0). Questions are re-pointed automatically, because a merge is lossless | None |
| **Deprecate** | Status `deprecated`, hidden from learners. A lineage row is required if any question still uses it | None |

Every published set of changes is one `taxonomy_release(id, version semver, published_at, notes)`. The changes themselves are written to `taxonomy_change(release_id, op, payload jsonb, author_id)`. Mastery rows keyed on a deprecated concept migrate through the same lineage, with ability copied and uncertainty widened.

### 1.6 Challenges to the seed taxonomy

| Seed item | Decision | Why (the evidence is from tags in the current export, *provisional* until re-tagged) |
|---|---|---|
| "Translating word problems" under Algebra | **Promoted to its own topic, `word-equations`.** The language side (phrases, vocabulary) moves to a new cross-cutting **Math Language & Exam Craft** module | Translation-heavy items are among the most frequent (excess/shortage 51, unitary method 42 held questions). For Bangla-medium learners the bottleneck is often the English, not the algebra |
| Ages | Becomes a subtopic of `word-equations`, not a topic | Same skill (set up a linear equation); its distinctive part is the pattern |
| Inequalities & absolute value | **Split** into linear, compound, *range/max-min of expressions*, *powers/fractions/sign comparisons*, quadratic/rational, absolute value | Range/max-min (37) and power-sign comparisons (27) are big, distinct shapes |
| Percentages | **Split** into basics, change, *successive change*, *base switching*, applications (points, tax, votes) | Each has its own trap; successive change and base switching are classic exam shapes |
| Logarithms ⚠ | Kept as `rare`/optional for both tracks | 0 held questions. HSC students know logs, but there is no evidence they are tested |
| Clocks & calendars ⚠ | `rare`; calendars marked `study_only`-candidate | 2 clock-angle questions held, 0 calendar |
| Trigonometry ⚠ | Added as `rare` for BBA, `excluded` for MBA | Not in the seed; 0 held. HSC syllabus overlap needs owner confirmation |
| Quantitative comparison ⚠ | The format is supported in the schema; no lessons yet | 0 held questions |
| Data Interpretation | Its own module (MBA core, BBA secondary ⚠) | Only 4 held DI questions, probably under-tagged; DI needs chart-reading skills of its own |
| Data Sufficiency | Its own module of *method* subtopics. A DS version of each topic is a **pattern** with `format=ds`, not a duplicate subtopic | Avoids two parallel trees; 60 held DS questions, all MBA |
| Statistics SD | Concept-level only (the effect of shifting or scaling data) | No held computation questions |
| Digits / place value | Moved into Number Properties | It is a number-representation skill |
| Calculation speed | **Added** as a topic (order of operations, mental math, estimation) | No calculator ⚠ and 60–90 s targets make this a prerequisite of almost everything |
| Exam craft | **Added** as a module: back-solving, plugging numbers, estimation, skip/guess decisions, time budgeting | These are taught and tracked like any other skill |

### 1.7 The complete math taxonomy (draft v1)

Concept names are written in plain words. Each concept slug is the kebab-case of its name and is unique within the subject. Patterns are listed in §1.8.

#### M01 Number Foundations & Calculation (`foundations`)

| Topic | Subtopic `slug` | Concepts (atomic skills) | BBA | MBA |
|---|---|---|---|---|
| Calculation speed `calculation` | `order-of-operations` | BODMAS order; nested brackets; operations with negatives | ● | ● |
| | `mental-math` | ×5/×25/×125 via division; squares near 50/100; $(a+b)(a-b)$ products; digit-sum check | ● | ● |
| | `approximation-estimation` | rounding to separate options; bounding a product; 1%-step percent estimates | ● | ● |
| | `numeric-simplification` | compound fractions; telescoping products/sums; common-factor cancelling | ● | ◐ |
| Fractions & decimals `fractions-decimals` | `fraction-operations` | LCD addition; multiply/divide; mixed ↔ improper | ● | ● |
| | `comparing-fractions` | cross-multiplication; benchmark ½; effect of adding $k$ to numerator and denominator | ● | ● |
| | `decimals-recurring` | terminating iff denominator is $2^a5^b$; recurring → fraction | ◐ | ◐ |
| | `fraction-word-problems` | fraction of a remainder; successive fractions of a whole | ● | ● |
| Exponents & roots `exponents-roots` | `laws-of-exponents` | product/quotient/power rules; zero & negative exponents; fractional exponents | ● | ● |
| | `squares-cubes-roots` | squares to 30, cubes to 15; perfect-square tests; root estimation | ● | ● |
| | `surds` | simplifying radicals; rationalising; conjugates | ◐ | ◐ |
| | `exponential-equations` | equating bases; substitution $y=a^x$ | ◐ | ● |
| | `comparing-powers` | common base / common exponent; powers of numbers in (0,1) | ◐ | ● |
| Logarithms ⚠ `logarithms` | `log-basics` | definition; product/quotient/power laws; change of base | ○ | ○ |

#### M02 Number Properties (`number-properties`)

| Topic | Subtopic `slug` | Concepts | BBA | MBA |
|---|---|---|---|---|
| Integers `integers` | `number-types` | natural/whole/integer/rational/irrational/real classification | ◐ | ● |
| | `signs-number-line` | sign of products and quotients; distance on a number line | ● | ● |
| | `odd-even` | parity of sums and products; parity of powers | ● | ● |
| | `consecutive-integers` | $n, n+1, …$ representation; sum = count × middle; product of $k$ consecutive integers is divisible by $k!$ | ● | ● |
| | `zero-one-special` | 0 is even; 1 is neither prime nor composite; division by 0 is undefined | ◐ | ◐ |
| Factors & multiples `factors-multiples` | `prime-factorization` | factor trees; primes below 100 | ● | ● |
| | `counting-factors` | number of factors $(a+1)(b+1)…$; sum of factors; perfect squares have an odd number of factors | ◐ | ◐ |
| | `hcf-lcm` | HCF/LCM from prime powers; HCF × LCM = product of two numbers; HCF/LCM of fractions | ● | ● |
| | `hcf-lcm-applications` | "together again" timing; largest tile/container; least number leaving remainder $r$ | ● | ● |
| Divisibility & remainders `divisibility-remainders` | `divisibility-rules` | tests for 2, 3, 4, 5, 6, 8, 9, 11; combining coprime tests | ● | ● |
| | `division-algorithm` | $n = dq + r,\ 0 \le r < d$; remainder by a factor of the divisor | ● | ● |
| | `remainder-arithmetic` | remainders of sums/products; powers via cycles; negative-remainder trick | ◐ | ● |
| | `unit-digit-cyclicity` | last-digit cycles (2, 3, 7, 8 → length 4; 4, 9 → length 2); unit digit of a product | ● | ◐ |
| | `factorial-trailing-zeros` | count of 5s in $n!$; highest power of $p$ dividing $n!$ | ○ | ◐ |
| Digits `digits` | `place-value-digits` | $10a+b$ form; reversed difference $=9(a-b)$; digit sums | ● | ● |

#### M03 Percentages & Commercial Arithmetic (`percent-commerce`)

| Topic | Subtopic `slug` | Concepts | BBA | MBA |
|---|---|---|---|---|
| Percentages `percentages` | `percent-basics` | percent ↔ fraction ↔ decimal; percent of a quantity; $x\%$ of $y$ = $y\%$ of $x$ | ● | ● |
| | `percent-change` | change ÷ original; percent to multiplier; required change to reach a target | ● | ● |
| | `successive-percentage-change` | chaining multipliers; net of two changes $a+b+\frac{ab}{100}$; reversing a change; constant product (price × quantity) | ● | ● |
| | `percent-comparison-base` | "A is x% more than B" vs "B is ?% less than A"; choosing the base | ● | ● |
| | `percent-applications` | percentage points vs percent; VAT/tax/commission; votes and pass rates | ● | ● |
| Profit, loss & discount `profit-loss` | `cost-selling-price` | profit % on CP; SP from CP; CP from SP | ● | ● |
| | `markup-discount` | markup on CP; discount on MP; successive discounts; "buy x get y free" | ● | ● |
| | `dishonest-dealer` | false weights; gain from both buying and selling | ◐ | ● |
| | `multi-item-transactions` | two items at the same SP with ±x% → net loss of $x^2/100\%$; aggregate profit | ◐ | ● |
| Interest & growth `interest-growth` | `simple-interest` | $I=Prt$; amount; solving for $r$ or $t$ | ● | ◐ |
| | `compound-interest` | $A=P(1+r)^n$; half-yearly compounding | ● | ◐ |
| | `si-ci-difference` | 2-year difference $P r^2$; 3-year case | ◐ | ○ |
| | `growth-depreciation` | population growth; depreciation; different rates each year | ● | ◐ |
| | `installments` ⚠ | equal installments repaying a loan | ○ | ○ |

#### M04 Ratio, Average & Mixture (`ratio-average-mixture`)

| Topic | Subtopic `slug` | Concepts | BBA | MBA |
|---|---|---|---|---|
| Ratio & proportion `ratio-proportion` | `ratio-basics` | simplifying; combining a:b and b:c; ratio after adding/removing | ● | ● |
| | `direct-inverse-proportion` | $y=kx$, $xy=k$; unitary method as a proportion | ● | ● |
| | `proportional-division` | dividing a total in a ratio; ratio after a transfer | ● | ● |
| | `partnership` | capital × time; profit share | ◐ | ◐ |
| Averages `averages` | `mean-basics` | sum = mean × count; mean of an evenly spaced set | ● | ● |
| | `weighted-average` | weighted mean; combining group averages; the weighted mean lies between the group means | ● | ● |
| | `average-change` | adding/removing/replacing a member | ● | ● |
| Mixtures `mixtures` | `concentration` | pure amount = concentration × volume; dilution | ◐ | ● |
| | `add-remove-component` | adding water or evaporating with the solute held constant | ◐ | ● |
| | `alligation` | alligation cross; mixing two prices or strengths | ◐ | ● |
| | `repeated-replacement` | remaining $= V(1-x/V)^n$ | ○ | ◐ |

#### M05 Rates: Work & Motion (`rates`)

| Topic | Subtopic `slug` | Concepts | BBA | MBA |
|---|---|---|---|---|
| Time & work `time-work` | `work-rates` | rate $=1/t$; combined rate; LCM-units method | ● | ● |
| | `efficiency-alternate-work` | efficiency ratios; alternate days; leaving midway | ◐ | ● |
| | `man-days-wages` | $\frac{M_1D_1H_1}{W_1}=\frac{M_2D_2H_2}{W_2}$; wages proportional to work | ● | ● |
| | `pipes-and-cisterns` | inlets +, outlets −; net rate; tank already partly full | ◐ | ◐ |
| Speed, distance, time `speed-distance-time` | `sdt-basics` | $d=st$; km/h ↔ m/s ($\times\frac{5}{18}$); proportional reasoning | ● | ● |
| | `average-speed` | total distance ÷ total time; harmonic mean for equal distances | ● | ● |
| | `relative-speed` | same/opposite direction; meeting and overtaking | ◐ | ● |
| | `trains` | train length + platform; two trains crossing | ◐ | ◐ |
| | `boats-streams` | $b+s$, $b-s$; still-water speed is the average | ◐ | ◐ |
| | `races-circular` ⚠ | head starts; meeting on a circular track | ○ | ○ |
| Clocks & calendars ⚠ `clocks-calendars` | `clock-angles` | angle $=|30H-5.5M|$; hands overlap every $65\frac{5}{11}$ min | ○ | ○ |
| | `calendars` | odd days; leap-year rule | ○ | ○ |

#### M06 Algebra (`algebra`)

| Topic | Subtopic `slug` | Concepts | BBA | MBA |
|---|---|---|---|---|
| Expressions `expressions` | `simplify-substitute` | like terms; substitution; evaluating at given values | ● | ● |
| | `algebraic-identities` | $(a\pm b)^2$, $a^2-b^2$, $(a\pm b)^3$, $a^3\pm b^3$; $x+\frac1x \Rightarrow x^2+\frac1{x^2}$ | ● | ● |
| | `factoring` | common factor; grouping; difference of squares | ● | ● |
| | `polynomial-remainder` ⚠ | remainder and factor theorems | ○ | ○ |
| Linear equations `linear-equations` | `one-variable` | solving; equations with fractions | ● | ● |
| | `two-variable-systems` | elimination; substitution; solving directly for an expression ($x+y$) | ● | ● |
| | `system-special-cases` | no / infinitely many solutions | ○ | ◐ |
| Word problems → equations `word-equations` | `translate-to-equation` | choosing the unknown; excess/shortage set-up; checking units | ● | ● |
| | `unitary-method` | per-unit rate; scaling cost/quantity | ● | ● |
| | `age-problems` | now/then ages; ratio of ages | ● | ● |
| | `coins-tickets-items` | value × count equations; two kinds of items | ◐ | ● |
| | `rank-position` | position from both ends; rows and queues | ◐ | ◐ |
| Quadratics `quadratics` | `quadratic-solving` | factoring; quadratic formula; completing the square | ● | ◐ |
| | `roots-relations` | sum and product of roots; discriminant and nature of roots | ◐ | ○ |
| | `quadratic-word-problems` | area and consecutive-number set-ups | ◐ | ◐ |
| Inequalities & absolute value `inequalities` | `linear-inequalities` | solving; flipping the sign when multiplying by a negative | ● | ● |
| | `compound-inequalities` | double inequalities; adding/subtracting ranges | ● | ● |
| | `range-max-min` | extreme values of $x-y$, $xy$, $x/y$ over ranges; endpoint testing | ● | ● |
| | `powers-fractions-signs` | $x$ vs $x^2$ vs $\sqrt x$ vs $1/x$ on (0,1), >1 and negatives | ● | ● |
| | `quadratic-rational-inequalities` | critical points; sign charts | ◐ | ◐ |
| | `absolute-value` | $|x|$ as distance; $|x-a|<b$; equations with $|\cdot|$ | ◐ | ◐ |
| Functions `functions` | `function-evaluation` | $f(x)$; $f(g(x))$; inverse by swapping | ◐ | ◐ |
| | `defined-operations` | custom symbols ($a \star b$); applying the definition literally | ● | ● |
| | `graphs-transformations` ⚠ | shifts; reading graphs | ○ | ○ |
| Sequences & series `sequences` | `arithmetic-progression` | $n$th term; sum; mean of an AP = mean of its ends | ● | ● |
| | `geometric-progression` | $n$th term; finite sum; infinite sum for $|r|<1$ | ◐ | ◐ |
| | `patterns-recursive` | next term; recursion; sums by pattern | ◐ | ◐ |

#### M07 Geometry & Mensuration (`geometry`)

| Topic | Subtopic `slug` | Concepts | BBA | MBA |
|---|---|---|---|---|
| Lines & angles `lines-angles` | `angle-relationships` | complementary, supplementary, vertical; angles round a point | ● | ● |
| | `parallel-transversal` | corresponding, alternate, co-interior angles | ● | ● |
| Triangles `triangles` | `triangle-angles-sides` | angle sum; exterior angle; triangle inequality; the larger side faces the larger angle | ● | ● |
| | `isosceles-equilateral` | base angles; equilateral area $\frac{\sqrt3}{4}a^2$ | ● | ● |
| | `pythagoras` | $a^2+b^2=c^2$; triples (3,4,5), (5,12,13), (8,15,17), (7,24,25) and their multiples | ● | ● |
| | `special-right-triangles` | 30-60-90 ($1:\sqrt3:2$); 45-45-90 ($1:1:\sqrt2$) | ● | ● |
| | `similarity-congruence` | AA similarity; area ratio = (side ratio)²; congruence tests | ● | ● |
| | `triangle-area` | $\frac12bh$ with any side as base; Heron ○ | ● | ● |
| Quadrilaterals & polygons `polygons` | `rectangles-squares` | area/perimeter; diagonal $a\sqrt2$; maximum area for a fixed perimeter | ● | ● |
| | `other-quadrilaterals` | parallelogram; rhombus $\frac12d_1d_2$; trapezium $\frac12(a+b)h$ | ◐ | ● |
| | `polygon-angles` | interior sum $(n-2)180°$; exterior sum $360°$; diagonals $\frac{n(n-3)}2$ | ◐ | ◐ |
| | `composite-shaded-areas` | area by subtraction; overlapping regions | ● | ● |
| Circles `circles` | `circle-basics` | $C=2\pi r$, $A=\pi r^2$; using $\pi\approx\frac{22}{7}$ | ● | ● |
| | `arcs-sectors` | arc $=\frac{\theta}{360}2\pi r$; sector area | ◐ | ◐ |
| | `circle-theorems` | angle in a semicircle; central = 2 × inscribed; tangent ⟂ radius | ◐ | ◐ |
| | `inscribed-figures` | square in a circle, circle in a square, triangle in a circle | ◐ | ● |
| | `wheels-revolutions` | distance = revolutions × circumference | ◐ | ○ |
| Solids `solids` | `cuboid-cube` | volume; surface area; space diagonal | ● | ◐ |
| | `cylinder-cone-sphere` | $\pi r^2h$; $\frac13\pi r^2h$; $\frac43\pi r^3$; surface areas | ◐ | ◐ |
| | `recasting-melting` | volume is conserved; number of small solids | ◐ | ◐ |
| | `painted-cut-cubes` | counting faces painted after cutting | ○ | ◐ |
| Coordinate geometry `coordinate-geometry` | `distance-midpoint` | distance formula; midpoint | ◐ | ◐ |
| | `lines-slope` | slope; $y=mx+c$; intercepts; parallel/perpendicular slopes | ◐ | ◐ |
| | `coordinate-area` | areas on a grid; shoelace ○ | ◐ | ◐ |
| Trigonometry ⚠ `trigonometry` | `trig-ratios` | ratios of standard angles; heights and distances | ○ | – |

#### M08 Sets, Counting, Probability & Statistics (`counting-probability`)

| Topic | Subtopic `slug` | Concepts | BBA | MBA |
|---|---|---|---|---|
| Sets `sets` | `set-basics` | notation; number of subsets $2^n$ | ○ | ◐ |
| | `two-set-venn` | $n(A\cup B)=n(A)+n(B)-n(A\cap B)$; "neither"; 2×2 matrix method | ● | ● |
| | `three-set-venn` | inclusion–exclusion; "exactly two" vs "at least two" | ◐ | ● |
| | `overlap-bounds` | maximum and minimum overlap | ○ | ◐ |
| Counting `counting` | `counting-principle` | multiplication/addition principles; restricted positions first | ◐ | ◐ |
| | `permutations` | $n!$, $^nP_r$; identical items; circular ○ | ◐ | ◐ |
| | `combinations` | $^nC_r$; committees with conditions | ◐ | ◐ |
| | `geometric-counting` | handshakes $^nC_2$; lines/triangles from points | ○ | ◐ |
| Probability `probability` | `basic-probability` | favourable/total; dice, coins, cards, marbles | ● | ● |
| | `complement-at-least` | $P(\text{at least one})=1-P(\text{none})$ | ◐ | ● |
| | `compound-events` | independent AND; mutually exclusive OR | ◐ | ● |
| | `without-replacement` | dependent draws; simple conditional probability | ◐ | ◐ |
| Statistics `statistics` | `mean-median-mode` | median for odd/even $n$; mode; effect of changing one value | ◐ | ◐ |
| | `spread` | range; SD unchanged by adding a constant and scaled by multiplying | ○ | ◐ |

#### M09 Data Interpretation (`data-interpretation`)

| Topic | Subtopic `slug` | Concepts | BBA ⚠ | MBA |
|---|---|---|---|---|
| Data interpretation `di` | `di-tables` | reading cells; % change across rows; ratios | ◐ | ● |
| | `di-bar-line` | reading values; growth; comparing series | ◐ | ● |
| | `di-pie` | share ↔ angle (×3.6°); share of a sub-total | ◐ | ● |
| | `di-multi-chart` | combining two charts; units; missing data | ○ | ● |
| | `di-approximation` | approximate % and ratios to choose an option | ◐ | ● |

#### M10 Data Sufficiency (`data-sufficiency`), MBA only ⚠

| Topic | Subtopic `slug` | Concepts | BBA | MBA |
|---|---|---|---|---|
| DS method `ds-method` | `ds-answer-logic` | the five fixed choices; AD/BCE elimination grid; never solve to the end | – | ● |
| | `ds-value-questions` | sufficient = exactly one value | – | ● |
| | `ds-yes-no-questions` | sufficient = always yes or always no; "definitely no" is sufficient | – | ● |
| | `ds-testing-cases` | test negatives, zero, fractions, large numbers; find one yes and one no | – | ● |
| | `ds-equations-unknowns` | independent linear equations vs unknowns; non-linear and same-equation traps; solving for an expression | – | ● |
| | `ds-hidden-constraints` | integer/positive conditions; geometry constraints; "not drawn to scale" | – | ● |
| | `ds-combining-statements` | judge (2) without (1)'s information; combine only after both fail alone | – | ● |

The DS version of each topic is a pattern with `format = ds` (examples in §1.8). DS items are tagged with the **topic subtopic** (for Exam DNA) **and** a DS method subtopic as a secondary tag.

#### M11 Math Language & Exam Craft (`exam-craft`), `study_only`, both tracks

| Topic | Subtopic `slug` | Concepts | BBA | MBA |
|---|---|---|---|---|
| Math English, গণিতের ইংরেজি `math-english` | `math-vocabulary` | English ↔ Bangla terms for each topic (the glossary, §4.4) | ● | ● |
| | `phrase-to-math` | more/less than, of, per, exceeds, at least/at most, respectively, inclusive | ● | ● |
| | `question-wording-traps` | NOT/EXCEPT; "must" vs "could" be true; "approximately"; units in the options | ● | ● |
| Test strategy `test-strategy` | `backsolving-options` | start from the middle option when options are ordered; reject early | ● | ● |
| | `plugging-numbers` | smart numbers (100, LCM); variables in the options | ● | ● |
| | `estimation-elimination` | bounds; last-digit and parity checks | ● | ● |
| | `skip-guess-decisions` ⚠ | expected value under negative marking; eliminate, then guess | ● | ● |
| | `time-budgeting` | 60–90 s rule; two-pass strategy | ● | ● |

**Totals:** 11 modules, 39 topics, 152 subtopics, about 480 concepts (2–5 per subtopic).

### 1.8 Question patterns (draft v1)

Each pattern also has a `bn_mix` cue (shown for one example in §4.5).

| # | Pattern `slug` | Recognition cue in the stem | Core concepts | Track |
|---|---|---|---|---|
| 1 | `successive-pct-net` | "increased by a% … then by b%" / "further" | chaining multipliers; $a+b+\frac{ab}{100}$ | B M |
| 2 | `pct-up-down-same` | same x% up and down, in either order | net $-x^2/100\%$ | B M |
| 3 | `pct-undo-change` | "by what % must it now be reduced/raised to return to…" | reversing a change | B M |
| 4 | `constant-expenditure` | "price rises… reduce consumption so expenditure is unchanged" | constant product | B M |
| 5 | `pct-more-vs-less` | "A is x% more than B; B is what % less than A" | base switching | B M |
| 6 | `reverse-to-original` | "after a 20% discount the price is …; find the original" | divide by the multiplier | B M |
| 7 | `percentage-points` | "rate rose from 8% to 10%" | points vs percent | B M |
| 8 | `election-votes` | "x% voted; the winner got y% of votes cast and won by N" | percent of percent | B M |
| 9 | `pass-fail-overlap` | "x% failed in A, y% in B, z% in both" | two-set Venn with % | B M |
| 10 | `markup-successive-discount` | "marks x% above cost… discounts of a% and b%" | markup; successive discount | B M |
| 11 | `two-items-same-sp` | "sold two items at Tk X each; gained x% on one, lost x% on the other" | net loss $x^2/100\%$ | M |
| 12 | `false-weight` | "uses a 900 g weight for 1 kg" | dishonest gain | M |
| 13 | `si-ci-difference` | "difference between CI and SI for 2 years" | $Pr^2$ | B |
| 14 | `varying-growth-rates` | "grows 10%, then falls 10%, then…" | chaining multipliers | B M |
| 15 | `unit-digit-large-power` | "units digit of $7^{95}$" | cyclicity | B M |
| 16 | `remainder-of-power` | "remainder when $2^{100}$ is divided by 7" | power cycles mod n | M |
| 17 | `remainder-by-factor` | "n ÷ 12 leaves 7; n ÷ 6 leaves?" | division algorithm | B M |
| 18 | `least-number-with-remainder` | "least number which divided by 6, 8, 12 leaves 3" | LCM + r | B M |
| 19 | `together-again` | "bells toll every … together again after" | LCM | B M |
| 20 | `parity-must-be` | "if a is odd and b is even, which must be odd" | parity rules | B M |
| 21 | `consecutive-sum` | "sum of 5 consecutive integers is…" | sum = count × middle | B M |
| 22 | `reversed-digits` | "reversing its digits gives a number 27 less" | $9(a-b)$ | B M |
| 23 | `count-factors` | "how many positive divisors does 360 have" | $(a+1)(b+1)\dots$ | B M |
| 24 | `trailing-zeros` | "number of zeros at the end of 50!" | count 5s | M |
| 25 | `combine-ratios` | "a:b = 2:3, b:c = 4:5" | LCM of the middle term | B M |
| 26 | `ratio-after-change` | "if 5 is added to each, the ratio becomes…" | linear set-up | B M |
| 27 | `average-replacement` | "when one man is replaced, the average rises by 2" | sum change | B M |
| 28 | `group-averages` | "class A averages 60 (30 students), class B…" | weighted mean | B M |
| 29 | `alligation-two-prices` | "mix rice at Tk 40 and Tk 60 to sell at Tk 45" | alligation | M |
| 30 | `dilution-add-water` | "how much water to make it 20%" | solute constant | B M |
| 31 | `partnership-capital-time` | "A invested for 12 months, B joined after 4" | capital × time | B M |
| 32 | `repeated-replacement` | "x litres drawn and replaced n times" | $(1-x/V)^n$ | M |
| 33 | `combined-work` | "A does it in 10 days, B in 15; together" | add rates | B M |
| 34 | `work-leaves-midway` | "A leaves after 2 days" | work done = rate × time | B M |
| 35 | `pipes-with-leak` | "two pipes fill… a leak empties" | signed rates | B M |
| 36 | `man-days` | "12 men in 10 days; how many men for 6 days" | constant man-days | B M |
| 37 | `round-trip-average-speed` | "goes at 40, returns at 60" | harmonic mean | B M |
| 38 | `meeting-overtaking` | "start towards each other / in the same direction" | relative speed | B M |
| 39 | `train-crossing` | "a 200 m train crosses a pole / platform" | length + platform | B M |
| 40 | `boat-stream` | "downstream in 2 h, upstream in 3 h" | $b\pm s$ | B M |
| 41 | `clock-angle` | "angle between the hands at 3:40" | $|30H-5.5M|$ | ○ |
| 42 | `excess-shortage` | "if each gets 5, 3 are left; if each gets 6, 2 short" | linear set-up | B M |
| 43 | `age-then-now` | "5 years ago the father was 3 times…" | age equations | B M |
| 44 | `x-plus-reciprocal` | "if $x+\frac1x=3$, find $x^2+\frac1{x^2}$" | identity | B M |
| 45 | `solve-for-expression` | "find $x+y$" from two equations | combine equations | B M |
| 46 | `defined-operator` | "$a \oplus b$ is defined as…" | literal substitution | B M |
| 47 | `range-of-expression` | "if $-2<x<3$ and $1<y<4$, range/greatest of $x-y$, $xy$" | endpoint testing | B M |
| 48 | `fraction-power-compare` | "if $0<x<1$, which is greatest" | power/sign behaviour | B M |
| 49 | `negative-flip` | inequality with a negative coefficient | sign flip | B M |
| 50 | `ap-term-sum` | "the 10th term / sum of the first 20 terms" | AP formulas | B M |
| 51 | `gp-term` | "each term is 3 times the previous" | GP formulas | B M |
| 52 | `roots-sum-product` | "if α, β are roots of…" | Vieta | B |
| 53 | `abs-distance` | "$|x-3|<5$" | distance view | B M |
| 54 | `same-base-exponent` | "$2^{x+1}=32$" | equating bases | B M |
| 55 | `triple-spotting` | right triangle with sides 6, 8, ? / 5, ?, 13 | Pythagorean triples | B M |
| 56 | `isosceles-angle-chase` | "AB = AC, ∠A = 40°" | base angles | B M |
| 57 | `parallel-similar` | "DE ∥ BC" | AA similarity; ratios | B M |
| 58 | `side-change-area-change` | "each side increased by 10%; area?" | successive % on a product | B M |
| 59 | `shaded-region` | "shaded region between the square and the inscribed circle" | subtraction | B M |
| 60 | `inscribed-figures` | "square inscribed in a circle of radius r" | diagonal = diameter | B M |
| 61 | `polygon-angle-sum` | "each interior angle of a regular polygon is 140°" | $(n-2)180$ | B M |
| 62 | `painted-cube` | "painted cube cut into 27 small cubes" | face counting | M |
| 63 | `recast-solid` | "a sphere melted into cones" | volume conservation | B M |
| 64 | `coordinate-triangle-area` | "vertices (0,0), (4,0), (0,3)" | grid area | B M |
| 65 | `slope-parallel-perp` | "a line perpendicular to … through…" | $m_1m_2=-1$ | B M |
| 66 | `two-set-neither` | "40 like tea, 30 coffee, 10 both; neither?" | union formula | B M |
| 67 | `three-set-exactly-two` | "exactly two of the three" | inclusion–exclusion | M |
| 68 | `committee-restriction` | "committee of 3 with at least one woman" | combinations; complement | B M |
| 69 | `arrange-identical-letters` | "arrangements of the letters of LETTER" | $\frac{n!}{p!q!}$ | B M |
| 70 | `prob-at-least-one` | "probability that at least one…" | complement | B M |
| 71 | `draws-without-replacement` | "two balls drawn one after another" | dependent events | B M |
| 72 | `median-after-change` | "if the largest value is doubled, the median…" | order statistics | B M |
| 73 | `di-growth-from-chart` | "percent increase from 2019 to 2020 in the chart" | % change; approximation | M |
| 74 | `di-share-of-total` | "what fraction of the total…" | share | M |
| 75 | `ds-x-gt-y-two-inequalities` | "Is $x>y$? (1) $x>2y$ (2) $y>0$" | yes/no; testing cases | M |
| 76 | `ds-parity` | "Is n even? (1)… (2)…" | parity; yes/no | M |
| 77 | `ds-same-equation-twice` | "(1) $x+y=5$ (2) $2x+2y=10$" | equations vs unknowns | M |
| 78 | `ds-value-of-expression` | "What is $x+y$?" | solving for an expression | M |
| 79 | `ds-successive-pct` | "price raised x% then cut y%; higher than before?" | DS version of #1 | M |
| 80 | `ds-ratio-needs-total` | "How many girls? (1) ratio (2) total" | ratio + total | M |
| 81 | `ds-figure-not-to-scale` | geometry DS with a figure | hidden constraints | M |
| 82 | `ds-mean-median` | "Is the mean greater than the median?" | statistics | M |
| 83 | `ds-remainder` | "What is the remainder when n ÷ 6? (1) n ÷ 3…" | division algorithm | M |
| 84 | `ds-venn` | "How many like neither?" | union formula | M |
| 85 | `ds-integer-constraint` | "x is an integer; is…" | hidden constraints | M |

### 1.9 Prerequisite edges (sample cluster and key cross-links)

Concept-level DAG for the sample lesson's cluster:

```mermaid
graph LR
  fop[fraction-operations] --> fpc[fraction-percent-decimal-conversion]
  dmm[decimal-mental-multiplication] --> ptm
  fpc --> poq[percent-of-quantity]
  poq --> ptm[percent-to-multiplier]
  ptm --> chain[chain-multipliers]
  chain --> net2[net-of-two-changes]
  ptm --> rev[reverse-a-change]
  chain --> rev
  rev --> cprod[constant-product-adjustment]
  chain --> sdisc[successive-discount]
  cpsp[profit-percent-on-cp] --> mkd[markup-then-discount-profit]
  sdisc --> mkd
  chain --> cgrow[compound-growth]
  cgrow --> ci[compound-interest-amount]
  rect[area-of-rectangle] --> apc[area-percent-change]
  net2 --> apc
```

Key cross-subtopic edges (`required` unless marked *h* = helpful):

| From (needed first) | To | | From | To |
|---|---|---|---|---|
| `fraction-operations` | `percent-basics` | | `ratio-basics` | `proportional-division` |
| `percent-basics` | `percent-change` | | `weighted-average` | `alligation` |
| `percent-change` | `successive-percentage-change` | | `concentration` | `alligation` |
| `successive-percentage-change` | `markup-discount` | | `work-rates` | `pipes-and-cisterns` |
| `successive-percentage-change` | `compound-interest` | | `sdt-basics` | `relative-speed` |
| `successive-percentage-change` | `growth-depreciation` | | `relative-speed` | `trains`, `boats-streams` |
| `percent-change` | `cost-selling-price` | | `one-variable` | `translate-to-equation` |
| `percent-comparison-base` | `dishonest-dealer` *h* | | `phrase-to-math` | `translate-to-equation` *h* |
| `prime-factorization` | `hcf-lcm`, `counting-factors` | | `factoring` | `quadratic-solving` |
| `division-algorithm` | `remainder-arithmetic` | | `linear-inequalities` | `range-max-min` |
| `laws-of-exponents` | `unit-digit-cyclicity` *h* | | `squares-cubes-roots` | `pythagoras` |
| `laws-of-exponents` | `exponential-equations` | | `pythagoras` | `special-right-triangles`, `distance-midpoint` |
| `mean-basics` | `weighted-average`, `average-change` | | `rectangles-squares` | `composite-shaded-areas` |
| `two-set-venn` | `three-set-venn` | | `circle-basics` | `inscribed-figures`, `arcs-sectors` |
| `counting-principle` | `permutations` → `combinations` | | `combinations` | `basic-probability` *h* |
| `basic-probability` | `complement-at-least`, `compound-events` | | each topic's core subtopic | its DS pattern(s) |
| `ds-answer-logic` | every `ds-*` pattern | | `approximation-estimation` | `di-approximation` |

---

## 2. Question bank model and tagging

### 2.1 Identity vs content

A question is split in two:

- **`question`** holds identity, status, provenance and tags.
- **`question_version`** holds the content: stem, options, answer and solutions. Each version is immutable once published.

Attempts point to `question_version_id`, so fixing a typo or an answer key never rewrites history. Changing tags creates no new version. Tag changes are logged in `question_tag_change` and analytics read the current tags.

### 2.2 Fields

| Entity.field | Type | Notes |
|---|---|---|
| `question.id` | UUID | Deterministic `export_uuid("question", public_id)` on import |
| `question.public_id` | text, unique | e.g. `mba-2014-nov-s2-q45`, `orig-pct-0012`, `var-pct-succ-2-7f3a` |
| `question.subject_id` | FK subject | `math` now; English/Analytical later |
| `question.format` | enum | `mcq_single`, `mcq_multi`, `data_sufficiency`, `numeric_entry` (written / free response), `quantitative_comparison` ⚠, `open_written` |
| `question.stimulus_id` | FK, nullable | Shared DI chart/table or passage (generic, so English reading comprehension reuses it) |
| `question.tracks` | `track[]` | `{bba}`, `{mba}` or both. For past papers this is the paper's track |
| `question.primary_subtopic_id` | FK node (kind = subtopic) | **Exactly one.** Drives Exam DNA shares |
| `question_tag(question_id, node_id, role)` | join | `secondary` subtopics (e.g. the DS method subtopic) |
| `question_concept(question_id, concept_id, weight)` | join | Weights sum to 1; drives mastery credit (§5.2) |
| `question_pattern(question_id, pattern_id)` | join | 0–2 patterns |
| `question.difficulty_author` | smallint 1–5 | The author's estimate |
| `question.irt_b`, `irt_n`, `p_first_try`, `median_time_ms` | numeric, cached | Calibrated from first attempts (§5.2). The badge uses calibrated values when `irt_n ≥ 30`, else the author's |
| `question.target_time_s` | int | Author's value (default 75 s ⚠). Later replaced by the median correct time of learners who are "exam-ready" |
| `question.status` | enum | `draft`, `in_review`, `published`, `retired`, `question_error` (the printed question has no single correct answer: shown, not scored) |
| `question.current_version_id` | FK | |
| `question_version.stem_md` | text | Markdown + `$…$` LaTeX. Always **English**, as in the exam |
| `question_version.figure_id` | FK figure | SVG (sanitised) + PNG fallback + `alt_en` |
| `question_option(version_id, label, body_md, is_correct, mistake_code, rationale_md)` | rows | `mistake_code` → `mistake` catalog. `rationale_md` = "This is what you get if you add the percentages" |
| `question_version.answer_numeric`, `answer_tolerance` | numeric | For `numeric_entry` |
| `question_version.answer_expr` | text | SymPy expression that reproduces the answer (§6.3) |
| `solution(version_id, method, lang, body_md, order)` | rows | `method ∈ {standard, shortcut, backsolve, elimination, estimation, ds_casework}`, `lang ∈ {en, bn_mix}` |
| `hint(version_id, level, lang, body_md)` | rows | Levels 1–4: nudge, method, next step, full (= link to solution) |
| `question_version.term_ids` | `uuid[]` | Glossary terms found in the stem. Computed at publish time for tap-to-translate (§4.4) |
| `question_source` | 1:1 | Provenance, §2.4 |
| `dup_cluster_member(cluster_id, question_id, relation, similarity)` | rows | §2.5 |

**Mistake catalog:** `mistake(code, subject_id, title_en, title_bn_mix, error_class, concept_id)`.

- `code` is a stable slug such as `pct.add_successive`.
- `error_class ∈ {concept, trap, careless, misread}` feeds error inference (§5.4).
- `concept_id` is the concept the mistake reveals.

### 2.3 Formats

| Format | Answer | Scoring | Notes |
|---|---|---|---|
| `mcq_single` | one label | +1 / −penalty ⚠ / 0 skipped | 4 or 5 options per year ⚠ |
| `data_sufficiency` | one of A–E | as MCQ | The answer choices are a fixed shared text (`ds_choice_set_id`) so the wording can follow IBA's ⚠ |
| `numeric_entry` | number ± tolerance | +1 / 0 | Written / free response (73 held items ⚠) |
| `quantitative_comparison` ⚠ | A/B/C/D | as MCQ | Supported in the schema; no content until the format is confirmed |
| `open_written` | rubric | manual | Not used for math in v1 |

### 2.4 Provenance

| Field | Values |
|---|---|
| `source_type` | `official_paper` (published by IBA ⚠, probably none), `reconstructed_paper` (from memory or recall), `original` (written by us), `generated_variant` (from a template) |
| `exam_paper_id` | FK to `exam_paper(track, year, sitting_label, set_label, shift, expected_math_count ⚠, notes)` for past questions |
| `reconstruction_confidence` | `high`: ≥2 independent recollections agree on the numbers and options, or a photo of the paper exists ⚠ · `medium`: one detailed recollection, numbers plausible · `low`: topic and gist only, numbers rebuilt by us |
| `recall_sources` | count and type (student memory, coaching handout, forum). Internal only |
| `author_id`, `reviewer_id`, `reviewed_at` | Trail (§6.2) |
| `template_id`, `seed` | For `generated_variant` |

**UI badges, always shown next to the stem:** "Past paper · MBA Nov 2014 · reconstructed (high confidence)", "Original practice question", "Practice variant (same structure, new numbers)". Variants are **never** shown with a year or labelled as past papers.

**Copyright stance:**
- Reconstructed stems are short factual math problems retold in our own wording where possible.
- Every solution, hint and lesson is written by us.
- Nothing is copied from coaching books; reviewers check this box at review.
- A takedown contact and process is published ⚠ legal review.

### 2.5 Duplicates and near-duplicates

- Relations: `exact` (same numbers and wording), `reworded` (same numbers, new wording), `same_structure` (same template, different numbers).
- Detection runs on every import and publish. It compares a **normalised signature**: lower-cased stem, numbers replaced by `#`, LaTeX whitespace removed. It uses pg_trgm similarity ≥ 0.6 on the signature plus the same primary pattern. Candidates go to a review queue, where a person confirms them.
- The analytics use is the key part: a cluster spanning ≥ 2 papers is a **recycled question**. The question gets a "Repeated in 2012, 2016" badge, and its pattern counts toward the "recurring" pattern list in Exam DNA.

### 2.6 Example record (original practice question; the same shape is used for imports)

```json
{
  "public_id": "orig-pct-0007",
  "subject": "math", "format": "mcq_single", "tracks": ["bba", "mba"],
  "primary_subtopic": "markup-discount",
  "secondary": ["successive-percentage-change"],
  "concepts": {"successive-discount": 0.5, "markup-then-discount-profit": 0.5},
  "patterns": ["markup-successive-discount"],
  "difficulty_author": 3, "target_time_s": 75,
  "stem_md": "A trader marks his goods 40% above the cost price and allows two successive discounts of 10% and 5%. What is his profit percent?",
  "options": [
    {"label": "A", "body_md": "25%",   "mistake_code": "pct.add_successive", "rationale_md": "40 − 10 − 5: percentages added as if they share one base."},
    {"label": "B", "body_md": "19%",   "mistake_code": "pct.merge_discounts", "rationale_md": "Treats the two discounts as one 15% discount."},
    {"label": "C", "body_md": "19.7%", "is_correct": true},
    {"label": "D", "body_md": "26%",   "mistake_code": "pct.drop_step", "rationale_md": "Applies only the 10% discount."},
    {"label": "E", "body_md": "33%",   "mistake_code": "pct.drop_step", "rationale_md": "Applies only the 5% discount."}
  ],
  "answer_expr": "(Rational(140,100)*Rational(90,100)*Rational(95,100) - 1)*100",
  "solutions": [
    {"method": "standard", "lang": "en", "body_md": "Let CP = 100. MP = 140. After 10%: 126. After 5%: 126 − 6.3 = 119.7. Profit = 19.7%."},
    {"method": "shortcut", "lang": "en", "body_md": "Two discounts: 10 + 5 − 0.5 = 14.5%. Then 40 − 14.5 − (40×14.5)/100 = 40 − 14.5 − 5.8 = 19.7%."},
    {"method": "standard", "lang": "bn_mix", "body_md": "CP = 100 ধরি। MP = 140। প্রথমে 10% discount-এ 126, তারপর 126-এর উপর 5% discount-এ 119.7। তাই profit = 19.7%।"}
  ],
  "hints": ["Let the cost price be Tk 100.", "Each discount is taken on the price after the previous one.", "140 × 0.9 = 126. Now take 5% off 126."],
  "source": {"source_type": "original", "author": "u_…", "reviewer": "u_…"}
}
```

---

## 3. Exam analytics ("Exam DNA")

### 3.1 Units and definitions

- **Paper** = one sitting/set (`exam_paper`). Years are the year of the sitting; BBA sessions like "2015-2016" map to 2015 ⚠. MBA years with two sittings (June/Dec) have two papers.
- **Held questions** `n_p` = tagged, published math questions we hold for paper `p`. **Expected** `N_p` = the official number of math questions in that paper ⚠ (entered by the owner).
- **Shares** use the primary subtopic only, so each question is counted once. Higher levels are rolled up through the closure table. Patterns are counted separately ("appears in x% of questions"), and pattern shares can add up to more than 100%.
- Tracks are BBA, MBA and Combined. Combined pools papers and weights each track's papers equally (mean of the two track shares), so MBA's larger paper count does not swamp BBA.

### 3.2 Metrics

| Metric | Definition | Shown as |
|---|---|---|
| Count `k(s,p)` | # held questions in paper p whose primary subtopic rolls up to s | cell value |
| Share in paper | `k(s,p) / n_p` | heatmap colour |
| Expected questions per paper | `share*(s) × N̄_track` (§3.5) | "≈ 1.4 questions per paper" |
| Papers asked | # eligible papers with `k > 0` | "asked in 9 of 12 papers" |
| Average difficulty | mean of calibrated difficulty (author's when `n < 30`) over the tagged questions | 1–5 dots |
| Solve time | median time of **correct first attempts** on our platform (min 20 attempts) | "our users' median 68 s" |
| Last seen | latest year with `k > 0` in any paper (presence is evidence) | "last seen 2017" |
| Not asked since | latest year with `k > 0`, **counting only complete papers after it** | "not asked in the 6 complete papers since 2016" |
| Format mix by year | counts by `format` / `n_p` | stacked bar (e.g. DS share in MBA) |
| Recycled | # clusters on s spanning ≥ 2 papers | "3 repeated questions" |
| Trend | §3.4 | rising / stable / fading / too little data |

### 3.3 Data-quality layer

Each paper has `completeness c_p = min(1, n_p / N_p)` ⚠ (it needs the expected counts). There is also a confidence mix (share of high/medium/low reconstructions) and a `tagging_complete` flag.

| Class | Rule | Shares and expected counts | Trend windows | "Not asked since" | Heatmap |
|---|---|---|---|---|---|
| Complete | `c ≥ 0.9` and tagging complete | full weight | yes | yes | normal |
| Partial | `0.6 ≤ c < 0.9` | weight `c` | yes, weighted | no (absence is not evidence) | dotted border |
| Fragmentary | `c < 0.6` or `N_p` unknown | excluded | no | no | hatched, raw counts only |

**Rules:**
- **Presence is always evidence**, so "last seen" uses every paper.
- **Absence counts only in complete papers.**
- Reconstruction confidence does not lower topic counts, because the topic of a recalled question is usually remembered correctly even when its numbers are not. Low-confidence items **are excluded from difficulty and time statistics**.

Current held data (an observation): MBA 2019–2025 have 9–25 math questions each. Until the owner gives `N_p`, they will probably be partial or fragmentary ⚠. A public **Coverage panel** lists every paper with `n_p / N_p`, the confidence mix and its class, so learners can judge the numbers for themselves.

### 3.4 Trend label

- **Windows:** *recent* = the last 5 eligible papers of the track; *baseline* = all earlier eligible papers.
- **Model:** a Beta-binomial for each window, `share ~ Beta(1 + Σw·k, 1 + Σw·(n − k))`, with `w` = paper weight (c or 1). The nightly job estimates `P = Pr(share_recent > share_base)` with 10,000 Monte-Carlo draws (a few ms per subtopic).
- **Labels:**
  - **rising** if `P ≥ 0.90` and Δ expected questions per paper ≥ +0.5
  - **fading** if `P ≤ 0.10` and Δ ≤ −0.5
  - **too little data** if fewer than 3 recent eligible papers, or Σk < 6
  - **stable** otherwise
- **Caveat** under every label: "Based on 5 recent papers (138 math questions). One question more or fewer per paper can happen by chance." An 80% credible interval is shown on the expected count per paper.

### 3.5 Priority score (drives the personal plan)

The goal is to spend the learner's limited hours where they gain the most **expected marks**. Choosing items greedily by marks-per-hour is the optimal solution of the fractional knapsack problem, so ranking by that ratio is the principled choice. Each factor can also be explained to a student in one line.

$$\text{Priority}(s,u)=\frac{E_q(s)\cdot \Delta V(s,u)}{H'(s,u)}\quad[\text{expected marks per study hour}]$$

| Factor | Definition | Why |
|---|---|---|
| **Exam weight** $E_q(s)$ | $E_q = \text{share}^*(s)\cdot \bar N_{track}$. The smoothed, recency-weighted share is $\text{share}^*(s)=\dfrac{\sum_p w_p\,k(s,p)+\alpha\,\pi_s}{\sum_p w_p\,n_p+\alpha}$, with $w_p=c_p\cdot 2^{-(Y-y_p)/h}$, half-life $h=6$ years ⚠, $\alpha=30$ (≈ one paper of pseudo-questions), $\pi_s$ = author prior share from `node_track.prior_weight`, normalised. $\bar N$ = expected math questions per paper ⚠ | Smoothing stops a subtopic that appeared once from dominating; recency follows syllabus drift; completeness weighting handles partial years |
| **Achievable gain** $\Delta V$ | $V(p)=\max\big(0,\;p-\lambda(1-p)\big)$ = expected marks from one question if the learner attempts only when that has positive expected value; λ = negative-mark penalty ⚠ (0 if none). $\Delta V = V(p^{target}) - V(p_{now})$ with $p^{target}=0.85$, and $p_{now}$ = predicted probability of solving an exam-level item (§5.2) | Captures the skip/attempt choice: moving from 0.3 to 0.85 is worth more than the raw +0.55, because at 0.3 the student should skip |
| **Hours** $H'$ | $H(s)=\text{pace}_u\cdot h_s\cdot\max\!\big(0.25,\;\frac{p^{target}-p_{now}}{p^{target}}\big)$, then $H'(s)=H(s)+\sum_{c\in\text{unmet prereqs}}H(c)$ | "How easily it improves": short lessons rank higher; missing basics make a subtopic more expensive |

**How prerequisites are folded in.** A subtopic with unmet prerequisites is scheduled as a **bundle**: prerequisite first, then the subtopic. The bundle's ratio uses $H'$, so a high-weight subtopic with weak foundations still ranks well, and the plan puts the foundation lesson first.

**Illustrative example** (made-up shares, λ = 0.25 ⚠, $\bar N$ = 25 ⚠, $V(0.85)=0.8125$):

| Subtopic | share* | $E_q$ | $p_{now}$ | $V(p_{now})$ | ΔV | H′ (h) | Priority | Rank |
|---|---|---|---|---|---|---|---|---|
| `range-max-min` (prereqs OK) | 4.0% | 1.00 | 0.30 | 0.125 | 0.6875 | 4.0 | **0.172** | 1 |
| `successive-percentage-change` | 1.5% | 0.375 | 0.40 | 0.25 | 0.5625 | 1.5 | **0.141** | 2 |
| `range-max-min` if `linear-inequalities` is unmet (+2 h) | 4.0% | 1.00 | 0.30 | 0.125 | 0.6875 | 6.0 | 0.115 | (drops to 3) |
| `three-set-venn` | 0.4% | 0.10 | 0.20 | 0 | 0.8125 | 2.0 | 0.041 | 4 |
| `pipes-and-cisterns` | 0.3% | 0.075 | 0.10 | 0 | 0.8125 | 1.5 | 0.041 | 4 |
| `log-basics` (prior only) | 0.1% | 0.025 | 0.10 | 0 | 0.8125 | 3.0 | 0.007 | last; goes on the "cut list" |

After each completed block, $p_{now}$ is updated and the score is recomputed, which gives diminishing returns automatically. The student sees each factor: "High exam weight · you're at 40% · about 1.5 h to fix".

### 3.6 Computation and refresh

| What | How | Refresh |
|---|---|---|
| Per-paper × node counts (all levels) and pattern counts | Materialized view `study.mv_dna_paper_node` (paper_id, node_id, level, k, n_p, c_p, avg difficulty) built from tags ⨝ closure | `REFRESH MATERIALIZED VIEW CONCURRENTLY` by a debounced job (60 s after the last tag/taxonomy/paper publish) + nightly. Under 2k math questions, a refresh takes well under a second |
| Shares, trends, intervals, "not asked since" | Nightly job → `study.dna_node_stat(track, node_id, release_id, …)` | Nightly and after the view refresh |
| Solve time and calibrated difficulty | Nightly job from `attempt` | Nightly |
| Personal priority | **On demand** (~150 subtopics × a closed-form formula); cached 10 min per user | When mastery changes |

Every refresh bumps `dna_version`. GET endpoints send `ETag: dna-<version>`, so clients and nginx revalidate cheaply. Re-tagging therefore shows up within about a minute without any manual step.

### 3.7 Access tiers

| Tier | What |
|---|---|
| Public (SEO teaser) | Module-level share for BBA / MBA (all years pooled); top 5 topics; coverage panel; one sample heatmap row |
| Signed-in (free) | Topic-level heatmap and trends; format mix by year; "last seen" |
| Premium ⚠ | Subtopic and pattern level; recycled-question lists; personal priority list and plan |
| Admin | Data-quality internals (recall sources, contributors, per-question confidence), raw counts for fragmentary papers, re-tag queue status |

---

## 4. Study material for each subtopic

### 4.1 The lesson template (13 fixed blocks)

Changes from the draft:
- A **Key terms** block (needed by Bangla-medium learners).
- A "**Pattern recognition**" cue inside every worked example.
- Each speed technique states **when it fails**.
- Every block ends with an interaction.
- The exit quiz is **confirmed by a delayed review**.

| # | Block (`type`) | Content rules (what the reviewer checks) | Source of data | Learner time |
|---|---|---|---|---|
| 1 | **Why it matters** `why` | Live Exam DNA numbers only (no hard-coded frequency). Track badges. Estimated minutes. "Asked in x of y papers we hold · last seen YEAR" + trend label + caveat | Exam DNA API | 0.5 min |
| 2 | **Key terms / পরিভাষা** `terms` | 4–10 English terms with Bangla equivalents and a one-line example. 1–3 phrase-bank entries ("increased **by**" vs "increased **to**"). Tap any term for a card | Glossary (§4.4) | 1–2 min |
| 3 | **Prerequisite check** `prereq_check` | Exactly 3 items, ≤ 30 s each, each tied to one prerequisite concept. A fail opens that concept's micro-lesson; the learner may continue anyway (soft gate) | Session API, kind `prereq_check` | 1.5 min |
| 4 | **Core concept** `concept` | Intuition first (a picture, a story with real numbers), then the rule. ≤ 250 words between interactions. One "check yourself" question | Lesson content | 4–6 min |
| 5 | **Formula & fact card** `formula_card` | Each formula has its **conditions** (when it holds) and a one-line example. Nothing on the card is left unexplained in block 4 | Lesson content → also Formula sheet | 2 min |
| 6 | **Worked-example ladder** `worked_examples` | 4 rungs: basic → standard → exam-level → trap. Each has a stem, a **recognition cue**, numbered steps (why, not only what) and a time benchmark. UI: "Try first" with a 90 s timer, then reveal step by step | Lesson content | 8–10 min |
| 7 | **Faded examples** `faded` | 2–3 partly worked; the learner fills 1–3 blanks, checked server-side | Faded-check endpoint | 4 min |
| 8 | **Speed techniques** `speed` | Each technique: when to use, a demo, and **when it fails** (a counter-example) | Lesson content | 3 min |
| 9 | **Traps & misconceptions** `traps` | Each trap is linked to a `mistake_code`, so the error log can point back here | Mistake catalog | 2 min |
| 10 | **Past exam questions** `past` | Questions tagged with this subtopic, newest first, with provenance badges; try-first; stats (% correct, median time) once n ≥ 20 | Past-question API | variable |
| 11 | **Practice set** `practice` | Adaptive, mixed difficulty, timed/untimed toggle, hint ladder | Session API | 15–20 min |
| 12 | **Exit quiz** `exit_quiz` | 5 items, timed at target × 1.2, no hints. Pass = ≥ 4/5 and median time ≤ 1.25 × target → mastery *provisional*; confirmed by a correct review ≥ 3 days later | Session API | 6 min |
| 13 | **Summary & flashcards** `summary` | A one-screen summary (printable); 6–10 flashcards added to the learner's spaced-review queue | Cards API | 2 min |

**Authoring rules a strict teacher signs off on:**
- (a) Every number is machine-checked (§6.3).
- (b) Every formula states its conditions.
- (c) There is no step a 17-year-old cannot follow without a calculator.
- (d) The `en` and `bn_mix` versions say the same math.
- (e) Wrong options always come from a real mistake.
- (f) No coaching-book text.
- (g) A lesson is ≤ 45 minutes of reading and examples; practice is separate.

### 4.2 Data Sufficiency module (MBA)

**DS method lesson sequence** (module M10):
1. **The answer-choice logic.** Use the fixed five choices ⚠ (IBA wording to be confirmed):

| Choice | Meaning |
|---|---|
| A | (1) alone sufficient, (2) alone not |
| B | (2) alone sufficient, (1) alone not |
| C | together sufficient, neither alone |
| D | each alone sufficient |
| E | not sufficient even together |

   **AD/BCE grid:** judge (1) first. If (1) is sufficient, the answer is A or D; if not, it is B, C or E. Then judge (2).
2. **Value vs yes/no.** A value question is sufficient only if it gives **exactly one** value. A yes/no question is sufficient if the answer is *always yes* or *always no*. "Definitely no" is sufficient, and it is the most common blind spot.
3. **Testing cases.** For yes/no questions, try to get one YES and one NO. Use the case set {negative, 0, proper fraction, 1, large}, and respect any hidden constraints (integer, positive, lengths > 0).
4. **Equations vs unknowns.** Two different linear equations fix two unknowns. The same equation written twice, or non-linear equations, may not. You may solve for an *expression* (x + y) without solving for x and y.
5. **Combining statements.** When judging (2) alone, forget (1). Combine only after both fail alone.
6. **Don't solve.** Stop as soon as you know the answer *can* be found.

**DS versions of each topic.** Each core subtopic gets at least 1 DS pattern (e.g. `ds-successive-pct`, `ds-remainder`, `ds-venn`). DS items carry the topic subtopic as primary (for Exam DNA) and the DS method subtopic as secondary. The topic lesson gets a short "DS corner" inside block 10/11 for MBA learners only.

### 4.3 MBA vs BBA presentation
- One lesson per subtopic with track-specific blocks: `visible_tracks` is set on each block (e.g. "DS corner" MBA only; "HSC refresher" note BBA only).
- MBA learners see a "rusty fundamentals" fast path: the prerequisite check is shown first, and if they pass they skip block 4.

### 4.4 Language support: Bangla-English mix and the math glossary (পরিভাষা)

Most learners studied math in Bangla in school and meet the exam in English. Language is part of the skill and gets its own design, not a translation afterthought.

**Principles**
1. **The question stem and options stay in English**, as in the exam. Translating stems would train the wrong skill.
2. **Explanations** (concept, steps, hints, solutions, traps) come in two languages:
   - `en`
   - `bn_mix`: natural Bangla sentences that keep math terms, numbers and formulas in English, as a good Dhaka tutor speaks. For example: "প্রথমে price 20% বাড়লে multiplier হয় 1.2।"
   - The learner picks a default in onboarding, and every block has a one-tap **EN ⇄ বাংলা-মিশ্র** toggle.
   - If `bn_mix` is missing, `en` is shown with a small "বাংলা আসছে" note.
3. **Digits:** use Western digits (0–9) in `bn_mix`, because the exam uses them ⚠ (owner decides).
4. **Tap-to-translate terms:** glossary terms found in a stem are underlined with dots. A tap opens a bottom sheet with the Bangla term, a one-line meaning and an example. A tap does **not** count as a hint, but it is logged (`term_lookup` event), so the system learns which words block which learner.
5. The UI chrome stays English for now (next-intl `bn` is scaffolded but not launched). A full Bangla UI locale is a v3 option ⚠.

**Data**
- `term(id, slug, en, bn, bn_alt[], translit, definition_en, definition_bn_mix, example_md, subject_id, status)`.
- `term_node(term_id, node_id)` links terms to the subtopics where they matter.
- `phrase(id, en_pattern, math_md, note_bn_mix, trap_md, node_id)` is the phrase bank.
- Search matches English, Bangla, and Banglish transliteration ("losagu" → LCM).

**Where it shows up**
- Lesson block 2.
- The **Glossary page** (A–Z and by topic; search; "my looked-up words").
- **Term flashcards** in spaced review. The primary direction is English → meaning, because recognising the English word is the exam skill.
- A **10-item term check** in the onboarding diagnostic.
- The error type **`misread`** (§5.4).
- The **Math English** lessons in module M11.

**Starter glossary (draft v1; needs review by a Bangla-medium math teacher against the NCTB textbooks ⚠)**

| English | বাংলা | | English | বাংলা | | English | বাংলা |
|---|---|---|---|---|---|---|---|
| numerator | লব | | denominator | হর | | fraction | ভগ্নাংশ |
| proper / improper fraction | প্রকৃত / অপ্রকৃত ভগ্নাংশ | | mixed fraction | মিশ্র ভগ্নাংশ | | recurring decimal | আবৃত্ত দশমিক |
| integer | পূর্ণসংখ্যা | | natural number | স্বাভাবিক সংখ্যা | | rational / irrational | মূলদ / অমূলদ |
| real number | বাস্তব সংখ্যা | | prime | মৌলিক সংখ্যা | | composite | যৌগিক সংখ্যা |
| even / odd | জোড় / বিজোড় | | positive / negative | ধনাত্মক / ঋণাত্মক | | consecutive | ক্রমিক / পরপর |
| factor | উৎপাদক / গুণনীয়ক | | multiple | গুণিতক | | divisible | বিভাজ্য |
| divisor | ভাজক | | dividend | ভাজ্য | | quotient | ভাগফল |
| remainder | ভাগশেষ | | product | গুণফল | | sum / difference | যোগফল / বিয়োগফল |
| HCF / GCD | গসাগু | | LCM | লসাগু | | reciprocal | গুণাত্মক বিপরীত |
| square / square root | বর্গ / বর্গমূল | | cube / cube root | ঘন / ঘনমূল | | exponent, power | সূচক, ঘাত |
| base (of a power) | ভিত্তি | | surd | করণী | | logarithm | লগারিদম |
| percentage | শতকরা / শতাংশ | | percentage point | শতাংশ বিন্দু | | profit / loss | লাভ / ক্ষতি |
| cost price | ক্রয়মূল্য | | selling price | বিক্রয়মূল্য | | marked price | লিখিত (ধার্য) মূল্য |
| discount | ছাড় / বাট্টা | | commission | কমিশন / দালালি | | principal | আসল |
| interest | মুনাফা / সুদ | | simple interest | সরল মুনাফা | | compound interest | চক্রবৃদ্ধি মুনাফা |
| amount (P + I) | সবৃদ্ধিমূল | | rate per annum | বার্ষিক হার | | depreciation | অবচয় |
| installment | কিস্তি | | ratio | অনুপাত | | proportion | সমানুপাত |
| direct / inverse proportion | সরল / ব্যস্ত সমানুপাত | | partnership | অংশীদারি কারবার | | mixture | মিশ্রণ |
| average | গড় | | weighted average | ভারযুক্ত গড় | | speed | গতিবেগ |
| distance | দূরত্ব | | relative speed | আপেক্ষিক গতিবেগ | | downstream / upstream | স্রোতের অনুকূলে / প্রতিকূলে |
| still water | স্থির পানি | | efficiency | দক্ষতা / কর্মক্ষমতা | | cistern / pipe / leak | চৌবাচ্চা / নল / ছিদ্র |
| wages | মজুরি | | equation | সমীকরণ | | inequality | অসমতা |
| variable / constant | চলক / ধ্রুবক | | coefficient | সহগ | | expression | রাশি |
| identity | অভেদ / সূত্র | | quadratic equation | দ্বিঘাত সমীকরণ | | root (of an equation) | মূল |
| discriminant | নিশ্চায়ক | | polynomial | বহুপদী | | factorisation | উৎপাদকে বিশ্লেষণ |
| simultaneous equations | সহসমীকরণ | | absolute value | পরমমান | | sequence / series | অনুক্রম / ধারা |
| arithmetic progression | সমান্তর ধারা | | geometric progression | গুণোত্তর ধারা | | common difference / ratio | সাধারণ অন্তর / অনুপাত |
| term | পদ | | line segment / ray | রেখাংশ / রশ্মি | | angle | কোণ |
| acute / obtuse / right angle | সূক্ষ্ম / স্থূল / সমকোণ | | straight / reflex angle | সরল / প্রবৃদ্ধ কোণ | | complementary angles | পূরক কোণ |
| supplementary angles | সম্পূরক কোণ | | vertically opposite angles | বিপ্রতীপ কোণ | | adjacent angles | সন্নিহিত কোণ |
| alternate / corresponding angles | একান্তর / অনুরূপ কোণ | | parallel | সমান্তরাল | | perpendicular | লম্ব |
| bisector | সমদ্বিখণ্ডক | | equilateral | সমবাহু | | isosceles | সমদ্বিবাহু |
| scalene | বিষমবাহু | | right triangle | সমকোণী ত্রিভুজ | | hypotenuse | অতিভুজ |
| median (of a triangle) | মধ্যমা | | altitude | উচ্চতা | | similar / congruent | সদৃশ / সর্বসম |
| quadrilateral | চতুর্ভুজ | | rectangle | আয়তক্ষেত্র | | square (shape) | বর্গক্ষেত্র |
| parallelogram | সামান্তরিক | | rhombus | রম্বস | | trapezium | ট্রাপিজিয়াম |
| diagonal | কর্ণ | | polygon / regular polygon | বহুভুজ / সুষম বহুভুজ | | perimeter | পরিসীমা |
| area | ক্ষেত্রফল | | circle / centre | বৃত্ত / কেন্দ্র | | radius / diameter | ব্যাসার্ধ / ব্যাস |
| circumference | পরিধি | | chord / arc | জ্যা / চাপ | | sector | বৃত্তকলা |
| tangent | স্পর্শক | | semicircle | অর্ধবৃত্ত | | volume | আয়তন |
| surface area | পৃষ্ঠতলের ক্ষেত্রফল | | cube / cuboid | ঘনক / আয়তাকার ঘনবস্তু | | cylinder / cone / sphere | বেলন / কোণক / গোলক |
| coordinate / axis / origin | স্থানাঙ্ক / অক্ষ / মূলবিন্দু | | slope | ঢাল | | midpoint | মধ্যবিন্দু |
| set / element / subset | সেট / উপাদান / উপসেট | | union / intersection | সংযোগ / ছেদ | | complement (set) | পূরক সেট |
| Venn diagram | ভেনচিত্র | | permutation | বিন্যাস | | combination | সমাবেশ |
| factorial | ফ্যাক্টোরিয়াল (ক্রমগুণিত) | | probability | সম্ভাবনা | | event / outcome | ঘটনা / ফলাফল |
| sample space | নমুনা ক্ষেত্র | | mutually exclusive | পরস্পর বিচ্ছিন্ন | | independent | স্বাধীন |
| mean / median / mode | গাণিতিক গড় / মধ্যক / প্রচুরক | | range | পরিসর | | standard deviation | আদর্শ বিচ্যুতি |
| frequency | গণসংখ্যা | | data | উপাত্ত | | approximately | প্রায় / আনুমানিক |

**Phrase bank: English that trips students up (draft v1)**

| English phrase | Math | Note / trap (bn_mix) |
|---|---|---|
| "x is 5 **less than** y" | $x = y-5$ | Order উল্টে যায়: "less than"-এর পরের জিনিস থেকে বিয়োগ। $5-y$ নয় |
| "A is 20% **more than** B" | $A=1.2B$ | Base = B ("than"-এর পরেরটা) |
| "B is **what % less than** A" (A = 1.2B) | $\frac{A-B}{A}=16\tfrac23\%$ | এখন base = A, তাই 20% নয় |
| "increased **by** 20%" vs "increased **to** 120" | ×1.2 vs new value = 120 | by = পরিবর্তন, to = নতুন মান |
| "**of**" | × | "20% of 50" = 0.2 × 50 |
| "**per**", "for each" | ÷ / rate | "Tk 30 per kg" |
| "A **exceeds** B **by** 7" | $A-B=7$ | |
| "**at least** / **not less than**" | ≥ | |
| "**at most** / **not more than** / no more than" | ≤ | |
| "**fewer than**" / "**more than**" | < / > | strict |
| "**twice as many** A as B" | $A=2B$ | কে কার দ্বিগুণ খেয়াল করো |
| "twice as old as he **was** 5 years ago" | $x=2(x-5)$ | was = অতীতের বয়স |
| "**respectively**" | match in order | "A and B get 3 and 5 respectively" → A = 3, B = 5 |
| "**consecutive even** integers" | $n, n+2, n+4$ | |
| "from 11 to 30 **inclusive**" | $30-11+1=20$ numbers | দুই প্রান্তই গুনতে হবে |
| "sum of the squares" vs "square of the sum" | $a^2+b^2$ vs $(a+b)^2$ | |
| "compounded **half-yearly**" | rate/2, periods × 2 | |
| "**percentage points**" | difference of two percents | 8% → 10% = 2 points = 25% বৃদ্ধি |
| "**at random**" | equally likely | |
| "**with / without replacement**" | independent / dependent | |
| "which **must** be true" vs "which **could** be true" | always vs at least one case | |
| "all of the following **EXCEPT**" | find the false one | উল্টো প্রশ্ন, সাবধান |
| "figure **not drawn to scale**" | don't measure | চোখে দেখে সমান ধরা যাবে না |

---

### 4.5 SAMPLE LESSON (the quality bar): Percentages → Successive percentage change

`subtopic: successive-percentage-change` · tracks: BBA ● MBA ● · estimated time: lesson 35 min + practice 20 min + exit quiz 6 min ⚠ · prerequisites: `percent-of-quantity`, `percent-to-multiplier`, `decimal-mental-multiplication`

#### Block 1. Why it matters

> **Live card (rendered from Exam DNA):** "Asked in {papers_with} of {eligible_papers} BBA papers and {…} MBA papers we hold · last seen {year} · trend: {label} ({caveat})."
> *Current provisional data from the existing export tags: 7 BBA and 8 MBA questions are primary-tagged to this subtopic, 2007–2016. These will be re-tagged before launch, so the card above will show the recomputed numbers.*
>
> Successive change also powers profit and discount, compound interest, population growth and area-change questions. Learn it once and you use it in five places.

#### Block 2. Key terms / পরিভাষা

| Term | বাংলা | One-line example |
|---|---|---|
| successive | পরপর / ক্রমিক | "two successive discounts" = one discount, then another on the new price |
| increase / decrease **by** | বৃদ্ধি / হ্রাস | "increased by 10%" → ×1.1 |
| multiplier | গুণক | the number you multiply by: +10% → 1.1, −10% → 0.9 |
| net change | নিট পরিবর্তন | total change compared with the **original** value |
| original / initial value | প্রাথমিক মান | the value before any change |
| marked price | লিখিত মূল্য | price printed on the tag |
| expenditure / consumption | ব্যয় / ভোগের পরিমাণ | expenditure = price × consumption |
| percentage point | শতাংশ বিন্দু | 8% → 10% is +2 points, but +25% |

Phrase to watch: **"the new price is then reduced by 10%"** → the 10% is of the *new* price, not the original.

#### Block 3. Prerequisite check (3 items, 30 s each)

| # | Item | Answer | If wrong → |
|---|---|---|---|
| 1 | 15% of 240 = ? (A) 32 (B) 36 (C) 38 (D) 40 | **B** (0.15 × 240 = 36) | `percent-of-quantity` micro-lesson |
| 2 | Multiplying a quantity by 0.85 is the same as: (A) decreasing it by 85% (B) decreasing it by 15% (C) increasing it by 15% (D) decreasing it by 0.15% | **B** | `percent-to-multiplier` |
| 3 | 1.2 × 0.9 = ? (A) 1.08 (B) 1.10 (C) 0.98 (D) 1.18 | **A** | `decimal-mental-multiplication` |

#### Block 4. Core concept

**Intuition: every change acts on the value *at that moment*.**

Start with 100 and raise it by 10% twice:

```
100 ──(+10% of 100 = +10)──▶ 110 ──(+10% of 110 = +11)──▶ 121
```

The second 10% is taken from 110, not from 100, so the total rise is **21%, not 20%**. The extra 1 is "10% of the first 10%". That extra piece is why percentages cannot simply be added.

**The rule.** Turn each change into a multiplier, $1+\frac{r}{100}$ (use a negative $r$ for a decrease), and multiply them:

$$V_{\text{final}} = V_0\left(1+\tfrac{r_1}{100}\right)\left(1+\tfrac{r_2}{100}\right)\cdots\left(1+\tfrac{r_n}{100}\right)$$

For **two** changes this gives the net change formula:

$$\text{net } \% = a + b + \frac{ab}{100}$$

**Why it works:** $(1+\frac a{100})(1+\frac b{100}) = 1 + \frac{a+b}{100} + \frac{ab}{100^2}$. Multiplication can be done in any order, so the **order of the changes does not matter**.

*Check yourself:* +20% then +30% → net? (**56%**: 20 + 30 + 600/100)

> **bn_mix version of this block (excerpt).** প্রতিটা percentage change হয় *তখনকার* value-এর উপর, original-এর উপর না। তাই 100 থেকে 10% বাড়লে 110, আবার 10% বাড়লে বাড়বে 110-এর 10% = 11, মোট 121। মানে net change 21%, 20% না। নিয়ম: প্রতিটা change-কে multiplier বানাও (+10% → 1.1, −10% → 0.9) আর গুণ করো। দুইটা change a% আর b% হলে shortcut: net = a + b + ab/100 (কমলে sign negative)। Order বদলালেও উত্তর একই।

#### Block 5. Formula & fact card

| # | Formula | Holds when | Example |
|---|---|---|---|
| F1 | $V_n = V_0\prod(1+r_i/100)$ | each $r_i$ is a % of the value just before that change; decreases are negative | 500 → +10%, +20% → 660 |
| F2 | net % of two changes $= a+b+\frac{ab}{100}$ | exactly two changes, signs included; the result is a % of the **original** | +10, +20 → 32% |
| F3 | $+x\%$ then $-x\%$ (either order) $= -\frac{x^2}{100}\%$ | same $x$ both times | ±20% → −4% |
| F4 | undo $+x\%$ with $-\frac{100x}{100+x}\%$; undo $-x\%$ with $+\frac{100x}{100-x}\%$ | $0<x<100$ for a decrease | +25% undone by −20% |
| F5 | price $+r\%$, same spending ⇒ consumption $-\frac{100r}{100+r}\%$ | spending = price × quantity is held constant | +25% → cut 20% |
| F6 | discounts $d_1, d_2$ ≡ single discount $d_1+d_2-\frac{d_1d_2}{100}$ | the 2nd discount is on the already-discounted price | 20%, 10% → 28% |
| F7 | same rate $r$ for $n$ periods: $\times(1+\frac r{100})^n$ | compound growth/depreciation ($r<0$) | 5% for 2 yrs → ×1.1025 |
| F8 | product $A=xy$: $x$ by $a\%$, $y$ by $b\%$ ⇒ $A$ by $a+b+\frac{ab}{100}\%$ | $A$ is a **product** (area, revenue = price × units) | side +10% → area +21% |

**Fraction multipliers worth memorising:**

| Change | +50% | +33⅓% | +25% | +20% | +12½% | +11⅑% | −10% | −20% | −25% | −33⅓% |
|---|---|---|---|---|---|---|---|---|---|---|
| Multiplier | 3/2 | 4/3 | 5/4 | 6/5 | 9/8 | 10/9 | 9/10 | 4/5 | 3/4 | 2/3 |

Rule of thumb: **+1/n is undone by −1/(n+1)** (+1/4 = +25% ↔ −1/5 = −20%).

#### Block 6. Worked-example ladder

**WE1 (basic).** A book costs Tk 500. Its price rises by 10%, then by a further 20%. What is the new price?
- *Recognition cue:* "then … a further" → successive changes.
- Step 1: multipliers 1.1 and 1.2.
- Step 2: 500 × 1.1 = 550; 550 × 1.2 = **Tk 660**.
- Check with F2: 10 + 20 + 2 = 32%, and 500 × 1.32 = 660 ✓.
- Benchmark: 30 s.

**WE2 (standard).** A salary is increased by 20% and later decreased by 20%. What is the net change?
- *Cue:* the same % up and down → F3.
- 1.2 × 0.8 = 0.96, so the net change is **4% decrease**. With F3: $20^2/100=4$.
- Why not 0? The 20% cut is taken from the *bigger* salary, so it removes more than the rise added.
- Benchmark: 20 s.

**WE3 (exam-level).** A trader marks his goods 40% above cost price and allows two successive discounts of 10% and 5%. What is his profit percent? (A) 25% (B) 19% (C) 19.7% (D) 26% (E) 33%
- *Cue:* "marks … above cost" + "successive discounts" → chain three multipliers.
- Step 1: let CP = 100 (smart number). MP = 140.
- Step 2: after 10% off: 140 × 0.9 = 126.
- Step 3: after 5% off: 126 × 0.95 = 126 − 6.3 = 119.7.
- Step 4: profit = 119.7 − 100 = **19.7% → C**.
- Distractors:
  - A = 40 − 10 − 5 (added percentages)
  - B = one 15% discount (140 × 0.85 = 119)
  - D = only the 10% discount applied (126)
  - E = only the 5% discount applied (133)
- Benchmark: 60 s.

**WE4 (trap).** The price of rice rises by 25%. By what percent must a family reduce its consumption so that its spending on rice is unchanged? (A) 25% (B) 20% (C) 33⅓% (D) 12.5% (E) 80%
- *Cue:* "so that its expenditure is unchanged" → constant product, F5.
- Step 1: price multiplier = 5/4. Spending fixed ⇒ quantity multiplier = 4/5.
- Step 2: 4/5 = 0.8 ⇒ consumption falls by **20% → B**.
- Distractors:
  - A: "undo +25% with −25%" (`pct.reverse_same_pct`)
  - C: 25/75, the formula for reversing a *decrease* (`pct.wrong_base`)
  - D: half of 25, a guess (`careless`)
  - E: 80% is the new consumption level, not the cut (`pct.level_vs_change`)
- Benchmark: 40 s.

#### Block 7. Faded examples (the learner fills the blanks; each blank is checked by the server)

**FE1.** A rectangle's length increases by 20% and its breadth decreases by 10%. Find the change in area.
1. Area multiplier = $(1+\frac{20}{100})\times(1-\frac{\boxed{\;?\;}}{100})$ → **10**
2. $= 1.2 \times \boxed{?} = \boxed{?}$ → **0.9**, **1.08**
3. Area **increases** by $\boxed{?}\%$ → **8**. (F2: 20 − 10 + (20)(−10)/100 = 8 ✓)

**FE2.** A town of 50,000 grows 10%, then falls 10%, then grows 20% over three years. Find the final population.
1. 50,000 × 1.1 = 55,000 (given)
2. 55,000 × $\boxed{?}$ = $\boxed{?}$ → **0.9**, **49,500**
3. 49,500 × 1.2 = $\boxed{?}$ → **59,400**. Net change = $\boxed{?}\%$ → **18.8** (1.1 × 0.9 × 1.2 = 1.188)

**FE3 (MBA flavour).** Two successive discounts of 20% and 10% are equal to a single discount of: $20+10-\frac{20\times10}{100}=\boxed{?}\%$ → **28**

#### Block 8. Speed techniques

| Technique | Use when | Demo | **Fails when** |
|---|---|---|---|
| $a+b+\frac{ab}{100}$ | exactly two changes | +30, −30 → 0 − 9 = −9% | 3+ changes: chain it twice, or use F1 |
| Fraction multipliers | "nice" percentages (Block 5 table) | +25% then −20% → 5/4 × 4/5 = 1 → no change | awkward percentages (7%, 13%): use F2 instead |
| Start at 100 | the answer is a % | WE3 | the answer is an amount with another base: scale at the end |
| Back-solve from options | "find the original" | after +20%, −10% the price is 540: try 500 → 500 × 1.08 = 540 ✓ | options not ordered or not numeric |
| Estimation bound | eliminating options | +a, −b ⇒ net is a bit **less** than a − b; +a, +b ⇒ a bit **more** than a + b | when $ab/100$ is large (e.g. ±50%): compute exactly |
| Skip rule | timed tests | no multiplier chain written after 45 s → mark and move on ⚠ | |

#### Block 9. Common traps (each linked to a `mistake_code`)

| Code | Trap | Wrong vs right |
|---|---|---|
| `pct.add_successive` | adding percentages | +10, +20 = "30%" ✗ → 32% ✓ |
| `pct.symmetric_cancel` | "+x then −x cancels" | ±20% = "0" ✗ → −4% ✓ |
| `pct.reverse_same_pct` | undoing +25% with −25% | ✗ → −20% ✓ |
| `pct.wrong_base` | dividing by the wrong base | reverse of +25% as 25/75 ✗ → 25/125 ✓ |
| `pct.level_vs_change` | answering the new level instead of the change | "80%" ✗ → "20% cut" ✓ |
| `pct.reverse_by_subtracting` | finding the original by subtracting the net % from the final | 540 − 8% of 540 = 496.8 ✗ → 540 ÷ 1.08 = 500 ✓ |
| `pct.points_vs_percent` | percentage points read as percent | 8% → 10% is "2%" ✗ → 25% rise (2 points) ✓ |
| `pct.merge_discounts` | treating successive discounts as one sum | 10% + 5% = 15% ✗ → 14.5% ✓ |

#### Block 10. Past exam questions on this subtopic

Questions currently tagged in the held data (stems are rendered from the bank, not reproduced here). The list is grouped by year, newest first, and each item carries its provenance badge.

| Question | Track · year | Author difficulty | Stats (from attempts) |
|---|---|---|---|
| `mba-2014-nov-s2-q45` | MBA 2014 | easy | % correct · median time when n ≥ 20 |
| `mba-2012-dec-s2-q34`, `-q37` | MBA 2012 (Dec) | easy, medium | — |
| `mba-2012-june-s2-q34` | MBA 2012 (June) | medium | — |
| `mba-2010-2011-s1-q2` | MBA 2010 | easy | — |
| `mba-2004-2005-s1-q3`, `-q11` | MBA 2004 | medium, easy | — |
| `mba-2000-2001-s1-q9` | MBA 2000 | easy | — |
| `bba-2016-2017-s2-q10` | BBA 2016 | easy | — |
| `bba-2015-2016-s2-q12`, `-q25` | BBA 2015 | medium, easy | — |
| `bba-2013-2014-s1-q24` | BBA 2013 | easy | — |
| `bba-2010-2011-s1-q9` | BBA 2010 | easy | — |
| `bba-2009-2010-s1-q29` | BBA 2009 | easy | — |
| `bba-2007-2008-s1-q2` | BBA 2007 | easy | — |

#### Block 11. Practice set

**Selection rule:**
- 10 items. Start at the learner's ability minus 0.5 logits; after each answer, target $p\approx0.7$.
- At least 3 different patterns.
- At least 2 items from template variants.
- 1 interleaved item from an earlier mastered subtopic.
- Timed mode: 75 s per item ⚠. Untimed mode: instant feedback with the hint ladder.

**Original items (answers verified):**

| # | Item | Answer | Distractors (code) |
|---|---|---|---|
| P1 | A price rises 30% and then falls 30%. Net change? | −9% | 0% (`pct.symmetric_cancel`), +9% (sign), −6% (guess) |
| P2 | Two successive discounts of 25% and 20% equal a single discount of? | 40% | 45% (`pct.add_successive`), 50%, 35% |
| P3 | After a 20% increase and then a 10% decrease, a price is Tk 540. What was the original price? | Tk 500 | 496.80 (`pct.reverse_by_subtracting`), 450 (undid only +20%), 600 (undid only −10%) |
| P4 | Each side of a square is increased by 10%. The area increases by? | 21% | 20% (`pct.add_successive`), 10%, 11% |
| P5 | The price of oil falls by 20%. By what % can a family increase consumption, keeping spending the same? | 25% | 20% (`pct.reverse_same_pct`), 16⅔% (`pct.wrong_base`) |
| P6 | A population of 100,000 grows 5% a year for 2 years. Population? | 110,250 | 110,000 (simple, not compound) |
| P7 | A machine loses 10% of its value each year. After 2 years it is worth Tk 81,000. Original value? | Tk 100,000 | 97,200 (`pct.reverse_by_subtracting`: 81,000 × 1.2), 99,000 |
| P8 | A shop raises its price by 10% and sells 10% fewer units. Revenue change? | −1% | 0% (`pct.symmetric_cancel`) |
| P9 | A price is raised by x% and then lowered by x%. The net loss is 1%. Find x. | 10 | 1, 1/10, 100 |
| P10 | Three successive 10% increases. Net? | 33.1% | 30%, 33% |

**Template behind P1/P2-type variants** (used for practice only; never labelled as a past paper):

```yaml
id: tpl.pct.successive_two
pattern: successive-pct-net
params:
  P0: {range: [200, 2000], step: 50}
  a:  {choice: [5, 10, 15, 20, 25, 30, 40, 50]}
  b:  {choice: [-50, -40, -30, -25, -20, -15, -10, -5, 5, 10, 20, 25]}
constraints:
  - "P0*(100+a)*(100+b) % 10000 == 0"        # integer final price
  - "a + b != 0 or rand() < 0.2"              # keep the ±x special case rare
stem_en: "The price of an item is Tk {P0}. It is changed by {a:+}% and then by {b:+}% of the new price. What is the final price?"
answer_expr: "P0*(1+Rational(a,100))*(1+Rational(b,100))"
distractors:
  pct.add_successive:   "P0*(1+Rational(a+b,100))"
  pct.drop_step:        "P0*(1+Rational(b,100))"
  pct.sign_flip:        "P0*(1+Rational(a,100))*(1-Rational(b,100))"
  pct.ab_sign_wrong:    "P0*(1+Rational(a+b-a*b/100,100))"
checks: [distinct_values, all_positive, exactly_one_equals_answer]
difficulty_prior: "1 + (abs(a)>=25) + (abs(b)>=25) + (a*b<0)"
target_time_s: 50
```

#### Block 12. Exit quiz (5 items, no hints, target time × 1.2)

| # | Item | Answer |
|---|---|---|
| E1 | +25% then −20%: net change? | 0% |
| E2 | Single discount equal to successive discounts of 10% and 10%? | 19% |
| E3 | Petrol price rises 60%. To keep spending the same, cut consumption by? | 37.5% |
| E4 | A number is increased by 50% and the result is decreased by 50%. Net? | −25% |
| E5 | A box's length and width each increase by 10% and its height decreases by 20%. Volume change? | −3.2% (1.1 × 1.1 × 0.8 = 0.968) |

**Mastery update:** each item updates the concept abilities (§5.2). Pass (≥ 4/5 with median time ≤ 1.25 × target) → status `provisional`. A correct spaced review ≥ 3 days later → `mastered`.

**MBA "DS corner"** (shown to MBA learners in Block 11):

> **DS1.** The price of a shirt was raised by x% and the new price was then reduced by y%. Is the final price higher than the original price?
> (1) x = 20  (2) x > y
> - (1) alone: y is unknown → not sufficient.
> - (2) alone: x = 20, y = 10 gives 1.2 × 0.9 = 1.08 (yes), while x = 20, y = 19 gives 1.2 × 0.81 = 0.972 (no) → not sufficient.
> - Together: the same two cases both satisfy x = 20 and x > y → not sufficient.
>
> **Answer E.** Trap: "the bigger increase wins" (B/C).
>
> **DS2.** By what percent did the price of rice change from January to March?
> (1) It rose 20% from January to February and fell 20% from February to March.
> (2) The March price was Tk 96 per kg.
> - (1) alone: net = −4% → sufficient.
> - (2) alone: there is no January price → not sufficient.
>
> **Answer A.** Trap: C ("I need an actual price").

#### Block 13. One-page summary and flashcards

**Summary:**
- (1) Each % acts on the current value → multiply multipliers.
- (2) For two changes: $a+b+ab/100$.
- (3) ±x% → −x²/100%.
- (4) Undo +x% with −100x/(100+x)%.
- (5) Constant spending: consumption changes inversely.
- (6) Successive discounts are smaller than their sum.
- (7) To find the original, **divide** by the multiplier; never subtract.
- (8) Percentage points ≠ percent.

**Flashcards (added to spaced review):**

| Front | Back |
|---|---|
| +a% then +b%: net? | $a+b+\frac{ab}{100}$ (use −b for a decrease) |
| +x% then −x%? | always a loss of $x^2/100$ % |
| What undoes +25%? | −20% (+1/n is undone by −1/(n+1)) |
| Price +r%, same spending: cut consumption by? | $\frac{100r}{100+r}$ % |
| Discounts 20% and 10% as one? | 28% |
| Square side +10%: area? | +21% |
| Find the original after changes | divide by the product of the multipliers |
| "successive" / "percentage point" | পরপর / শতাংশ বিন্দু (difference of two percentages) |

---

## 5. Learner model and personal study plan

### 5.1 Onboarding diagnostic

| Step | Design |
|---|---|
| Inputs | Track (default from `users.program`), exam date (default `users.target_date`), hours per week, preferred explanation language (`en` / `bn_mix`) |
| Term check | 10 English math terms → choose the meaning (Bangla options), 2 min. Score < 7 sets `language_support = high`: explanations default to `bn_mix`, and Math English lessons are added to week 1 |
| Math items (MVP: fixed) | 24 items, ~30 min, 2–3 per module, at the track's median exam difficulty, ordered so later items depend on earlier ones |
| Math items (v2: adaptive) | Up to 25 items, stopping early when uncertainty is low. Each next item maximises $\text{weight}(s)\times\text{Var}(\theta_s)\times I(\theta,b)$ over un-probed high-weight subtopics. **The DAG is used both ways:** a correct exam-level item raises the estimates of its prerequisite concepts (half the update); a wrong one triggers a probe of its weakest prerequisite next |
| Output | Initial θ and uncertainty per concept. Unprobed concepts inherit from their topic, then module, then global ability (hierarchical back-off, §5.2). A first priority list and week-1 plan; "Your top 5 marks-per-hour opportunities" |

### 5.2 Mastery model: hierarchical Elo (Rasch-compatible) with uncertainty

**Choice and why**

| Option | Verdict |
|---|---|
| BKT | Needs per-skill parameters fitted on lots of data; gives binary mastery that ignores item difficulty; handles multi-concept items poorly → rejected |
| Full IRT (2PL/3PL) | Needs a calibrated item bank and hundreds of responses per item; we start with almost none → too early. Kept as the v3 batch calibration |
| **Elo (online Rasch)** | Updates after every answer; learner ability and item difficulty calibrate together; robust with sparse data; the same scale as Rasch, so batch calibration can replace it later without changing the API → **chosen** |

**Model.** For learner $u$ and item $i$ tagged with concepts $c$ (weights $w_c$, summing to 1):

$$p_{ui}=\sigma\Big(\sum_c w_c\,\theta_{u,c}-b_i\Big),\qquad \sigma(z)=\frac{1}{1+e^{-z}}$$

After the attempt, with credit $s\in[0,1]$:

$$\theta_{u,c}\leftarrow\theta_{u,c}+K_{u,c}\,w_c\,(s-p_{ui}),\qquad K_{u,c}=\max\!\Big(0.15,\ \frac{0.6}{1+n_{u,c}/8}\Big)$$

$$b_i\leftarrow b_i-K_i\,(s-p_{ui}),\qquad K_i=\max\!\Big(0.02,\ \frac{0.3}{1+n_i/40}\Big)\ \ \text{(first, unhinted attempts only)}$$

- **Sparse data:** a new concept starts at its topic's θ (then module's, then global), with $n_{u,c}=0$, so K is large. Uncertainty is shown as $\text{Var}\approx 1/(1+n_{u,c})$ and drives diagnostic selection and the "we're not sure yet" UI.
- **Item difficulty prior:** $b_i$ starts at the author's difficulty (1–5 → −1.5 … +1.5). A nightly batch Rasch refit (joint MLE) replaces it once $n_i\ge 30$ (v2).
- **Patterns** have their own θ (`skill_kind = pattern`), updated with the same rule. They answer "can you *recognise and do* this shape?"
- **Subtopic mastery** for display = the predicted P(correct) on an exam-median item, using the concept-weighted θ.
- **Speed (fluency):** $f_{u,c}$ = median of time/target over the last 10 correct attempts. **Exam-ready** = $P\ge0.8$ **and** $f\le1.2$. Speed is kept separate because the target is "solves correctly in about 60–90 s, or knows to skip".

**Credit $s$ (the hint ladder lowers it):**

| Help used | none | nudge | method | next step | full solution | skipped (timed) |
|---|---|---|---|---|---|---|
| Credit if correct | 1.0 | 0.85 | 0.65 | 0.4 | 0 (treated as wrong) | 0 |

**Mastery states:** `unseen → learning → provisional (exit quiz passed) → mastered (delayed review passed) → needs_review` (review overdue > 2× its interval, or 2 recent misses).

### 5.3 Mastery gates and interleaving
- **Gates are soft.** The next subtopic in the DAG is *recommended* only when its required prerequisite concepts reach P ≥ 0.6. The learner can override; the override is logged and a warning is shown.
- **Interleaving:** mixed-review sets draw from `provisional` and `mastered` subtopics, weighted by priority and time since last practice. They always include **"name the pattern"** items (pick the pattern, then solve). Blocked practice is used only inside a lesson.

### 5.4 Error log

Every miss gets an inferred `error_type`, which the learner confirms or changes with one tap on the review screen.

| Signal (checked in order) | Inferred type |
|---|---|
| Learner used tap-to-translate on a stem term, **or** the chosen option's mistake is `error_class = misread` | **misread wording** |
| Chosen distractor's `error_class = trap` | **fell for a trap** |
| Chosen distractor's `error_class = careless`, **or** time < 0.35 × target | **careless** |
| Timed out / skipped at the deadline, **or** wrong with time > 2 × target | **too slow** |
| Otherwise (including distractors with `error_class = concept`) and concept P < 0.6 | **concept gap** |

Effects:
- Concept gap → offer the weakest prerequisite's micro-lesson.
- Trap → re-show the matching Block 9 row.
- Careless → add to a "slow down" drill.
- Too slow → add to the speed drill (same pattern, timed).
- Misread → add the term or phrase to term flashcards.

The error log page groups misses by type × topic and shows the trend over time.

### 5.5 Spaced repetition
- **Cards:** formula/fact cards, term cards, pattern-cue cards ("what's the first move?") and **missed-question cards**.
- **MVP: Leitner,** 5 boxes with intervals 1, 3, 7, 16, 35 days. Correct → next box; wrong → box 1.
- **v3: FSRS** once ≥ 3 months of review logs exist.
- When a missed question comes back, the system **prefers a template variant** of the same structure over the identical item, so the learner cannot simply remember the answer.
- Daily review cap: 20 cards + 5 questions ⚠ (adjustable).

### 5.6 Plan generator

**Inputs:** exam date, track, hours per week, availability per day (optional), current mastery and priorities.

**Algorithm** (weekly, re-run nightly when triggered):

```
weeks_left = ceil((exam_date - today) / 7)
budget_w   = hours_per_week * 60 minutes
phase mix by weeks_left:
  > 6 weeks : 60% new learning · 25% mixed review · 15% timed sets
  3–6 weeks : 40% · 30% · 30%  (+1 full mock every 2 weeks)
  < 3 weeks : 15% · 35% · 50%  (+1 mock a week; new learning only if priority ≥ 0.10)
new learning:
  candidates = subtopics not mastered, track-relevant
  rank by Priority (§3.5), expand each into a bundle [unmet prereqs → subtopic] in topological order
  fill new-learning minutes greedily; split big lessons across days (≤ 40-minute blocks)
review: SRS due items + interleaved sets from provisional/mastered subtopics
timed: pattern-mixed sets at 75 s/item ⚠, then mocks (v3)
cut list: subtopics that don't fit before the exam, shown with their expected marks ("you can safely skip Clocks: ≈ 0.05 marks")
```

**Re-planning triggers:**
- The week's completed minutes are < 70% of planned.
- A mastery state changes.
- The exam date or hours change.
- Nightly, if anything was missed.

A re-plan keeps finished items, carries unfinished high-priority items forward, and drops the lowest-priority items into the cut list. It tells the learner plainly: "You're 2 h behind. We moved 'Pipes and cisterns' to the cut list to protect 'Ratio basics'."

**"Next best thing"** (study home) = the first unfinished item of today's plan. If there is none, it is the highest-priority bundle that fits in 20 minutes.

---

## 6. Content production pipeline

### 6.1 Admin CMS

| Editor | Key features |
|---|---|
| Taxonomy | Tree editor with drag-to-move; per-track relevance and prior weight; prerequisite-edge editor with live cycle check; rename/split/merge wizards that write lineage and fill the re-tag queue |
| Question | Structured fields (§2.2); live KaTeX preview (the same renderer as production); option list with a `mistake_code` picker; solutions per method × language side by side (`en` \| `bn_mix`); hint ladder; tag pickers with type-ahead; provenance panel; "Run checks" button |
| Lesson | 13 fixed blocks, each with a typed form; `en` / `bn_mix` tabs with a "missing bn_mix" indicator; embeds questions by ID; preview as a phone at 360 px |
| Figure tool | SVG geometry editor (points, segments, circles, labels, angle marks, grid) that exports clean SVG + PNG fallback + alt text; uploads are sanitised (scripts and external references stripped) |
| Glossary & phrases | Term editor with Bangla variants and transliteration; auto-link preview showing which published stems contain the term |
| Templates | Parameter schema, constraints, SymPy answer and distractor expressions; "Preview 20 variants" with every check result |
| Import | CSV/JSON upload → **dry run** (a diff of new/changed/unchanged rows, validation errors, duplicate candidates) → commit. Idempotent through deterministic IDs (`export_uuid`) and `hash` |
| Review queue | Items awaiting review, oldest first; side-by-side diff against the last published version; approve / request changes with a comment |
| Reports queue | Student reports grouped by item, with attempt stats (a sudden drop in % correct is flagged) |

### 6.2 Workflow and versioning

```
draft ──submit──▶ in_review ──approve──▶ approved ──publish──▶ published ──retire──▶ retired
   ▲                  │
   └──request changes─┘
```

- Every save writes a `content_revision(entity_type, entity_id, version, snapshot jsonb, author_id, created_at)`. A publish pins the revision.
- **Two-person rule:** the reviewer must be a different user from the author. Answer keys of **past-paper** items need **two** approvals.
- **Roles:** `author`, `reviewer`, `admin` in `study.staff_role`. The `users` table has no role column today, so this is a new table.
- **A published version never changes.** Edits create a new draft version; attempts keep pointing at the version they saw.
- Fixing an answer key triggers a **re-score job** for affected attempts, adjusts mastery, and notifies the affected learners ("We corrected Q… your score changed").

### 6.3 Machine checks (they block publish)

| Check | How |
|---|---|
| Answer correctness | `answer_expr` is evaluated with SymPy (exact rationals) and compared with the option marked correct (numeric options parsed; tolerance for decimals) |
| Exactly one correct option | Every option is evaluated; exactly one equals the answer, and no two options are equal |
| Distractor rationale | Each `mistake_code` with an expression reproduces its option's value |
| Worked-step arithmetic | Each `= ` step in worked and faded examples that is tagged `checkable` is evaluated |
| LaTeX validity | Server-side KaTeX render (§7.8) with `throwOnError`; any error blocks publish |
| Figure safety | SVG sanitiser; size ≤ 50 KB; alt text present |
| Language completeness | Warns (does not block) when `bn_mix` is missing for blocks 4–9 |
| Duplicate check | Similarity (§2.5) above 0.85 needs a confirmed relation |
| Answer-leak lint | Stems and hints must not contain the answer string |

### 6.4 AI-assisted drafting
- Uses the existing Gemini client (`services/gemini.py`), behind the `author` role and a per-day quota.
- AI may draft: worked-example text, `bn_mix` versions of `en` explanations, distractor ideas *with* mistake codes, hint ladders, and template stems.
- AI output **always lands as a draft** with `ai_assisted = true` in the revision. It must pass §6.3 and review by a person before it is published. AI never sets the answer: authors write `answer_expr`, and SymPy decides.

### 6.5 Parameterized templates
- The structure is shown in the sample lesson (Block 11).
- Generation runs in the worker. It instantiates seeds, enforces the constraints, computes the answer and mistake-based distractors with SymPy, deduplicates by value set, and stores the results as `question` rows with `source_type = generated_variant` and `(template_id, seed)`.
- Variants are generated in batches of ~50 per template, and 5 random samples per batch go to a reviewer.
- Variants are used in practice, reviews and diagnostics. **They never appear in the past-question explorer or Exam DNA, and are never labelled with a year.**

### 6.6 "This is wrong" reports
- **Report button** on every question, solution and lesson block. Reasons: wrong answer, typo, unclear, translation problem, other, plus a free text field. Rate-limited.
- **Auto-escalation:** ≥ 3 independent "wrong answer" reports, **or** first-try correct rate < 15% with n ≥ 30, flags the item. A flagged item is hidden from scored sessions until an admin triages it ⚠ (owner may prefer manual).
- **Triage outcomes:** fixed (new version and re-score), no change (a reply is sent to the reporters), or duplicate.

---

## 7. Backend

### 7.1 Placement
- **Schema:** all tables live in a new Postgres schema `study`; the existing `public.users` is referenced by FK.
- **Migrations:** Alembic `0008_study_schema` onward.
- **Code:** packages `app/study/{models,schemas,services,routes,jobs}` keep the module self-contained. Routers mount at `/api/v1/study` and `/api/v1/admin/study`.
- **Worker:** one new compose service, `worker` (same image, `python -m app.study.jobs.worker`). It polls `study.job` with `SELECT … FOR UPDATE SKIP LOCKED`. There is no Redis.

### 7.2 ER diagram

```mermaid
erDiagram
  USERS ||--o| LEARNER_PROFILE : has
  USERS ||--o{ STAFF_ROLE : has
  SUBJECT ||--o{ SYLLABUS_NODE : contains
  SYLLABUS_NODE ||--o{ SYLLABUS_NODE : parent_of
  SYLLABUS_NODE ||--o{ NODE_CLOSURE : ancestor
  SYLLABUS_NODE ||--o{ NODE_TRACK : weighted_for
  SYLLABUS_NODE ||--o{ NODE_SLUG_ALIAS : old_slugs
  SYLLABUS_NODE ||--o{ NODE_LINEAGE : evolves_into
  SYLLABUS_NODE ||--o{ CONCEPT_PREREQ : requires
  TAXONOMY_RELEASE ||--o{ TAXONOMY_CHANGE : records
  PATTERN }o--|| SYLLABUS_NODE : home_subtopic
  PATTERN ||--o{ PATTERN_CONCEPT : uses
  TERM ||--o{ TERM_NODE : relevant_to
  PHRASE }o--o| SYLLABUS_NODE : about
  EXAM_PAPER ||--o{ QUESTION_SOURCE : origin_of
  QUESTION ||--|| QUESTION_SOURCE : provenance
  QUESTION ||--o{ QUESTION_VERSION : versions
  QUESTION_VERSION ||--o{ QUESTION_OPTION : options
  QUESTION_VERSION ||--o{ SOLUTION : solutions
  QUESTION_VERSION ||--o{ HINT : hints
  QUESTION_OPTION }o--o| MISTAKE : produced_by
  QUESTION }o--|| SYLLABUS_NODE : primary_subtopic
  QUESTION ||--o{ QUESTION_TAG : secondary
  QUESTION ||--o{ QUESTION_CONCEPT : assesses
  QUESTION ||--o{ QUESTION_PATTERN : shaped_as
  QUESTION }o--o| STIMULUS : shares
  QUESTION }o--o| QUESTION_TEMPLATE : generated_from
  DUP_CLUSTER ||--o{ DUP_CLUSTER_MEMBER : groups
  LESSON }o--|| SYLLABUS_NODE : teaches
  LESSON ||--o{ LESSON_VERSION : versions
  LESSON_VERSION ||--o{ LESSON_BLOCK : blocks
  CARD }o--o| SYLLABUS_NODE : about
  CARD ||--o{ CARD_STATE : scheduled_for
  STUDY_SESSION ||--o{ SESSION_ITEM : contains
  SESSION_ITEM ||--o| ATTEMPT : answered_as
  ATTEMPT }o--|| QUESTION_VERSION : on
  LEARNING_EVENT }o--o| STUDY_SESSION : during
  MASTERY }o--|| LEARNER_PROFILE : of
  STUDY_PLAN ||--o{ PLAN_ITEM : schedules
  CONTENT_REVISION }o--|| USERS : authored_by
  CONTENT_REPORT }o--|| USERS : reported_by
```

### 7.3 Key tables, fields and indexes

| Table | Key fields | Indexes / constraints |
|---|---|---|
| `syllabus_node` | id, subject_id, parent_id, kind, slug, title_en, title_bn, status, study_only, est_learn_minutes, release_id | unique `(subject_id, slug) where status <> 'deprecated'`; btree `(parent_id)`, `(kind)` |
| `node_closure` | ancestor_id, descendant_id, depth | PK `(ancestor_id, descendant_id)`; btree `(descendant_id)` |
| `node_track` | node_id, track, relevance, prior_weight | PK `(node_id, track)` |
| `concept_prereq` | concept_id, requires_id, strength | PK both; btree `(requires_id)`; trigger rejects cycles |
| `node_slug_alias`, `node_lineage`, `taxonomy_release`, `taxonomy_change` | as in §1.5 | unique `node_slug_alias(slug)` |
| `pattern`, `pattern_concept`, `pattern_track` | §1.4 | unique `pattern(slug)` |
| `term`, `term_node`, `phrase` | §4.4 | trigram GIN on `en`, `bn`, `translit` |
| `exam_paper` | id, track, year, sitting_label, set_label, shift, expected_math_count, completeness (generated), notes | unique `(track, year, sitting_label, set_label)` |
| `question` | id, public_id, subject_id, format, tracks[], primary_subtopic_id, stimulus_id, status, difficulty_author, target_time_s, irt_b, irt_n, p_first_try, median_time_ms, current_version_id, template_id, seed | unique `public_id`; btree `(primary_subtopic_id, status)`; GIN `(tracks)` |
| `question_source` | question_id, source_type, exam_paper_id, number_in_paper, reconstruction_confidence, author_id, reviewer_id | btree `(exam_paper_id)`, `(source_type)` |
| `question_version` | id, question_id, version, stem_md, stem_html (pre-rendered), figure_id, answer_numeric, answer_tolerance, answer_expr, term_ids[], hash, published_at | unique `(question_id, version)` |
| `question_option` | version_id, label, body_md, body_html, is_correct, mistake_code, rationale_md | PK `(version_id, label)` |
| `solution`, `hint` | version_id, method/level, lang, body_md, body_html | btree `(version_id)` |
| `question_tag`, `question_concept`, `question_pattern` | joins | PK on both columns + reverse btree |
| `question_search` (denormalised, maintained on publish) | question_id, ancestor_node_ids[], pattern_ids[], concept_ids[], tracks[], year, paper_id, format, difficulty_band, source_type, confidence, tsv, signature | GIN on each array; GIN `(tsv)`; trigram GIN `(signature)`; btree `(year)` |
| `dup_cluster`, `dup_cluster_member` | relation, similarity | unique `(question_id)` per cluster |
| `question_template` | id, slug, pattern_id, params jsonb, constraints, stem_en, answer_expr, distractors jsonb, status | unique `slug` |
| `lesson`, `lesson_version`, `lesson_block` | lesson: node_id, current_version_id; block: type, order, visible_tracks[], content jsonb `{en, bn_mix}`, html jsonb | unique `lesson(node_id)` |
| `card`, `card_state` | card: kind, node_id, front/back `{en, bn_mix}`; state: user_id, card_id, box, due_at, reps, lapses | PK `(user_id, card_id)`; btree `(user_id, due_at)` |
| `learner_profile` | user_id, track, exam_date, hours_per_week, explain_lang, language_support, onboarding_state, pace | PK `user_id` |
| `mastery` | user_id, skill_kind (concept/pattern), skill_id, theta, n, fluency, state, last_practiced_at | PK `(user_id, skill_kind, skill_id)` |
| `study_session` | id, user_id, kind (diagnostic, prereq_check, practice, exit_quiz, mixed_review, timed_set, mock), config jsonb, started_at, deadline_at, submitted_at, score | btree `(user_id, started_at desc)` |
| `session_item` | session_id, position, question_version_id, served_at | PK `(session_id, position)` |
| `attempt` | id, user_id, session_id, position, question_version_id, chosen, numeric_answer, correct, time_ms, hints_used, answer_changes, credit, inferred_error, confirmed_error, first_try | btree `(user_id, created_at)`, `(question_version_id)`; partial `(user_id) where correct = false` |
| `learning_event` | id bigint, user_id, session_id, client_event_id uuid, type, payload jsonb, client_ts, server_ts | **range-partitioned by month on server_ts**; unique `(user_id, client_event_id)` per partition; BRIN `(server_ts)` |
| `study_plan`, `plan_item` | plan: user_id, version, inputs jsonb, generated_at; item: date, kind, node_id, est_minutes, status, priority | btree `(user_id, date)` |
| `content_revision`, `content_report`, `staff_role`, `job` | §6 | `job`: btree `(status, run_at)` |
| `dna_node_stat`, `mv_dna_paper_node` | §3.6 | unique `(track, node_id)` / `(paper_id, node_id)` for CONCURRENTLY |

### 7.4 API

Auth: **P** public · **O** optional user (public, personalised if signed in) · **U** signed-in · **$** premium entitlement ⚠ · **A/R/D** staff author / reviewer / admin. All lists use **cursor pagination** (`cursor`, `limit` ≤ 50) unless noted. All public content GETs send an `ETag`.

**Syllabus, lessons, language**

| Method | Path | Purpose | Auth | Filters |
|---|---|---|---|---|
| GET | `/study/syllabus` | Tree with per-track relevance (+ user progress when signed in) | O | `subject`, `track`, `depth` |
| GET | `/study/nodes/{slug}` | Node detail: children, prerequisites, patterns, Exam DNA summary; resolves old slugs (301 with the new slug) | O | `track` |
| GET | `/study/patterns` · `/study/patterns/{slug}` | Pattern list and detail with cue and linked concepts | O | `subject`, `track`, `format`, `node` |
| GET | `/study/lessons/{subtopic_slug}` | Lesson blocks (pre-rendered HTML); worked examples included; **exercise answers excluded** | O ($ for blocks 6–13 beyond free lessons ⚠) | `lang`, `track` |
| POST | `/study/lessons/{slug}/faded/{block_id}/check` | Check faded-example blanks | U | — |
| GET | `/study/formula-sheet` | Formula cards by topic | O | `track`, `node` |
| GET | `/study/glossary` · `/study/glossary/{slug}` | Terms, searchable in English, Bangla and transliteration | P | `q`, `node`, `letter` |
| GET | `/study/phrases` | Phrase bank | P | `node` |

**Questions, past papers, Exam DNA**

| Method | Path | Purpose | Auth | Filters |
|---|---|---|---|---|
| GET | `/study/past-questions` | Explorer list: stem preview, provenance badge, tags, user status; **no answers** | O (full list U) | `track`, `year_from`, `year_to`, `paper`, `module`, `topic`, `subtopic`, `pattern`, `concept`, `format`, `difficulty`, `confidence_min`, `recycled`, `status` (unattempted / wrong / correct / bookmarked), `q` (full text), `sort` (year / difficulty / pct_correct) |
| GET | `/study/past-questions/facets` | Counts per filter value for the current filter set | O | same |
| GET | `/study/papers` · `/study/papers/{id}` | Paper list with the coverage class; questions of a paper in order | O | `track`, `year` |
| GET | `/study/questions/{public_id}` | One question (public serializer) | O | — |
| POST | `/study/questions/{public_id}/check` | Stand-alone attempt from the explorer → correctness, solutions, stats; logs an attempt | U | — |
| POST | `/study/questions/{public_id}/reveal` | Gives up → solutions; logged as a full-solution attempt (credit 0) | U | — |
| POST | `/study/questions/{public_id}/hints/next` | Next hint level | U | — |
| GET | `/study/exam-dna/summary` | Module shares, coverage panel | P | `track` |
| GET | `/study/exam-dna/heatmap` | Year × node grid with cell values and quality class | U (subtopic and pattern level $) | `track`, `level`, `parent`, `year_from`, `year_to`, `metric` (count / share) |
| GET | `/study/exam-dna/nodes/{slug}` | Trend, interval, last seen, format mix, recycled list | U ($ below topic) | `track` |
| GET | `/study/exam-dna/coverage` | Data-quality table per paper | P | `track` |

**Sessions, learner, plan**

| Method | Path | Purpose | Auth | Notes |
|---|---|---|---|---|
| POST | `/study/sessions` | Create a session `{kind, nodes[], patterns[], count, timed, per_item_s}` → id, deadline, first items (public serializer) | U | `kind ∈ diagnostic, prereq_check, practice, exit_quiz, mixed_review, timed_set` |
| GET | `/study/sessions/{id}` | Session state (resume after a network drop) | U | |
| POST | `/study/sessions/{id}/next` | Next adaptive item | U | untimed / adaptive |
| PUT | `/study/sessions/{id}/items/{pos}/answer` | Autosave the current choice (timed) | U | idempotent; rejected after `deadline_at` + 10 s grace ⚠ |
| POST | `/study/sessions/{id}/items/{pos}/submit` | Submit one item (untimed) → result, solutions, mastery delta | U | |
| POST | `/study/sessions/{id}/items/{pos}/hints/next` | Hint ladder | U | lowers credit |
| POST | `/study/sessions/{id}/submit` | Finish (timed) → score, per-item results | U | server closes the session at the deadline even without this call |
| GET | `/study/sessions/{id}/review` | Per-item review: time, choice, solutions, inferred error | U | only after submit |
| PATCH | `/study/attempts/{id}` | Confirm or change `error_type` | U | |
| POST | `/study/events` | Batched learning events `{events:[{client_event_id, type, client_ts, …}]}` | U | idempotent; ≤ 200 per call |
| GET / PUT | `/study/me/profile` | Track, exam date, hours, language | U | PUT re-plans |
| GET | `/study/me/mastery` | Mastery by level, with uncertainty and fluency | U | `level`, `track`, `node` |
| GET | `/study/me/priorities` | Ranked subtopics with factor breakdown | U ($) | `track`, `limit` |
| GET | `/study/me/errors` | Error log | U | `error_type`, `node`, `from`, `to` |
| GET | `/study/me/reviews/due` · POST `/study/me/reviews/{card_id}` | Spaced review queue / grade a card | U | `limit` |
| GET | `/study/me/plan` · POST `/study/me/plan/regenerate` · PATCH `/study/me/plan/items/{id}` | Plan by week; manual re-plan; mark done or skipped | U ($ for the full plan ⚠) | `week` |
| GET | `/study/me/next` | "Next best thing" | U | |
| POST | `/study/reports` | Report content | U | rate-limited |
| GET | `/study/offline/manifest` | Lesson IDs, versions and sizes the learner has opened (for service-worker sync) | U | |

**Admin** (`/api/v1/admin/study/...`)

| Method | Path | Purpose | Auth |
|---|---|---|---|
| CRUD | `/nodes`, `/patterns`, `/terms`, `/phrases`, `/mistakes` | Taxonomy and language content | A (publish R) |
| POST | `/taxonomy/changes` · `/taxonomy/releases` | Rename / move / split / merge with lineage; publish a release | D |
| CRUD | `/questions` (+ `/versions`) | Question editor | A |
| POST | `/questions/{id}/check` | Run §6.3 checks | A |
| POST | `/questions/import?dry_run=true` | CSV/JSON bulk import | D |
| CRUD | `/lessons`, `/templates`, `/figures`, `/papers` | Editors; `expected_math_count` lives on papers | A / D |
| POST | `/templates/{id}/preview` · `/templates/{id}/generate` | Variant preview / batch generation (job) | A / R |
| POST | `/revisions/{id}/submit` · `/approve` · `/request-changes` · `/publish` | Workflow | A / R / R / R |
| GET | `/review-queue`, `/retag-queue`, `/reports`, `/dup-candidates` | Queues | R |
| POST | `/ai/draft` | AI-assisted draft (Gemini), with a quota | A |
| POST | `/analytics/refresh` | Force an Exam DNA refresh | D |

### 7.5 Answers never reach the client early
- **Two serializers per entity:** `QuestionPublic` (no `is_correct`, `answer_*`, solutions, hints or `mistake_code`) and `QuestionKeyed`. Routes that return content before submission may only import the public schema; a lint test enforces this. A contract test walks every public route and asserts that the forbidden keys are absent.
- **Timed sessions:**
  - The server sets `deadline_at` and the client timer is cosmetic.
  - Answers are autosaved on every selection, so a dropped connection loses nothing.
  - Late saves after the 10 s grace ⚠ are rejected.
  - Solutions are released only after the session is `submitted` or past its deadline.
- **Explorer:** solutions are returned only by `/check` or `/reveal`, and both log an attempt.
- **Faded examples:** blanks are checked server-side; the expected values stay on the server.
- **Spaced review:** flashcard backs are not secret (self-graded). Missed-question cards go through the question serializer.

### 7.6 Event log
- **Event types:**
  - `item_shown`, `answer_selected`, `answer_changed`
  - `hint_requested`, `term_lookup`, `solution_viewed`
  - `submitted`, `skipped`, `review_tagged`
  - `lesson_block_viewed` (with dwell ms), `card_graded`, `plan_item_done`, `app_offline_sync`
- **Client:** batches events in IndexedDB and flushes every 20 s, on page hide, or when it comes back online. `client_event_id` makes retries safe.
- **Server:** stores `server_ts` as the authority. `time_ms` on attempts is computed on the server from `item_shown` → `submitted`, with the client value kept for comparison.
- **Retention:** raw events are kept 24 months ⚠, with nightly roll-ups into `attempt` and analytics tables. Old monthly partitions are detached and archived.

### 7.7 Analytics, caching and search
- **Exam DNA:** §3.6 (materialized views + nightly stats + ETag).
- **Public content (syllabus, lessons, glossary, DNA summary):**
  - `Cache-Control: public, max-age=300, stale-while-revalidate=86400` with ETags.
  - Personalised overlays (progress, mastery) come from **separate** small `/me` calls, so content can be cached at the edge.
- **Search:**
  - Postgres full-text on `question_search.tsv` (stem + solution text, `simple` config, because math text does not benefit from stemming).
  - pg_trgm for fuzzy and near-duplicate matching.
  - Tag and year filters use the GIN array indexes.
  - Facet counts come from one grouped query over `question_search`.
  - At ~2–5k math questions this stays well under 50 ms. No external search engine is needed.

### 7.8 Performance on slow mobile networks and offline
- **Math is rendered on the server.**
  - Markdown + LaTeX → HTML is produced **at publish time** by a small internal Next.js route (`/internal/render`, using the same KaTeX version as the CMS preview). The result is stored in `*_html` columns.
  - Lesson and explorer pages are React Server Components that send ready HTML. The phone runs no KaTeX JavaScript; it loads only the KaTeX CSS and the woff2 fonts that are used (~30–60 KB, cached for a year).
  - The output is `htmlAndMathml`, so screen readers get MathML.
- **Payload budgets:**
  - Lesson page ≤ 80 KB gzipped of HTML, excluding fonts.
  - One practice item ≤ 6 KB.
  - Figures are inline SVG ≤ 50 KB, with PNG only as a fallback.
  - Images use lazy loading.
- **Prefetch:** the next 3 practice items are prefetched in untimed mode. In timed sets **the whole set's public payload** is loaded at the start, so a network drop mid-test only delays autosave.
- **Offline:**
  - A service worker caches every lesson the learner opens (HTML + figures), the formula sheet, the glossary and the due flashcards (stale-while-revalidate, versioned by lesson version).
  - The offline manifest drops lessons that have new versions.
  - Practice needs the network (answers stay on the server), but events and flashcard grades queue offline and sync later.
  - An "Available offline" toggle per lesson, plus a storage meter.
- **Server:** response compression via nginx gzip (Brotli ⚠ if the image supports it); HTTP keep-alive is already set; heavy endpoints are paginated.

### 7.9 Seed and migration strategy
1. **Taxonomy v1:** a YAML file under `backend/app/study/seed/math_taxonomy.yaml` (nodes, track relevance, prerequisites, patterns, mistakes, glossary starter), loaded by `python -m app.study.cli seed-taxonomy`. Loading is idempotent by slug, and UUIDs come from `export_uuid("node", slug)`. After launch the **CMS is the source of truth**. A nightly job exports a JSON snapshot for backup and diffing.
2. **Past questions:** `python -m app.study.cli import-export --path export/ --mapping seed/old_to_new_subtopics.csv`.
   - The mapping file maps each of the existing math subtopic slugs to a new subtopic (1:1, or 1:n with "needs decision").
   - 1:1 rows are imported as tagged. 1:n rows land in the **re-tag queue**.
   - Solutions (`en`, `bn_mix`) are imported as `standard` method drafts and need review before they count as "reviewed".
   - Concepts and patterns start empty and are filled by the re-tag pass (§9.2).
   - `exam_paper.expected_math_count` is left null ⚠ until the owner provides it.
3. **Coexistence:** the old content and practice tables stay untouched. The new module ships behind a feature flag (`STUDY_MODULE_ENABLED`) and is first enabled for staff. Once the new explorer replaces the old one, the old routes redirect and their tables are dropped in a later migration.
4. **Content migrations:** later content changes go through the CMS (not Alembic). Alembic is for schema only. Taxonomy releases are data and carry their own lineage.
5. **Tests:**
   - Seed and import are tested against a fixture subset of `export/`.
   - A contract test checks that answers do not leak (§7.5).
   - Property tests run the Elo update and the priority formula.
   - SymPy checks run on every published item in CI.

---

## 8. Frontend

**Routes** live under the existing `[locale]` App Router:

| Route | Screen |
|---|---|
| `/study` | Study home |
| `/study/[module]/[topic]` | Topic page |
| `/study/learn/[subtopic]` | Lesson reader |
| `/study/past-questions` | Past-question explorer |
| `/study/exam-dna` | Exam DNA dashboard |
| `/study/session/[id]` | Practice session |
| `/study/session/[id]/review` | Review screen |
| `/study/progress` | My progress |
| `/study/formulas` | Formula sheet |
| `/study/flashcards` | Flashcard review |
| `/study/glossary` | Math glossary (পরিভাষা) |
| `/admin/study/...` | Admin CMS |

**Shared components** (all numbers in the wireframes below are illustrative):

| Component | What it does |
|---|---|
| `MathHtml` | Renders the pre-rendered KaTeX HTML |
| `TermText` | Dotted underlines and a bottom sheet for glossary terms |
| `LangToggle` | EN ⇄ বাংলা-মিশ্র |
| `ProvenanceBadge` | Source and confidence label |
| `TrackBadge` | BBA / MBA |
| `MasteryRing` | Mastery level |
| `PriorityChip` | Priority with its factor tooltip |
| `QuestionCard` | Question display |
| `OptionList` | Answer options; 48 px tap targets |
| `HintLadder` | Step-by-step hints |
| `TimerBar` | Countdown, with `aria-live="polite"` every minute |
| `Heatmap` | Year × topic grid |
| `FilterSheet` | Filters as a bottom sheet on mobile |
| `OfflineBadge` | Shows a lesson is available offline |

### 8.1 Study home

```
┌──────────────────────────────┐
│ IBA Winners · Study    [MBA▾]│
│ 38 days to exam · 6 h/week   │
├──────────────────────────────┤
│ ▶ NEXT BEST THING            │
│  Successive % change  ~35 min│
│  High exam weight · you 40%  │
│  [ Start lesson ]            │
├──────────────────────────────┤
│ TODAY (52 min)               │
│ ☐ Lesson: Successive %  35m  │
│ ☐ Review: 12 cards       8m  │
│ ☐ Mixed set: 5 Qs        9m  │
├──────────────────────────────┤
│ SYLLABUS MAP                 │
│ Percent & Commerce ▓▓▓░░ 58% │
│ Algebra            ▓▓░░░ 31% │
│ Geometry           ▓░░░░ 18% │
│ Data Sufficiency   ░░░░░  0% │
│ … [See all modules]          │
├──────────────────────────────┤
│ পরিভাষা: 3 new words today → │
└──────────────────────────────┘
```

- **Data:** `GET /study/me/next`, `/study/me/plan?week=current`, `/study/syllabus?track=…` (+ progress), `/study/me/reviews/due?limit=0` (count).
- **Components:** `NextBestCard`, `PlanList`, `ModuleProgressList`, `GlossaryNudge`.

### 8.2 Topic page and subtopic list

```
┌──────────────────────────────┐
│ ← Percentages     BBA● MBA●  │
│ ≈1.9 Qs/paper · stable ⓘ     │
├──────────────────────────────┤
│ Percent basics     ◉ mastered│
│ Percent change     ◐ 62%     │
│ Successive change  ○ new  ★  │
│   prereq: Percent change ✓   │
│ Base switching     ○ new     │
│ Applications       ○ new     │
├──────────────────────────────┤
│ Patterns in this topic (7) → │
│ Past questions (45) →        │
└──────────────────────────────┘
```

- **Data:** `GET /study/nodes/{topic}?track=` (children, DNA summary), `/study/me/mastery?node=`.
- ★ marks the top-priority subtopic.

### 8.3 Lesson reader

```
┌──────────────────────────────┐
│ ← Successive % change  [EN|বা]│
│ ●●●○○○○○○○○○○  block 4/13    │
├──────────────────────────────┤
│ Core concept                 │
│ Every change acts on the     │
│ value at that moment.        │
│  100 ─+10─▶ 110 ─+11─▶ 121   │
│  V = V₀(1+r₁/100)(1+r₂/100)  │
│  ⟷ (long math scrolls        │
│     sideways, never shrinks) │
│ Check: +20% then +30% = ?    │
│ [ 50% ] [ 56% ] [ 60% ]      │
├──────────────────────────────┤
│ Worked example 3 (exam-level)│
│ A trader marks his goods ... │
│ ⏱ Try first (90 s) [Reveal ▸]│
│ Step 1 ▸  Step 2 ▸  Step 3 ▸ │
├──────────────────────────────┤
│ [⤓ Save offline]   [Next ▸]  │
└──────────────────────────────┘
```

- **Data:** `GET /study/lessons/{slug}?lang=&track=` (cached by the service worker); faded checks via POST; past items and practice via the session API.
- **Components:** `BlockNav`, `WorkedExample` (try-first timer, step reveal), `FadedExample`, `FormulaCard`, `TrapList`, `KeyTerms`.

### 8.4 Past-question explorer

```
┌──────────────────────────────┐
│ Past questions        [⚲ q ] │
│ [MBA▾][2015–2025▾][Topic▾]   │
│ [Pattern▾][Difficulty▾][More]│
│ 112 results · sort: newest ▾ │
├──────────────────────────────┤
│ MBA Dec 2016 · Q34  ◐medium  │
│ Reconstructed · high conf.   │
│ The price of an article is...│
│ #successive-pct  ✓ solved    │
├──────────────────────────────┤
│ MBA Nov 2014 · Q45  ○easy    │
│ Repeated in 2012 ↺           │
│ …                            │
└──────────────────────────────┘
 Tap → full question → choose → [Check] → solutions (methods × EN/বা)
```

- **Data:** `GET /study/past-questions?…` (cursor) + `/facets`; `POST /questions/{id}/check|reveal|hints/next`.
- Filters are kept in the URL query (shareable, back-button safe) and shown in a bottom sheet on mobile.

### 8.5 Exam DNA dashboard

```
┌──────────────────────────────┐
│ Exam DNA   [BBA|MBA|Both]    │
│ Coverage: 14 papers · 2 part.│
├──────────────────────────────┤
│ Share by module (all years)  │
│ Algebra        ████████ 27%  │
│ Percent&Comm.  ██████   19%  │
│ Geometry       █████    17%  │
├──────────────────────────────┤
│ Heatmap  level:[Topic▾]      │
│        05 07 09 11 13 15 17 19│
│ Pct    ▓▓ ▒▒ ▓▓ ▒▒ ▓▓ ▓▓ ▒▒ ▓▓│
│ Ratio  ▒▒ ▓▓ ░░ ▒▒ ▒▒ ▓▓ ░░ ▒▒│
│ Ineq.  ░░ ▒▒ ▓▓ ▓▓ ▓▓ ▓▓ ▓▓ ██│
│ (cells show counts; ▧ = partial│
│  paper; tap a cell → questions)│
├──────────────────────────────┤
│ Inequalities ↗ rising        │
│ "5 recent papers, 138 Qs; one│
│  question more or fewer per  │
│  paper can be chance."       │
│ Last seen 2019 · 3 repeats   │
└──────────────────────────────┘
```

- **Data:** `/study/exam-dna/summary|heatmap|nodes/{slug}|coverage`.
- **Accessibility:** single-hue sequential colour scale with numbers in every cell (not colour alone); a table view toggle; hatching for partial papers. The heatmap scrolls horizontally with a sticky first column.

### 8.6 Practice session (timed or untimed)

```
┌──────────────────────────────┐
│ Mixed set 3/10   ⏱ 0:52 ▓▓▓░ │
├──────────────────────────────┤
│ After a 20% increase and then│
│ a 10% decrease, a price is   │
│ Tk 540. The original price…  │
│  (dotted = tap for বাংলা)    │
│ ( ) Tk 450                   │
│ ( ) Tk 496.80                │
│ (•) Tk 500                   │
│ ( ) Tk 600                   │
│ [💡 Hint 1/4]  [Skip] [Next ▸]│
├──────────────────────────────┤
│ untimed: [Check] → instant   │
│ feedback + "why others wrong"│
└──────────────────────────────┘
```

- **Data:** `POST /study/sessions`, `PUT …/answer` (autosave), `POST …/submit`, `POST …/hints/next`, `POST /study/events`.
- **Behaviour:** timed mode hides hints. The flag-for-review toggle is a large button. The session survives reloads through `GET /sessions/{id}`.

### 8.7 Review screen

```
┌──────────────────────────────┐
│ Set review   7/10 · 9m 40s   │
│ Too slow: 1 · Trap: 1 · ?: 1 │
├──────────────────────────────┤
│ Q4 ✗  you: 30%  ans: 32%     │
│ ⏱ 41 s (target 50)           │
│ We think: fell for a trap ▾  │
│ [concept][careless][slow]    │
│ [trap✓][misread]             │
│ ▸ Standard  ▸ Shortcut  [EN|বা]│
│ ▸ Why 30% is wrong           │
│ [Add to review] [Ask tutor]  │
├──────────────────────────────┤
│ Q7 ✓ but slow  ⏱ 112 s (75)  │
└──────────────────────────────┘
```

- **Data:** `GET /study/sessions/{id}/review`, `PATCH /study/attempts/{id}`. "Ask tutor" reuses the existing AI tutor.

### 8.8 My progress

```
┌──────────────────────────────┐
│ My progress   Exam-ready 34% │
├──────────────────────────────┤
│ Mastery by topic   [accuracy|speed]│
│ Percentages   ▓▓▓▓░  0.81 · 1.1×│
│ Inequalities  ▓▓░░░  0.52 · 1.6×│
├──────────────────────────────┤
│ Error log (30 days)          │
│ concept 9 · trap 6 · slow 5  │
│ careless 4 · misread 3       │
│ Top trap: pct.add_successive │
├──────────────────────────────┤
│ Revision queue: 18 due today │
│ Priorities: top 5 (why?) →   │
└──────────────────────────────┘
```

- **Data:** `/study/me/mastery`, `/me/errors`, `/me/reviews/due`, `/me/priorities`.

### 8.9 Formula sheet and flashcards

```
 Formula sheet [Topic▾][Track▾]   Flashcards  12 due
 ┌────────────────────────────┐   ┌──────────────────────┐
 │ Successive % (two changes) │   │ +x% then −x% ?       │
 │ a + b + ab/100             │   │                      │
 │ Holds: 2 changes, signs in │   │      [ Show ]        │
 │ e.g. +10,+20 → 32%         │   ├──────────────────────┤
 │ [★ add to cards]           │   │ loss of x²/100 %     │
 └────────────────────────────┘   │ [Again][Hard][Good]  │
                                  └──────────────────────┘
```

- **Data:** `/study/formula-sheet`, `/study/me/reviews/due`, `POST /me/reviews/{card}`. Both are cached for offline use.

### 8.10 Math glossary (পরিভাষা)

```
┌──────────────────────────────┐
│ পরিভাষা · Math terms [⚲ lcm] │
│ [All][Arithmetic][Algebra]   │
│ [Geometry][Counting][My words]│
├──────────────────────────────┤
│ LCM            লসাগু          │
│ least common multiple        │
│ e.g. LCM(6, 8) = 24          │
│ [+ card]          used in 14 Qs│
├──────────────────────────────┤
│ Phrase bank: "is 20% more    │
│ than B" → A = 1.2B (base = B)│
└──────────────────────────────┘
```

- **Data:** `/study/glossary`, `/study/phrases`. "My words" shows terms the learner looked up (from `term_lookup` events).

### 8.11 Admin CMS screens

```
 Question editor (desktop)
 ┌──────────────── edit ────────────────┬──────── preview (360 px) ───────┐
 │ Stem (md+LaTeX) [_________________]  │ A trader marks his goods 40% …  │
 │ Figure [Open SVG tool]               │ (A) 25%  (B) 19%  (C) 19.7% …   │
 │ Options  A 25%  mistake:[add_succ ▾] │                                 │
 │          C 19.7% ✓                   │ Checks: ✓ answer ✓ unique       │
 │ answer_expr [140/100*90/100*…]       │         ✓ distractors ✓ LaTeX   │
 │ Solutions [standard|shortcut] [EN|বা]│         ⚠ bn_mix hint missing   │
 │ Tags: subtopic▾ concepts▾ patterns▾  │                                 │
 │ Provenance: original ▾  conf ▾       │ [Submit for review]             │
 └──────────────────────────────────────┴─────────────────────────────────┘
 Other screens: Taxonomy tree (drag, relevance per track, prereq graph view with cycle warnings),
 Lesson editor (13 block forms + phone preview), Review queue (diff + approve), Re-tag queue,
 Reports queue, Template preview (20 variants + check grid), Import (upload → dry-run diff → commit),
 Papers (expected counts, coverage class).
```

**Mobile-first and accessible:**
- 360 px baseline; tap targets ≥ 44–48 px.
- WCAG AA contrast; the existing light/dark themes.
- `prefers-reduced-motion` respected.
- Full keyboard paths; MathML for screen readers.
- Bangla text uses Hind Siliguri with line-height ≥ 1.6 for conjuncts.
- No hover-only interactions.
- Testing target: a low-end Android (2 GB RAM, Chrome) on a throttled 3G profile.

---

## 9. Delivery plan

### 9.1 Phases

| Phase | Scope | Deliberately cut | Acceptance criteria |
|---|---|---|---|
| **MVP** (~10 weeks ⚠, 2 engineers + 3 content authors ⚠) | Taxonomy v1 seeded (all modules, prerequisites, patterns, mistakes); import and **re-tag all 1,231 held math questions**; **32 lessons** (§9.2) in `en` + `bn_mix`; glossary ≥ 300 terms + 40 phrases; past-question explorer with full filters; practice (timed/untimed) with server-side grading, hint ladder, review screen and error tagging (rules + learner confirmation); Elo mastery; Exam DNA (shares, heatmap, coverage, last seen); fixed 24-item diagnostic + term check; simple plan generator (priority + prerequisites + weekly re-plan); Leitner flashcards; CMS (question, lesson, term editors, review workflow, SymPy checks, import with dry run); offline lesson reading | Templates/variants; adaptive diagnostic; trend labels (shown as "coming"); AI drafting; FSRS; mocks; automatic duplicate detection (manual linking only); full Bangla UI; DS versions for every topic (DS method lesson + 60 held DS questions only) | 100% of published items pass the §6.3 checks; 0 answer leaks in the contract test; lesson page ≤ 80 KB gz and first content < 2.5 s on throttled 3G; ≥ 95% of held math questions have a primary subtopic + ≥ 1 concept; **every pre-launch tester finishes the diagnostic → lesson → practice → review loop unaided**; ≥ 40 pilot learners, D7 retention ≥ 35% ⚠ |
| **v2** (+10–12 weeks) | All remaining core/secondary lessons (~90 more); templates (≥ 60) and variants; adaptive diagnostic; DS patterns for each core topic; trend labels with caveats; full error inference; AI-assisted drafting; report escalation; duplicate detection; plan re-planning with a cut list; calibrated difficulty (batch Rasch); premium gating ⚠ | Mocks; FSRS; English/Analytical | Template variants: < 1% reported errors per 1,000 served; trend labels shown only when the rules hold; adaptive diagnostic ≤ 25 items with predictive accuracy ≥ that of the fixed version |
| **v3** | Full mocks with predicted score bands; FSRS; English and Analytical modules (same schema); full `bn` UI locale ⚠; teacher/cohort dashboards; question-level discussion | — | English module live **with no schema migration of the core tables**; predicted vs actual mock score MAE ≤ 3 questions ⚠ |

### 9.2 Content plan

The MVP lesson list is ordered by **provisional weight** from the current export tags (BBA + MBA held counts) and is re-ranked after the re-tag pass:

| # | Subtopic | Held Qs (B/M, provisional) | | # | Subtopic | Held Qs |
|---|---|---|---|---|---|---|
| 1 | `translate-to-equation` (excess/shortage) | 19/32 | | 17 | `cost-selling-price` | 4/16 |
| 2 | `percent-basics` | 12/33 | | 18 | `compound-inequalities` | 5/6 |
| 3 | `unitary-method` | 19/23 | | 19 | `division-algorithm` | 10/12 |
| 4 | `range-max-min` | 15/22 | | 20 | `pythagoras` | 11/8 |
| 5 | `rectangles-squares` | 10/25 | | 21 | `man-days-wages` | 6/13 |
| 6 | `proportional-division` | 11/23 | | 22 | `dishonest-dealer` + `multi-item` | 5/12 |
| 7 | `odd-even` | 9/25 | | 23 | `signs-number-line` | 8/10 |
| 8 | `two-set-venn` | 9/23 | | 24 | `ratio-basics` | 3/13 |
| 9 | `work-rates` | 11/20 | | 25 | `successive-percentage-change` (sample) | 7/8 |
| 10 | `sdt-basics` | 7/23 | | 26 | `simplify-substitute` | 4/11 |
| 11 | `fraction-word-problems` | 8/21 | | 27 | `alligation` | 4/11 |
| 12 | `percent-change` | 9/19 | | 28 | `composite-shaded-areas` (incl. circles) | 7/15 |
| 13 | `powers-fractions-signs` | 8/19 | | 29 | `age-problems` | 10/15 |
| 14 | `linear-inequalities` | 8/19 | | 30 | `laws-of-exponents` | 1/11 |
| 15 | `mean-basics` | 10/15 | | 31 | **DS method** (`ds-answer-logic` … combined) | 0/60 |
| 16 | `isosceles-equilateral` | 8/17 | | 32 | **Math English** (`phrase-to-math` + vocabulary) | study-only |

**Per lesson:**
- 4 worked + 2–3 faded examples
- 8 traps
- 20 original practice items (MVP; v2 swaps half for template variants)
- 5 exit-quiz items
- 8 flashcards
- a `bn_mix` version of blocks 2–9 and 13

**Authoring effort (estimates ⚠):**

| Work | Unit effort | MVP total |
|---|---|---|
| Lesson (author + review) | 8 h + 2 h | 32 × 10 h = **320 h** |
| Original practice + exit items | 20 min + 5 min review | 32 × 25 × 25 min ≈ **330 h** |
| `bn_mix` versions | 2 h per lesson | **64 h** |
| Re-tag held questions (concepts + patterns + mistake codes for options) | 3 min + 20% second-pass sample | ≈ **75 h** |
| Glossary + phrases (author + Bangla review) | 3 min per term | ≈ **20 h** |
| **Total** | | **≈ 810 h** (≈ 3 authors × 8 weeks at ~34 h/week) |

v2 content: ~90 lessons × 10 h + 60 templates × 3 h ≈ 1,100 h.

### 9.3 Success metrics

| Metric | Definition | Target ⚠ |
|---|---|---|
| Mastery gain | Pre/post accuracy on matched held-out items per subtopic (diagnostic vs exit quiz + delayed review); effect size | ≥ +25 percentage points; d ≥ 0.6 |
| Speed gain | Median time/target on correct answers, weeks 1 vs 4 | ≤ 1.2× by week 4 |
| Practice → mock correlation | Pearson r between predicted P(correct) and mock score | r ≥ 0.6 (v3) |
| Retention | D1 / D7 / D30 active learners | 50% / 35% / 20% |
| Plan adherence | Completed ÷ planned minutes per week | ≥ 70% median |
| Error mix shift | Share of careless + trap errors, month 1 vs 2 | −30% relative |
| Content accuracy | Confirmed errors per 1,000 item views | < 0.5 |
| Conversion | Free → premium among learners who finish the diagnostic | owner sets ⚠ |

### 9.4 Risks and mitigations

| Risk | Mitigation |
|---|---|
| Wrong answers or math errors damage trust | SymPy gate; two-person review (two approvals for past-paper keys); report escalation; re-score + notify on fixes; public changelog per item |
| Scarce or partial past-paper data (MBA 2019–2025 partial) | Completeness classes; absence isn't evidence; coverage panel shown publicly; smoothing priors; a call for recollections with confidence scoring |
| Copyright of past papers | Reconstructed wording; original solutions; no coaching-book text; takedown process; legal review ⚠ |
| Content bottleneck | Template variants; AI drafting with checks; MVP limited to 32 highest-weight lessons; author style guide + checklists |
| Bangla quality inconsistent | `bn_mix` style guide with examples; one Bangla-medium reviewer signs off; learner "translation problem" reports |
| Scope creep (mocks, English, video) | Phase gates with acceptance criteria; anything new goes to v2/v3 unless it raises the MVP acceptance metrics |
| Low-end phone performance | Server-rendered math, budgets enforced in CI (bundle and page-weight checks), real-device test |
| Learner model mis-estimates early | Soft gates; uncertainty shown; learner overrides; batch recalibration in v2 |

---

## Decisions & trade-offs

| # | Decision | Options considered | Choice | Why |
|---|---|---|---|---|
| 1 | Track structure | separate BBA/MBA trees · one tree + track weights | **One tree + `node_track`** | No duplicates; analytics compare tracks directly |
| 2 | Tree storage | adjacency only · ltree · nested sets · adjacency + closure | **Adjacency + closure table** | Cheap roll-ups; easy moves; portable SQL |
| 3 | Node identity | slug as PK · UUID + slug aliases | **UUID + versioned aliases + lineage** | Renames/splits never break tags or history |
| 4 | Prerequisite granularity | subtopic edges · concept edges | **Concept edges; subtopic prerequisites derived** | One source of truth; precise send-back |
| 5 | DS placement | DS copy of every subtopic · DS method module + DS patterns | **Method module + `format=ds` patterns** | No parallel tree; Exam DNA stays per topic |
| 6 | Question content | mutable row · question + immutable versions | **Versions** | Fixes never rewrite attempt history |
| 7 | Incomplete years | include · exclude · weight | **Weight by completeness; absence counts only in complete papers** | Uses all evidence without inventing "not asked" |
| 8 | Priority | hand-tuned weights · expected marks per hour | **Expected marks/hour with negative-marking value and prerequisite bundles** | Optimal for a fixed time budget; explainable |
| 9 | Learner model | BKT · IRT · Elo | **Hierarchical Elo (Rasch scale); batch Rasch later** | Works with sparse data from day one |
| 10 | Speed | fold into mastery · separate score | **Separate fluency score** | The target is accuracy *and* time |
| 11 | Spaced review | Leitner · SM-2 · FSRS | **Leitner → FSRS (v3)** | Simple now; FSRS needs review logs |
| 12 | Analytics compute | on demand · nightly only · materialized view + debounced refresh | **Materialized view + debounced refresh + nightly stats; personal priority on demand** | Fresh within a minute after re-tags; cheap at this data size |
| 13 | Trend method | year-on-year delta · regression · Beta-binomial windows | **Beta-binomial windows + minimum-data rule** | Honest with few papers; gives a probability to caveat |
| 14 | Math rendering | client KaTeX · MathJax · server-rendered KaTeX | **Server-rendered at publish** | Fast on low-end Android; no client JS for math |
| 15 | Offline | full offline practice · offline reading + queued events | **Reading + flashcards offline; practice online** | Keeps answers on the server |
| 16 | Jobs | Celery/Redis · Postgres queue | **Postgres `SKIP LOCKED` worker** | No new infrastructure on the shared server |
| 17 | Search | Elasticsearch/Meilisearch · Postgres FTS + trigram | **Postgres** | Small corpus; one database to run |
| 18 | Schema placement | extend existing tables · new `study` schema | **New schema, feature-flagged, old tables retired later** | Ground rule (design fresh); safe rollout |
| 19 | Language | full Bangla translation · English stems + `bn_mix` explanations + glossary | **English stems + `bn_mix` + tap-to-translate + glossary** | Trains exam-English while removing the language barrier |
| 20 | AI use | generate questions freely · draft-only behind checks | **Draft-only; SymPy + review decide** | Accuracy is the product |
| 21 | Variants | label as "similar to 20XX" · practice-only label | **"Practice variant", never a year** | Honest provenance |
| 22 | Gates | hard locks · soft gates | **Soft gates + warnings** | Adults and short timelines; agency with guidance |
| 23 | Diagnostic | adaptive from day one · fixed first | **Fixed (MVP) → adaptive (v2)** | Needs calibrated items to adapt well |

---

## Open questions for the owner

Every ⚠ in this document, grouped:

**Exam facts**
1. Section structure and order of the current BBA and MBA tests; is math one section or spread across sections?
2. Number of math questions per paper by year (the `expected_math_count` denominator), especially MBA 2019–2025, where we hold only 9–25 math questions.
3. Time limits (total and per section); is the 60–90 s per item target (default 75 s) right?
4. Negative marking: does it exist, and how much per wrong answer (λ)? Does it differ between BBA and MBA or by year?
5. Number of options per MCQ (4 or 5) by year.
6. Is there a written / free-response math part (73 held items look like it), and how is it marked?
7. Does quantitative comparison appear in either test? Does Data Sufficiency ever appear in BBA? Does DI appear in BBA?
8. The exact DS answer-choice wording and order IBA uses.
9. Sectional cut-offs or pass marks (they affect the skip strategy).
10. Calculator policy for current years (held papers say no calculator).
11. Syllabus scope: are logarithms, trigonometry, clocks/calendars, installments, polynomial remainder theorem, graph transformations and circular races in or out?
12. Does IBA publish official papers at all? Mapping of BBA session labels (e.g. "2015-2016") to the sitting year.
13. Do MBA sittings have several sets or shifts per sitting?
14. Upcoming exam dates.

**Data, provenance and legal**

15. Confidence rubric thresholds (e.g. "≥ 2 independent recollections" = high): agree?
16. Legal position on publishing reconstructed past questions; the takedown process.
17. Should past-question stems be visible signed-out (SEO) or only signed-in?

**Language**

18. Who reviews Bangla terms against the NCTB textbooks, and which textbook edition is the reference?
19. Western (0–9) or Bangla (০–৯) digits in `bn_mix` explanations?
20. When (if ever) to launch the full Bangla UI locale?

**Product and pricing**

21. Which features are premium (full lesson blocks, subtopic-level Exam DNA, priorities, full plan)?
22. Automatic hiding of reported items before triage, or manual only?
23. Grace period for timed submissions (proposed 10 s).
24. Raw event retention (proposed 24 months).
25. Daily review caps (proposed 20 cards + 5 questions).

**Model tuning (to revisit with data)**

26. Recency half-life (6 years), smoothing α (30), target p (0.85), hint credits (1 / .85 / .65 / .4 / 0), mastery thresholds, skip-rule timing (45 s), Brotli at nginx.

**Delivery**

27. Team size and budget: is "2 engineers + 3 authors for ~10 weeks" realistic? Who are the reviewers? The lesson-time estimates (35 / 20 / 6 min) and the success-metric targets need owner sign-off.
