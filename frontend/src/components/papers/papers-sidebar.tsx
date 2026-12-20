"use client";
import { ChevronDown, ChevronRight, LayoutGrid, Lock, Search, X } from "lucide-react";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { AppWorkspaceShell } from "@/components/app/app-workspace-shell";
import { getExamAttemptSummaries } from "@/lib/api/attempts";
import { fmtScore } from "@/lib/format";
import { useAppState } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import type { AttemptSummary, ExamSummary, Program } from "@/types/api";
import { matchesPaperQuery, usePapersFilter } from "./use-papers-filter";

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

  const { program, query, setProgram, setQuery } = usePapersFilter();
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [bestByExam, setBestByExam] = useState<Record<string, AttemptSummary>>({});
  const [activeByExam, setActiveByExam] = useState<Record<string, AttemptSummary>>({});

  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) {
      setBestByExam({});
      setActiveByExam({});
      return;
    }
    let cancelled = false;
    // Same request as the main grid (deduplicated in getExamAttemptSummaries).
    getExamAttemptSummaries()
      .then((rows) => {
        if (cancelled) return;
        const bestMap: Record<string, AttemptSummary> = {};
        const activeMap: Record<string, AttemptSummary> = {};
        for (const r of rows) {
          if (r.best) bestMap[r.examId] = r.best;
          if (r.active) activeMap[r.examId] = r.active;
        }
        setBestByExam(bestMap);
        setActiveByExam(activeMap);
      })
      .catch(() => undefined);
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
  const filtered = useMemo(
    () =>
      exams.filter(
        (e) =>
          (program === "all" || e.program === program) &&
          matchesPaperQuery(e, q),
      ),
    [exams, program, q],
  );

  const programs: Program[] = program === "all" ? ["mba", "bba"] : [program];
  const isOverview = pathname === "/papers";

  return (
    <div className="space-y-3">
      {/* Main Past Questions Archive Overview Hub Link */}
      <Link
        href="/papers"
        aria-current={isOverview ? "page" : undefined}
        className={cn(
          "flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors",
          isOverview
            ? "bg-primary-tint text-primary"
            : "bg-surface-2/60 text-foreground hover:bg-surface-2",
        )}
      >
        <span className="flex items-center gap-2">
          <LayoutGrid className="size-3.5 shrink-0" aria-hidden="true" />
          <span>Archive Overview Hub</span>
        </span>
        <span className="text-[11px] opacity-80 telemetry">{counts.all}</span>
      </Link>

      {/* Program Segmented Switch */}
      <div
        role="group"
        aria-label="Filter papers by program"
        className="grid grid-cols-3 gap-0.5 rounded-lg bg-surface-2 p-1 text-[11px] font-semibold"
      >
        {(["all", "mba", "bba"] as const).map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={program === p}
            onClick={() => setProgram(p)}
            className={cn(
              "rounded-md py-1 transition-colors",
              program === p
                ? "bg-surface text-foreground shadow-xs"
                : "text-muted hover:text-foreground",
            )}
          >
            {p === "all" ? `All ${counts.all}` : `${p.toUpperCase()} ${counts[p]}`}
          </button>
        ))}
      </div>

      {/* Quick Filter Search */}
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
          className="h-8 w-full rounded-lg border border-border bg-surface pl-8 pr-7 text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear filter"
            className="absolute right-1.5 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded text-muted hover:text-foreground"
          >
            <X className="size-3" />
          </button>
        )}
      </div>

      {/* Exam Papers List Grouped by Program */}
      <div className="space-y-3 pt-1">
        {programs.map((p) => {
          const list = filtered.filter((e) => e.program === p);
          const isCollapsed = !q && !!collapsedGroups[p];
          return (
            <div key={p}>
              <button
                type="button"
                aria-expanded={!isCollapsed}
                onClick={() => setCollapsedGroups((prev) => ({ ...prev, [p]: !prev[p] }))}
                className="mb-1 flex w-full items-center justify-between px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-muted hover:text-foreground"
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
                <span className="telemetry">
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
                      const locked = exam.access === "premium" && !isPremium;

                      return (
                        <li key={exam.id}>
                          <Link
                            href={href}
                            aria-current={active ? "page" : undefined}
                            className={cn(
                              "flex items-start justify-between gap-2 rounded-lg px-2.5 py-2 transition-colors",
                              active
                                ? "bg-primary-tint text-primary"
                                : "hover:bg-surface-2 text-foreground",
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
                                <span className="truncate">{exam.title}</span>
                                {locked && (
                                  <Lock
                                    className="size-3 shrink-0 text-muted"
                                    aria-label="Premium"
                                  />
                                )}
                              </div>
                              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted">
                                {inProgress ? (
                                  <span className="font-medium text-primary telemetry">
                                    In progress · Q{inProgress.currentIndex + 1}
                                  </span>
                                ) : best && best.scoreTotal !== null && best.scoreMax !== null ? (
                                  <span className="font-semibold text-success telemetry">
                                    Best {fmtScore(best.scoreTotal)}/{fmtScore(best.scoreMax)}
                                  </span>
                                ) : (
                                  <span>{exam.access === "free" ? "Free" : "Premium"}</span>
                                )}
                              </div>
                            </div>
                            <span className="shrink-0 pt-0.5 text-[11px] text-muted telemetry">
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
