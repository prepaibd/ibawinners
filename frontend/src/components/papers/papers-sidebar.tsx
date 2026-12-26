"use client";
import { ChevronDown, ChevronRight, LayoutGrid, Lock, Search, X } from "lucide-react";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { AppWorkspaceShell } from "@/components/app/app-workspace-shell";
import { getExamAttemptSummaries } from "@/lib/api/attempts";
import { listPracticeSessions } from "@/lib/api/practice";
import { fmtScore } from "@/lib/format";
import { shortPaperLabel } from "@/lib/paper-sections";
import { useAppState } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import type { AttemptSummary, ExamSummary, PracticeSessionSummary, Program } from "@/types/api";
import { isPartialPaper, matchesPaperQuery, usePapersFilter } from "./use-papers-filter";

export function PapersShell({
  exams,
  children,
}: {
  exams: ExamSummary[];
  children: React.ReactNode;
}) {
  return (
    <AppWorkspaceShell
      sidebarTitle={`Past Questions · ${exams.length}`}
      collapsedLabel="Past Questions"
      sidebar={
        // useSearchParams (shared URL filter) needs a Suspense boundary when prerendered.
        <Suspense fallback={null}>
          <PapersSidebar exams={exams} />
        </Suspense>
      }
    >
      {children}
    </AppWorkspaceShell>
  );
}

function PapersSidebar({ exams }: { exams: ExamSummary[] }) {
  const pathname = usePathname();
  const user = useAppState((s) => s.user);
  const isPremium = user?.plan === "premium";

  const { program, query, access, length, setProgram, setQuery } = usePapersFilter();
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [bestByExam, setBestByExam] = useState<Record<string, AttemptSummary>>({});
  const [activeByExam, setActiveByExam] = useState<Record<string, AttemptSummary>>({});
  const [practiceBySlug, setPracticeBySlug] = useState<Record<string, PracticeSessionSummary>>({});

  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) {
      setBestByExam({});
      setActiveByExam({});
      setPracticeBySlug({});
      return;
    }
    let cancelled = false;
    // Shared deduplicated requests with the main PapersBrowser grid.
    Promise.all([
      getExamAttemptSummaries().catch(() => []),
      listPracticeSessions().catch(() => []),
    ]).then(([rows, sessions]) => {
      if (cancelled) return;
      const bestMap: Record<string, AttemptSummary> = {};
      const activeMap: Record<string, AttemptSummary> = {};
      for (const r of rows) {
        if (r.best) bestMap[r.examId] = r.best;
        if (r.active) activeMap[r.examId] = r.active;
      }
      const pMap: Record<string, PracticeSessionSummary> = {};
      for (const s of sessions) {
        if (s.scopeKey.startsWith("exam/")) {
          pMap[s.scopeKey.slice("exam/".length)] = s;
        }
      }
      setBestByExam(bestMap);
      setActiveByExam(activeMap);
      setPracticeBySlug(pMap);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const counts = useMemo(
    () => ({
      all: exams.length,
      mba: exams.filter((e) => e.program === "mba").length,
      bba: exams.filter((e) => e.program === "bba").length,
    }),
    [exams],
  );

  const q = query.trim().toLowerCase();
  const isOverview = pathname === "/papers";

  const filtered = useMemo(
    () =>
      exams.filter((e) => {
        if (program !== "all" && e.program !== program) return false;
        if (!matchesPaperQuery(e, q)) return false;
        if (isOverview) {
          if (access === "free" && e.access !== "free") return false;
          if (length === "full" && isPartialPaper(e)) return false;
          if (length === "partial" && !isPartialPaper(e)) return false;
        }
        return true;
      }),
    [exams, program, q, isOverview, access, length],
  );

  const programs: Program[] =
    program === "all"
      ? user?.program === "bba"
        ? ["bba", "mba"]
        : ["mba", "bba"]
      : [program];

  return (
    <div className="space-y-3">
      {/* Main Past Questions Archive Overview Hub Link */}
      <Link
        href="/papers"
        aria-current={isOverview ? "page" : undefined}
        className={cn(
          "flex min-h-10 items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors lg:min-h-0",
          isOverview
            ? "bg-primary-tint text-primary"
            : "bg-surface-2/60 text-foreground hover:bg-surface-2",
        )}
      >
        <span className="flex items-center gap-2">
          <LayoutGrid className="size-3.5 shrink-0" aria-hidden="true" />
          <span>Archive Overview</span>
        </span>
        <span className="text-[11px] opacity-80 tabular">{counts.all}</span>
      </Link>

      {/*
        On paper detail pages (/papers/[paperId]), show the sidebar's own program switch + search
        so users can switch papers quickly. On /papers itself, the sticky toolbar owns filtering
        so we avoid rendering duplicate search & program switches side-by-side.
      */}
      {!isOverview ? (
        <>
          {/* Program Segmented Switch */}
          <div
            role="group"
            aria-label="Filter papers by program"
            className="grid grid-cols-3 gap-0.5 rounded-lg bg-surface-2 p-1 text-xs font-semibold lg:text-[11px]"
          >
            {(["all", "mba", "bba"] as const).map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={program === p}
                onClick={() => setProgram(p)}
                className={cn(
                  "min-h-9 rounded-md py-1 transition-colors lg:min-h-0",
                  program === p
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-muted hover:text-foreground",
                )}
              >
                {p === "all" ? `All ${counts.all}` : `${p.toUpperCase()} ${counts[p]}`}
              </button>
            ))}
          </div>

          {/* Quick Filter Search (16px on mobile to prevent iOS Safari zoom) */}
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              id="papers-sidebar-filter"
              name="q"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter year or session…"
              aria-label="Filter past question papers"
              className="h-10 w-full rounded-lg border border-border bg-surface pl-8 pr-8 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 lg:h-8 lg:pr-7 lg:text-xs [&::-webkit-search-cancel-button]:appearance-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear filter"
                className="absolute right-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded text-muted hover:text-foreground lg:size-6"
              >
                <X className="size-3.5 lg:size-3" />
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="rounded-lg border border-border/70 bg-surface-2/40 px-2.5 py-2 text-[11px] text-muted">
          <p className="font-semibold text-foreground">Quick jump index</p>
          <p className="mt-0.5 tabular">
            Showing {filtered.length} of {exams.length} papers · synced with filters
          </p>
        </div>
      )}

      {/* Exam Papers List Grouped by Program */}
      <div className="space-y-3 pt-0.5">
        {programs.map((p) => {
          const list = filtered.filter((e) => e.program === p);
          const isCollapsed = !q && !!collapsedGroups[p];
          return (
            <div key={p}>
              <button
                type="button"
                aria-expanded={!isCollapsed}
                onClick={() => setCollapsedGroups((prev) => ({ ...prev, [p]: !prev[p] }))}
                className="mb-1 flex min-h-9 w-full items-center justify-between rounded-md px-1.5 py-1 text-[11px] font-bold uppercase tracking-wider text-muted hover:bg-surface-2/60 hover:text-foreground lg:min-h-0"
              >
                <span className="flex items-center gap-1">
                  {isCollapsed ? (
                    <ChevronRight className="size-3" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="size-3" aria-hidden="true" />
                  )}
                  <span>
                    {p.toUpperCase()} ({list.length})
                  </span>
                </span>
                <span className="tabular">
                  {list.reduce((sum, e) => sum + e.questionCount, 0).toLocaleString()} Q
                </span>
              </button>

              {!isCollapsed && (
                <ul className="space-y-0.5">
                  {list.length === 0 ? (
                    <li className="px-2 py-2 text-xs text-muted">No matching papers.</li>
                  ) : (
                    list.map((exam) => {
                      const href = `/papers/${exam.slug}`;
                      const active = pathname === href;
                      const best = bestByExam[exam.id];
                      const inProgress = activeByExam[exam.id];
                      const practice = practiceBySlug[exam.slug];
                      const practiceDone = practice?.answeredCount ?? 0;
                      const locked = exam.access === "premium" && !isPremium;
                      const partial = isPartialPaper(exam);

                      return (
                        <li key={exam.id}>
                          <Link
                            href={href}
                            aria-current={active ? "page" : undefined}
                            className={cn(
                              "flex min-h-11 items-start justify-between gap-2 rounded-lg px-2.5 py-2 transition-colors lg:min-h-0",
                              active
                                ? "bg-primary-tint text-primary"
                                : "text-foreground hover:bg-surface-2",
                            )}
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 text-xs font-semibold">
                                {inProgress && (
                                  <span
                                    className="size-1.5 shrink-0 rounded-full bg-primary"
                                    title="In-progress attempt"
                                  />
                                )}
                                <span className="truncate" title={exam.title}>
                                  {shortPaperLabel(exam.title, exam.program)}
                                </span>
                                {locked && (
                                  <Lock
                                    className="size-3 shrink-0 text-muted"
                                    aria-label="Premium"
                                  />
                                )}
                              </div>
                              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
                                {inProgress ? (
                                  <span className="font-medium text-primary tabular">
                                    In progress · Q{inProgress.currentIndex + 1}
                                  </span>
                                ) : best && best.scoreTotal !== null && best.scoreMax !== null ? (
                                  <span className="font-semibold text-success tabular">
                                    Best {fmtScore(best.scoreTotal)}/{fmtScore(best.scoreMax)}
                                  </span>
                                ) : practiceDone > 0 ? (
                                  <span className="font-medium text-secondary tabular">
                                    Practice {practiceDone}/{exam.questionCount}
                                  </span>
                                ) : (
                                  <span>
                                    {exam.access === "free" ? "Free" : "Premium"}
                                    {partial ? " · Recalled" : ""}
                                  </span>
                                )}
                              </div>
                            </div>
                            <span className="shrink-0 pt-0.5 text-[11px] text-muted tabular">
                              {exam.questionCount} Q
                            </span>
                          </Link>
                        </li>
                      );
                    })
                  )}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
