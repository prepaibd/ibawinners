"use client";
import { ArrowRight, Clock, FileText, Lock, Search, Timer, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getExamAttemptSummaries } from "@/lib/api/attempts";
import { formatMinutes, fmtScore } from "@/lib/format";
import { useAppState, useAuthKnown } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import type { AttemptSummary, ExamSummary, Program } from "@/types/api";
import { matchesPaperQuery, usePapersFilter } from "./use-papers-filter";

/** Question count per subject, in paper order (a paper often has several Language sections). */
function subjectTotals(exam: ExamSummary): { slug: string; count: number }[] {
  const totals = new Map<string, number>();
  for (const s of exam.sections) {
    totals.set(s.subjectSlug, (totals.get(s.subjectSlug) ?? 0) + s.questionCount);
  }
  return [...totals.entries()].map(([slug, count]) => ({ slug, count }));
}

export function PapersBrowser({ exams }: { exams: ExamSummary[] }) {
  const t = useTranslations("papers");
  const ts = useTranslations("subjects");
  const user = useAppState((s) => s.user);
  // Before the session check settles, a null user isn't "signed out" yet: show a placeholder
  // rather than flashing the signed-out "Free Access" figure.
  const authKnown = useAuthKnown();
  const { program, query, setProgram, setQuery } = usePapersFilter();
  const [bestByExam, setBestByExam] = useState<Record<string, AttemptSummary>>({});
  const [activeAttempts, setActiveAttempts] = useState<AttemptSummary[]>([]);
  const [summaryLoaded, setSummaryLoaded] = useState(false);
  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) {
      setBestByExam({});
      setActiveAttempts([]);
      setSummaryLoaded(false);
      return;
    }
    let cancelled = false;
    // Server-computed per paper (not limited to the latest N attempts); shared with the sidebar.
    getExamAttemptSummaries()
      .then((rows) => {
        if (cancelled) return;
        const best: Record<string, AttemptSummary> = {};
        const active: AttemptSummary[] = [];
        for (const r of rows) {
          if (r.best) best[r.examId] = r.best;
          if (r.active) active.push(r.active);
        }
        active.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
        setBestByExam(best);
        setActiveAttempts(active);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setSummaryLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const totalQuestions = useMemo(
    () => exams.reduce((sum, e) => sum + e.questionCount, 0),
    [exams],
  );
  const mbaCount = useMemo(() => exams.filter((e) => e.program === "mba").length, [exams]);
  const bbaCount = useMemo(() => exams.filter((e) => e.program === "bba").length, [exams]);
  const attemptedCount = Object.keys(bestByExam).length;
  const freeCount = useMemo(() => exams.filter((e) => e.access === "free").length, [exams]);

  const avgAccuracy = useMemo(() => {
    const vals = Object.values(bestByExam)
      .map((a) => a.accuracy)
      .filter((v): v is number => v !== null);
    if (vals.length === 0) return null;
    return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  }, [bestByExam]);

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
  const counts = { all: exams.length, mba: mbaCount, bba: bbaCount };

  const subjectLabel = (slug: string) => {
    if (slug === "mathematics" || slug === "language" || slug === "analytical" || slug === "writing") {
      return ts(slug);
    }
    return slug;
  };

  return (
    <div className="space-y-7">
      {/* Archive KPI Telemetry Strip */}
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card className="p-4">
          <dt className="text-xs font-semibold text-muted">Past Papers</dt>
          <dd className="mt-1 text-2xl font-bold telemetry">{exams.length}</dd>
          <p className="mt-0.5 text-xs text-muted telemetry">
            {mbaCount} MBA · {bbaCount} BBA
          </p>
        </Card>
        <Card className="p-4">
          <dt className="text-xs font-semibold text-muted">Real Questions</dt>
          <dd className="mt-1 text-2xl font-bold telemetry">{totalQuestions.toLocaleString()}</dd>
          <p className="mt-0.5 text-xs text-muted">EN &amp; বাংলা solutions</p>
        </Card>
        <Card className="p-4">
          <dt className="text-xs font-semibold text-muted">
            {user || !authKnown ? "Papers Attempted" : "Free Access"}
          </dt>
          <dd className="mt-1 text-2xl font-bold telemetry">
            {user
              ? summaryLoaded
                ? `${attemptedCount}/${exams.length}`
                : "…"
              : authKnown
                ? freeCount
                : "…"}
          </dd>
          <p className="mt-0.5 text-xs text-muted">
            {user
              ? summaryLoaded
                ? `${Math.round((attemptedCount / Math.max(exams.length, 1)) * 100)}% archive covered`
                : "Loading your attempts"
              : authKnown
                ? "Full past papers free"
                : "Loading your attempts"}
          </p>
        </Card>
        <Card className="p-4">
          <dt className="text-xs font-semibold text-muted">
            {avgAccuracy !== null ? "Avg Best Accuracy" : "Exam Marking"}
          </dt>
          <dd className="mt-1 text-2xl font-bold telemetry">
            {avgAccuracy !== null ? `${avgAccuracy}%` : "+1 / −0.25"}
          </dd>
          <p className="mt-0.5 text-xs text-muted">
            {avgAccuracy !== null ? "Across papers you've attempted" : "Timed-test marking"}
          </p>
        </Card>
      </dl>

      {/* Active In-Progress Exam Banners (expired attempts are graded by the server) */}
      {activeAttempts.map((inProgress) => (
        <Card
          key={inProgress.id}
          className="flex flex-col justify-between gap-4 border-primary/35 bg-primary-tint/35 p-5 sm:flex-row sm:items-center"
        >
          <div className="min-w-0">
            <Badge tone="primary">In-progress timed exam</Badge>
            <h2 className="mt-1.5 truncate text-lg font-bold">{inProgress.title}</h2>
            <p className="mt-0.5 text-xs text-muted telemetry">
              Question {inProgress.currentIndex + 1} of {inProgress.questionCount}
              {inProgress.expiresAt ? ` · timer running` : ""}
            </p>
          </div>
          <Link href={`/test/${inProgress.id}`} className={buttonVariants({ size: "sm" })}>
            <Timer className="size-4" aria-hidden="true" /> Resume exam
          </Link>
        </Card>
      ))}

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="group" aria-label={t("programs")} className="flex flex-wrap gap-2">
          {(["all", "mba", "bba"] as const).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={program === p}
              onClick={() => setProgram(p)}
              className={cn(
                "h-9 rounded-full border px-3.5 text-xs font-semibold transition-colors",
                program === p
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-surface hover:border-primary hover:text-primary",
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
            placeholder="Filter by year or session…"
            aria-label="Filter papers"
            className="h-9 w-full rounded-xl border border-border bg-surface pl-9 pr-9 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Papers Grid */}
      <div className="space-y-9">
        {programs.map((p) => {
          const list = filtered.filter((e) => e.program === p);
          return (
            <section key={p} id={p} aria-labelledby={`${p}-h`} className="scroll-mt-24">
              <div className="mb-3.5 flex items-baseline justify-between gap-2">
                <h2 id={`${p}-h`} className="text-lg font-bold">
                  {t("programHeading", { program: p.toUpperCase() })}
                </h2>
                <span className="text-xs font-medium text-muted telemetry">
                  {list.length} {list.length === 1 ? "paper" : "papers"}
                </span>
              </div>

              {list.length === 0 ? (
                <Card className="border-dashed p-8 text-center">
                  <FileText className="mx-auto size-8 text-muted" aria-hidden="true" />
                  <p className="mt-3 font-semibold">No matching {p.toUpperCase()} papers</p>
                  <p className="mt-1 text-sm text-muted">Try clearing your search filter.</p>
                </Card>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {list.map((exam) => {
                    const best = bestByExam[exam.id];
                    return (
                      <Card
                        key={exam.id}
                        className="group relative flex flex-col p-5 transition-colors hover:border-primary/50"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone="primary">{exam.programName}</Badge>
                            <Badge tone="neutral">{exam.session}</Badge>
                            {exam.access === "free" ? (
                              <Badge tone="success">{t("free")}</Badge>
                            ) : (
                              <Badge tone="accent">
                                <Lock className="size-3" aria-hidden="true" /> {t("premium")}
                              </Badge>
                            )}
                          </div>
                          {best && best.scoreTotal !== null && best.scoreMax !== null && (
                            <span className="text-xs font-bold text-success telemetry">
                              Best {fmtScore(best.scoreTotal)}/{fmtScore(best.scoreMax)}
                            </span>
                          )}
                        </div>

                        <h3 className="mt-3 text-base font-bold group-hover:text-primary">
                          <Link href={`/papers/${exam.slug}`} className="after:absolute after:inset-0">
                            {exam.title}
                          </Link>
                        </h3>

                        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted telemetry">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="size-3.5" aria-hidden="true" />
                            {formatMinutes(exam.durationMin)}
                          </span>
                          <span>·</span>
                          <span>{exam.questionCount} Qs</span>
                          {exam.totalMarks && (
                            <>
                              <span>·</span>
                              <span>{exam.totalMarks}</span>
                            </>
                          )}
                        </p>

                        <div className="mt-3.5 flex flex-wrap gap-1.5">
                          {subjectTotals(exam).map(({ slug, count }) => (
                            <span
                              key={slug}
                              className="rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-medium text-muted"
                            >
                              {subjectLabel(slug)} <span className="telemetry">({count})</span>
                            </span>
                          ))}
                        </div>

                        <span className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-primary">
                          Open paper &amp; analytics
                          <ArrowRight
                            className="size-3.5 transition-transform group-hover:translate-x-0.5"
                            aria-hidden="true"
                          />
                        </span>
                      </Card>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
