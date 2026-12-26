"use client";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpDown,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  FileText,
  Layers,
  Lock,
  RotateCcw,
  Search,
  Sparkles,
  Timer,
  X,
} from "lucide-react";
import { motion, MotionConfig } from "motion/react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getExamAttemptSummaries } from "@/lib/api/attempts";
import { listPracticeSessions } from "@/lib/api/practice";
import { useEntitlements } from "@/lib/entitlements";
import { formatMinutes, fmtScore } from "@/lib/format";
import { shortPaperLabel } from "@/lib/paper-sections";
import { useAppState, useAuthKnown } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import type { AttemptSummary, ExamSummary, PracticeSessionSummary, Program } from "@/types/api";
import {
  hasWritingSection,
  isPartialPaper,
  matchesPaperQuery,
  type SortOption,
  usePapersFilter,
} from "./use-papers-filter";

/** Question count per subject, in paper order (a paper often has several Language sections). */
function subjectTotals(exam: ExamSummary): { slug: string; count: number }[] {
  const totals = new Map<string, number>();
  for (const s of exam.sections) {
    totals.set(s.subjectSlug, (totals.get(s.subjectSlug) ?? 0) + s.questionCount);
  }
  return [...totals.entries()].map(([slug, count]) => ({ slug, count }));
}

function subjectColorVar(slug: string): string {
  switch (slug) {
    case "language":
      return "var(--chart-lang)";
    case "mathematics":
      return "var(--chart-math)";
    case "analytical":
      return "var(--chart-analytical)";
    case "writing":
      return "var(--chart-writing)";
    default:
      return "var(--chart-extra-1)";
  }
}

export function PapersBrowser({ exams }: { exams: ExamSummary[] }) {
  const t = useTranslations("papers");
  const ts = useTranslations("subjects");
  const user = useAppState((s) => s.user);
  const authKnown = useAuthKnown();
  const ent = useEntitlements();

  const {
    program,
    query,
    access,
    length,
    status,
    sort,
    hasActiveFilters,
    setProgram,
    setQuery,
    setAccess,
    setLength,
    setStatus,
    setSort,
    resetFilters,
  } = usePapersFilter();

  const [bestByExam, setBestByExam] = useState<Record<string, AttemptSummary>>({});
  const [activeByExam, setActiveByExam] = useState<Record<string, AttemptSummary>>({});
  const [activeAttempts, setActiveAttempts] = useState<AttemptSummary[]>([]);
  const [practiceBySlug, setPracticeBySlug] = useState<Record<string, PracticeSessionSummary>>({});
  const [summaryLoaded, setSummaryLoaded] = useState(false);

  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) {
      setBestByExam({});
      setActiveByExam({});
      setActiveAttempts([]);
      setPracticeBySlug({});
      setSummaryLoaded(false);
      return;
    }
    let cancelled = false;
    // Server-computed per paper; deduplicated with PapersSidebar.
    Promise.all([
      getExamAttemptSummaries().catch(() => []),
      listPracticeSessions().catch(() => []),
    ])
      .then(([rows, sessions]) => {
        if (cancelled) return;
        const best: Record<string, AttemptSummary> = {};
        const activeMap: Record<string, AttemptSummary> = {};
        const activeList: AttemptSummary[] = [];
        for (const r of rows) {
          if (r.best) best[r.examId] = r.best;
          if (r.active) {
            activeMap[r.examId] = r.active;
            activeList.push(r.active);
          }
        }
        activeList.sort((a, b) => b.startedAt.localeCompare(a.startedAt));

        const pMap: Record<string, PracticeSessionSummary> = {};
        for (const s of sessions) {
          if (s.scopeKey.startsWith("exam/")) {
            pMap[s.scopeKey.slice("exam/".length)] = s;
          }
        }

        setBestByExam(best);
        setActiveByExam(activeMap);
        setActiveAttempts(activeList);
        setPracticeBySlug(pMap);
      })
      .finally(() => {
        if (!cancelled) setSummaryLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const stats = useMemo(() => {
    const totalQuestions = exams.reduce((sum, e) => sum + e.questionCount, 0);
    const mbaCount = exams.filter((e) => e.program === "mba").length;
    const bbaCount = exams.filter((e) => e.program === "bba").length;
    const freeMba = exams.filter((e) => e.program === "mba" && e.access === "free").length;
    const freeBba = exams.filter((e) => e.program === "bba" && e.access === "free").length;
    const freeCount = freeMba + freeBba;
    const fullCount = exams.filter((e) => !isPartialPaper(e)).length;
    const partialCount = exams.length - fullCount;
    const years = exams.map((e) => e.year).filter((y): y is number => y !== null);
    const minYear = years.length ? Math.min(...years) : null;
    const maxYear = years.length ? Math.max(...years) : null;

    return {
      totalQuestions,
      mbaCount,
      bbaCount,
      freeMba,
      freeBba,
      freeCount,
      fullCount,
      partialCount,
      yearSpan: minYear && maxYear ? `${minYear}–${maxYear}` : "+1 / −0.25",
    };
  }, [exams]);

  const userProgressStats = useMemo(() => {
    const timedAttempted = Object.keys(bestByExam).length;
    const practicedExams = exams.filter((e) => (practiceBySlug[e.slug]?.answeredCount ?? 0) > 0);
    const touchedIds = new Set<string>([
      ...Object.keys(bestByExam),
      ...Object.keys(activeByExam),
      ...practicedExams.map((e) => e.id),
    ]);
    const accuracyVals = Object.values(bestByExam)
      .map((a) => a.accuracy)
      .filter((v): v is number => v !== null);
    const avgAccuracy =
      accuracyVals.length > 0
        ? Math.round(accuracyVals.reduce((a, b) => a + b, 0) / accuracyVals.length)
        : null;

    return {
      timedAttempted,
      practicedCount: practicedExams.length,
      touchedCount: touchedIds.size,
      avgAccuracy,
    };
  }, [exams, bestByExam, activeByExam, practiceBySlug]);

  const getPaperStatus = (exam: ExamSummary): "completed" | "in_progress" | "unstarted" => {
    const hasTimedBest = Boolean(bestByExam[exam.id]);
    const hasActiveTimed = Boolean(activeByExam[exam.id]);
    const practice = practiceBySlug[exam.slug];
    const practiceDone = practice?.answeredCount ?? 0;
    const practiceFinished = practiceDone > 0 && practiceDone >= exam.questionCount;

    if (hasActiveTimed) return "in_progress";
    if (hasTimedBest || practiceFinished) return "completed";
    if (practiceDone > 0) return "in_progress";
    return "unstarted";
  };

  const q = query.trim().toLowerCase();

  // Preserve original API chronological order index so "oldest" reverses accurately even within same year.
  const indexById = useMemo(() => {
    const map = new Map<string, number>();
    exams.forEach((e, i) => map.set(e.id, i));
    return map;
  }, [exams]);

  const filtered = useMemo(() => {
    const base = exams.filter((e) => {
      if (program !== "all" && e.program !== program) return false;
      if (!matchesPaperQuery(e, q)) return false;
      if (access === "free" && e.access !== "free") return false;
      if (length === "full" && isPartialPaper(e)) return false;
      if (length === "partial" && !isPartialPaper(e)) return false;
      if (userId && status !== "all" && getPaperStatus(e) !== status) return false;
      return true;
    });

    if (sort === "newest") return base;
    const copy = [...base];
    if (sort === "oldest") {
      copy.sort((a, b) => (indexById.get(b.id) ?? 0) - (indexById.get(a.id) ?? 0));
    } else if (sort === "most_questions") {
      copy.sort(
        (a, b) =>
          b.questionCount - a.questionCount ||
          (indexById.get(a.id) ?? 0) - (indexById.get(b.id) ?? 0),
      );
    }
    return copy;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exams, program, q, access, length, status, sort, userId, bestByExam, activeByExam, practiceBySlug, indexById]);

  // Prioritize the user's target program (e.g., BBA students see BBA first instead of scrolling past 30 MBA papers).
  const orderedPrograms: Program[] =
    program === "all"
      ? user?.program === "bba"
        ? ["bba", "mba"]
        : ["mba", "bba"]
      : [program];

  const counts = { all: exams.length, mba: stats.mbaCount, bba: stats.bbaCount };

  const subjectLabel = (slug: string) => {
    if (
      slug === "mathematics" ||
      slug === "language" ||
      slug === "analytical" ||
      slug === "writing"
    ) {
      return ts(slug);
    }
    return slug;
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="space-y-5 sm:space-y-6">
        {/* Archive KPI Telemetry Strip (compact on mobile so first paper sits above the fold) */}
        <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
          <Card className="p-3 sm:p-4">
            <dt className="text-[11px] font-semibold text-muted sm:text-xs">Past Papers</dt>
            <dd className="mt-0.5 text-xl font-bold tabular sm:mt-1 sm:text-2xl">
              {exams.length}
            </dd>
            <p className="mt-0.5 truncate text-[11px] text-muted tabular sm:text-xs">
              {stats.mbaCount} MBA · {stats.bbaCount} BBA
            </p>
          </Card>

          <Card className="p-3 sm:p-4">
            <dt className="text-[11px] font-semibold text-muted sm:text-xs">Real Questions</dt>
            <dd className="mt-0.5 text-xl font-bold tabular sm:mt-1 sm:text-2xl">
              {stats.totalQuestions.toLocaleString()}
            </dd>
            <p className="mt-0.5 truncate text-[11px] text-muted sm:text-xs">
              EN &amp; বাংলা solutions
            </p>
          </Card>

          <Card className="p-3 sm:p-4">
            <dt className="text-[11px] font-semibold text-muted sm:text-xs">
              {user || !authKnown ? "Your Coverage" : "Free Access"}
            </dt>
            <dd className="mt-0.5 text-xl font-bold tabular sm:mt-1 sm:text-2xl">
              {user
                ? summaryLoaded
                  ? `${userProgressStats.touchedCount}/${exams.length}`
                  : "…"
                : authKnown
                  ? stats.freeCount
                  : "…"}
            </dd>
            <p className="mt-0.5 truncate text-[11px] text-muted tabular sm:text-xs">
              {user
                ? summaryLoaded
                  ? `${userProgressStats.timedAttempted} timed · ${userProgressStats.practicedCount} practised`
                  : "Loading progress…"
                : authKnown
                  ? `${stats.freeMba} MBA · ${stats.freeBba} BBA free`
                  : "Loading progress…"}
            </p>
          </Card>

          <Card className="p-3 sm:p-4">
            <dt className="text-[11px] font-semibold text-muted sm:text-xs">
              {userProgressStats.avgAccuracy !== null ? "Avg Best Accuracy" : "Archive Span"}
            </dt>
            <dd className="mt-0.5 text-xl font-bold tabular sm:mt-1 sm:text-2xl">
              {userProgressStats.avgAccuracy !== null
                ? `${userProgressStats.avgAccuracy}%`
                : stats.yearSpan}
            </dd>
            <p className="mt-0.5 truncate text-[11px] text-muted tabular sm:text-xs">
              {userProgressStats.avgAccuracy !== null
                ? "Across timed attempts"
                : "+1 / −0.25 MCQ marking"}
            </p>
          </Card>
        </dl>

        {/* Active In-Progress Exam Banners (expired attempts are graded by the server) */}
        {activeAttempts.map((inProgress) => (
          <Card
            key={inProgress.id}
            className="flex flex-col justify-between gap-3 border-primary/35 bg-primary-tint/35 p-4 sm:flex-row sm:items-center sm:p-5"
          >
            <div className="min-w-0">
              <Badge tone="primary">In-progress timed exam</Badge>
              <h2 className="mt-1.5 truncate text-base font-bold sm:text-lg">
                {inProgress.title}
              </h2>
              <p className="mt-0.5 text-xs text-muted tabular">
                Question {inProgress.currentIndex + 1} of {inProgress.questionCount}
                {inProgress.expiresAt ? " · timer running" : ""}
              </p>
            </div>
            <Link
              href={`/test/${inProgress.id}`}
              className={buttonVariants({ size: "md", className: "w-full sm:h-9 sm:w-auto" })}
            >
              <Timer className="size-4" aria-hidden="true" /> Resume exam
            </Link>
          </Card>
        ))}

        {/* Sticky Filter, Facet & Sort Toolbar */}
        <div className="sticky top-16 z-20 -mx-4 space-y-2.5 border-y border-border/80 bg-background/95 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6 lg:mx-0 lg:rounded-2xl lg:border lg:bg-surface/95 lg:px-4 lg:py-3 lg:shadow-xs">
          {/* Row 1: Program Tabs + Search */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div
              role="group"
              aria-label={t("programs")}
              className="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1 sm:inline-flex sm:gap-1"
            >
              {(["all", "mba", "bba"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={program === p}
                  onClick={() => setProgram(p)}
                  className={cn(
                    "min-h-10 rounded-lg px-3 text-xs font-semibold transition-all sm:min-h-9",
                    program === p
                      ? "bg-surface text-foreground shadow-xs"
                      : "text-muted hover:text-foreground",
                  )}
                >
                  {p === "all" ? `All (${counts.all})` : `${p.toUpperCase()} (${counts[p]})`}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:max-w-xs">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                id="papers-filter"
                name="q"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search year, session, or full…"
                aria-label="Filter papers"
                className="h-11 w-full rounded-xl border border-border bg-surface pl-9 pr-10 text-base outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/25 sm:h-9 sm:pr-9 sm:text-sm [&::-webkit-search-cancel-button]:appearance-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear search"
                  className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-foreground sm:size-7"
                >
                  <X className="size-4 sm:size-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Row 2: Secondary Facet Pills + Sort */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
              {!ent.isPremium && (
                <button
                  type="button"
                  aria-pressed={access === "free"}
                  onClick={() => setAccess(access === "free" ? "all" : "free")}
                  className={cn(
                    "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors sm:min-h-8",
                    access === "free"
                      ? "border-success/40 bg-success-tint text-success"
                      : "border-border bg-surface text-muted hover:border-primary/40 hover:text-foreground",
                  )}
                >
                  <Sparkles className="size-3" aria-hidden="true" />
                  <span>Free only</span>
                  <span className="opacity-75 tabular">({stats.freeCount})</span>
                </button>
              )}

              <button
                type="button"
                aria-pressed={length === "full"}
                onClick={() => setLength(length === "full" ? "all" : "full")}
                className={cn(
                  "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors sm:min-h-8",
                  length === "full"
                    ? "border-primary/40 bg-primary-tint text-primary"
                    : "border-border bg-surface text-muted hover:border-primary/40 hover:text-foreground",
                )}
              >
                <Layers className="size-3" aria-hidden="true" />
                <span>Full-length</span>
                <span className="opacity-75 tabular">({stats.fullCount})</span>
              </button>

              {stats.partialCount > 0 && (
                <button
                  type="button"
                  aria-pressed={length === "partial"}
                  onClick={() => setLength(length === "partial" ? "all" : "partial")}
                  className={cn(
                    "inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors sm:min-h-8",
                    length === "partial"
                      ? "border-primary/40 bg-primary-tint text-primary"
                      : "border-border bg-surface text-muted hover:border-primary/40 hover:text-foreground",
                  )}
                >
                  <span>Recalled</span>
                  <span className="opacity-75 tabular">({stats.partialCount})</span>
                </button>
              )}

              {user && summaryLoaded && (
                <>
                  <span
                    aria-hidden="true"
                    className="mx-0.5 hidden h-4 w-px bg-border sm:inline-block"
                  />
                  {(
                    [
                      ["unstarted", "Not started"],
                      ["in_progress", "In progress"],
                      ["completed", "Completed"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      aria-pressed={status === val}
                      onClick={() => setStatus(status === val ? "all" : val)}
                      className={cn(
                        "inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border px-3 text-xs font-semibold transition-colors sm:min-h-8",
                        status === val
                          ? "border-secondary/40 bg-secondary-tint text-secondary"
                          : "border-border bg-surface text-muted hover:border-primary/40 hover:text-foreground",
                      )}
                    >
                      <span>{label}</span>
                    </button>
                  ))}
                </>
              )}
            </div>

            {/* Sort Selector */}
            <div className="flex shrink-0 items-center justify-between gap-2 sm:justify-end">
              <label
                htmlFor="papers-sort"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-muted sm:sr-only"
              >
                <ArrowUpDown className="size-3.5" aria-hidden="true" />
                <span>Sort</span>
              </label>
              <div className="flex items-center gap-1.5">
                <ArrowUpDown className="hidden size-3.5 text-muted sm:block" aria-hidden="true" />
                <select
                  id="papers-sort"
                  name="sort"
                  aria-label="Sort papers"
                  value={sort}
                  onChange={(e) => setSort(e.target.value as SortOption)}
                  className="h-9 rounded-lg border border-border bg-surface px-2.5 text-base font-medium text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 sm:h-8 sm:text-xs"
                >
                  <option value="newest">Newest first</option>
                  <option value="oldest">Oldest first</option>
                  <option value="most_questions">Most questions</option>
                </select>
              </div>
            </div>
          </div>

          {/* Live Filter Status Bar */}
          {hasActiveFilters && (
            <div
              aria-live="polite"
              className="flex items-center justify-between gap-2 border-t border-border/60 pt-2 text-xs text-muted"
            >
              <span className="tabular">
                Showing <strong className="text-foreground">{filtered.length}</strong> of{" "}
                {exams.length} papers
              </span>
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex min-h-8 items-center gap-1 rounded-md px-2 font-semibold text-primary hover:bg-primary-tint"
              >
                <RotateCcw className="size-3" aria-hidden="true" />
                Reset filters
              </button>
            </div>
          )}
        </div>

        {/* Papers Grid or Unified Empty State */}
        {filtered.length === 0 ? (
          <Card className="border-dashed p-8 text-center sm:p-10">
            <FileText className="mx-auto size-9 text-muted" aria-hidden="true" />
            <h2 className="mt-3 text-base font-bold">No matching past papers</h2>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted">
              None of the {exams.length} papers match your current search and filter combination.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={resetFilters}
              className="mt-4"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Reset all filters
            </Button>
          </Card>
        ) : (
          <div className="space-y-9">
            {orderedPrograms.map((p, groupIdx) => {
              const list = filtered.filter((e) => e.program === p);
              if (list.length === 0) return null;

              const otherProgram = orderedPrograms.find((other) => other !== p);
              const otherCount = otherProgram
                ? filtered.filter((e) => e.program === otherProgram).length
                : 0;

              return (
                <section key={p} id={p} aria-labelledby={`${p}-h`} className="scroll-mt-36">
                  <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-2.5">
                      <h2 id={`${p}-h`} className="text-lg font-bold sm:text-xl">
                        {t("programHeading", { program: p.toUpperCase() })}
                      </h2>
                      <span className="text-xs font-medium text-muted tabular">
                        {list.length} {list.length === 1 ? "paper" : "papers"}
                      </span>
                    </div>

                    {groupIdx === 0 && otherProgram && otherCount > 0 && (
                      <a
                        href={`#${otherProgram}`}
                        className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-xs font-semibold text-muted transition-colors hover:bg-primary-tint hover:text-primary"
                      >
                        <span>
                          Jump to {otherProgram.toUpperCase()} ({otherCount})
                        </span>
                        <ArrowDown className="size-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>

                  <div className="grid gap-3.5 md:grid-cols-2 sm:gap-4">
                    {list.map((exam, cardIdx) => {
                      const best = bestByExam[exam.id];
                      const activeAttempt = activeByExam[exam.id];
                      const practice = practiceBySlug[exam.slug];
                      const practiceDone = practice?.answeredCount ?? 0;
                      const partial = isPartialPaper(exam);
                      const hasWriting = hasWritingSection(exam);
                      const subjects = subjectTotals(exam);
                      const totalSubjectQs = Math.max(
                        subjects.reduce((sum, s) => sum + s.count, 0),
                        1,
                      );

                      return (
                        <motion.div
                          key={exam.id}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: 0.22,
                            delay: Math.min(cardIdx * 0.02, 0.18),
                            ease: [0.22, 1, 0.36, 1],
                          }}
                        >
                          <Card className="group relative isolate flex h-full flex-col justify-between p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/45 hover:shadow-sm focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-1 sm:p-5">
                            <div>
                              {/* Top Badge & User Status Row */}
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Badge tone="primary">{exam.programName}</Badge>
                                  {exam.access === "free" ? (
                                    <Badge tone="success">{t("free")}</Badge>
                                  ) : (
                                    <Badge tone="accent">
                                      <Lock className="size-3" aria-hidden="true" />
                                      {t("premium")}
                                    </Badge>
                                  )}
                                  {partial && (
                                    <Badge
                                      tone="neutral"
                                      title="Partial student-recalled question set (<50 questions)"
                                    >
                                      Recalled
                                    </Badge>
                                  )}
                                </div>

                                {activeAttempt ? (
                                  <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-tint px-2 py-0.5 text-[11px] font-bold text-primary tabular">
                                    <span
                                      className="size-1.5 rounded-full bg-primary"
                                      aria-hidden="true"
                                    />
                                    Q{activeAttempt.currentIndex + 1}/{activeAttempt.questionCount}
                                  </span>
                                ) : best && best.scoreTotal !== null && best.scoreMax !== null ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-success-tint px-2 py-0.5 text-[11px] font-bold text-success tabular">
                                    <CheckCircle2 className="size-3" aria-hidden="true" />
                                    Best {fmtScore(best.scoreTotal)}/{fmtScore(best.scoreMax)}
                                  </span>
                                ) : practiceDone > 0 ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-secondary-tint px-2 py-0.5 text-[11px] font-bold text-secondary tabular">
                                    <BookOpenCheck className="size-3" aria-hidden="true" />
                                    {practiceDone}/{exam.questionCount} practised
                                  </span>
                                ) : null}
                              </div>

                              {/* Concise Paper Title (de-duplicated from program & session badges) */}
                              <h3 className="mt-3 text-base font-bold leading-snug text-foreground group-hover:text-primary sm:text-lg">
                                <Link
                                  href={`/papers/${exam.slug}`}
                                  aria-label={exam.title}
                                  className="after:absolute after:inset-0 focus-visible:outline-none"
                                >
                                  {shortPaperLabel(exam.title, exam.program)}
                                </Link>
                              </h3>

                              {/* Honest Metadata Line */}
                              <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted tabular">
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="size-3.5" aria-hidden="true" />
                                  {formatMinutes(exam.durationMin)}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="font-medium text-foreground/85">
                                  {exam.questionCount} Qs
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{hasWriting ? "MCQ + Writing" : "MCQ only"}</span>
                              </p>

                              {/* Semantic Subject Proportion Micro-Bar */}
                              {subjects.length > 0 && (
                                <div className="mt-3.5 space-y-2">
                                  <div
                                    className="flex h-1.5 w-full overflow-hidden rounded-full bg-surface-2"
                                    aria-hidden="true"
                                  >
                                    {subjects.map(({ slug, count }) => (
                                      <span
                                        key={slug}
                                        style={{
                                          width: `${(count / totalSubjectQs) * 100}%`,
                                          backgroundColor: subjectColorVar(slug),
                                        }}
                                        className="h-full first:rounded-l-full last:rounded-r-full"
                                      />
                                    ))}
                                  </div>

                                  <div className="flex flex-wrap gap-1.5">
                                    {subjects.map(({ slug, count }) => (
                                      <span
                                        key={slug}
                                        className="inline-flex items-center gap-1.5 rounded-full bg-surface-2/85 px-2.5 py-0.5 text-[11px] font-medium text-muted"
                                      >
                                        <span
                                          className="size-1.5 shrink-0 rounded-full"
                                          style={{ backgroundColor: subjectColorVar(slug) }}
                                          aria-hidden="true"
                                        />
                                        <span>{subjectLabel(slug)}</span>
                                        <span className="font-semibold text-foreground/80 tabular">
                                          {count}
                                        </span>
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* Card Footer: Single clean funnel into Paper Analytics hub */}
                            <div className="mt-4 flex items-center justify-between gap-2 border-t border-border/60 pt-3">
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                                <span>Open paper &amp; analytics</span>
                                <ArrowRight
                                  className="size-3.5 transition-transform group-hover:translate-x-0.5"
                                  aria-hidden="true"
                                />
                              </span>
                              <span className="text-[11px] font-medium text-muted">
                                Timed test · Practice
                              </span>
                            </div>
                          </Card>
                        </motion.div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </MotionConfig>
  );
}
