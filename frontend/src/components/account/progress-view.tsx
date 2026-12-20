"use client";
import { Flame, Loader2, Target, TrendingUp } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { AppWorkspaceShell } from "@/components/app/app-workspace-shell";
import { Meter } from "@/components/shared/meter";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { googleLoginUrl } from "@/lib/api/auth";
import { getProgressOverview, getTopicProgress } from "@/lib/api/progress";
import { useAppState, useHydrated } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import type {
  MasteryLevel,
  Program,
  ProgressOverview,
  SubjectSummaryOut,
  TopicProgress,
  TopicSort,
} from "@/types/api";

const MASTERY_META: Record<
  MasteryLevel,
  { label: string; dot: string; tone: "neutral" | "accent" | "primary" | "success" }
> = {
  unstarted: { label: "Not started", dot: "border border-muted/60 bg-transparent", tone: "neutral" },
  needs_work: { label: "Needs work", dot: "bg-accent", tone: "accent" },
  developing: { label: "Developing", dot: "bg-primary", tone: "primary" },
  strong: { label: "Strong", dot: "bg-success", tone: "success" },
};

export function ProgressView({ subjects }: { subjects: SubjectSummaryOut[] }) {
  const hydrated = useHydrated();
  const user = useAppState((s) => s.user);
  const [overview, setOverview] = useState<ProgressOverview | null>(null);
  const [topics, setTopics] = useState<TopicProgress[]>([]);
  const [loading, setLoading] = useState(false);

  const [subject, setSubject] = useState<string>("");
  const [program, setProgram] = useState<Program | "">("");
  const [masteryFilter, setMasteryFilter] = useState<MasteryLevel | "all">("all");
  const [attemptedOnly, setAttemptedOnly] = useState(false);
  const [sort, setSort] = useState<TopicSort>("accuracy_asc");

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    getProgressOverview()
      .then((ov) => {
        if (!cancelled) setOverview(ov);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setLoading(true);
    getTopicProgress({
      subject: subject || undefined,
      program: program || undefined,
      attemptedOnly,
      sort,
    })
      .then((list) => {
        if (!cancelled) setTopics(list);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, subject, program, attemptedOnly, sort]);

  const subjectAccMap = useMemo(() => {
    const map: Record<string, number | null> = {};
    for (const s of overview?.bySubject ?? []) map[s.subjectSlug] = s.accuracy;
    return map;
  }, [overview]);

  const visibleTopics = useMemo(
    () =>
      topics.filter((tp) => masteryFilter === "all" || tp.masteryLevel === masteryFilter),
    [topics, masteryFilter],
  );

  const sidebarContent = (
    <div className="space-y-4">
      {/* Program Switch */}
      <div
        role="group"
        aria-label="Filter progress by program"
        className="grid grid-cols-3 gap-0.5 rounded-lg bg-surface-2 p-1 text-[11px] font-semibold"
      >
        {(
          [
            ["", "All"],
            ["mba", "MBA"],
            ["bba", "BBA"],
          ] as const
        ).map(([val, label]) => (
          <button
            key={label}
            type="button"
            aria-pressed={program === val}
            onClick={() => setProgram(val)}
            className={cn(
              "rounded-md py-1 transition-colors",
              program === val
                ? "bg-surface text-foreground shadow-xs"
                : "text-muted hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Subject Filter List */}
      <div className="space-y-1">
        <p className="px-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
          Subjects
        </p>
        <button
          type="button"
          onClick={() => setSubject("")}
          className={cn(
            "flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors",
            subject === "" ? "bg-primary-tint text-primary" : "text-foreground hover:bg-surface-2",
          )}
        >
          <span>All Subjects</span>
          <span className="telemetry">
            {overview?.accuracy != null ? `${overview.accuracy}%` : "—"}
          </span>
        </button>
        {subjects.map((s) => {
          const acc = subjectAccMap[s.slug];
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setSubject(s.slug)}
              className={cn(
                "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors",
                subject === s.slug
                  ? "bg-primary-tint text-primary"
                  : "text-foreground hover:bg-surface-2",
              )}
            >
              <span className="truncate">{s.name}</span>
              <span className="shrink-0 text-[11px] text-muted telemetry">
                {acc != null ? `${acc}%` : `${s.questionCount} Q`}
              </span>
            </button>
          );
        })}
      </div>

      {/* Mastery Level Filter */}
      <div className="space-y-1 border-t border-border pt-3">
        <p className="px-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
          Mastery Level
        </p>
        <button
          type="button"
          onClick={() => setMasteryFilter("all")}
          className={cn(
            "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors",
            masteryFilter === "all"
              ? "bg-primary-tint font-semibold text-primary"
              : "text-foreground hover:bg-surface-2",
          )}
        >
          <span>All levels</span>
          <span className="text-[11px] text-muted telemetry">{topics.length}</span>
        </button>
        {(["needs_work", "developing", "strong", "unstarted"] as const).map((lvl) => {
          const meta = MASTERY_META[lvl];
          const count = topics.filter((t) => t.masteryLevel === lvl).length;
          return (
            <button
              key={lvl}
              type="button"
              onClick={() => setMasteryFilter(lvl)}
              className={cn(
                "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors",
                masteryFilter === lvl
                  ? "bg-primary-tint font-semibold text-primary"
                  : "text-foreground hover:bg-surface-2",
              )}
            >
              <span className="flex items-center gap-2">
                <span className={cn("size-2 rounded-full", meta.dot)} />
                <span>{meta.label}</span>
              </span>
              <span className="text-[11px] text-muted telemetry">{count}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  let mainContent: React.ReactNode;
  if (!hydrated) {
    mainContent = <div className="h-80 animate-pulse rounded-xl bg-surface-2" />;
  } else if (!user) {
    mainContent = (
      <Card className="mx-auto max-w-md p-8 text-center">
        <TrendingUp className="mx-auto size-10 text-primary" aria-hidden="true" />
        <h2 className="mt-3 text-lg font-bold">Sign in to view progress analytics</h2>
        <p className="mt-1 text-sm text-muted">
          Track topic-by-topic mastery, daily study streaks, and accuracy across timed exams and practice.
        </p>
        <a href={googleLoginUrl("/progress")} className={buttonVariants({ className: "mt-5" })}>
          Continue with Google
        </a>
      </Card>
    );
  } else {
    mainContent = (
      <div className="space-y-7">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-primary">
            Performance Telemetry
          </p>
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Progress &amp; Mastery</h1>
          <p className="mt-1 text-sm text-muted">
            Combines your submitted timed exams and practice checks.
          </p>
        </div>

        {/* Summary Strip */}
        {overview && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Card className="p-4">
              <p className="text-xs font-semibold text-muted">Total Graded</p>
              <p className="mt-1 text-2xl font-bold telemetry">{overview.totalAnswered}</p>
              <p className="text-xs text-muted telemetry">
                {overview.uniqueQuestionsSolved} unique Qs
              </p>
            </Card>
            <Card className="p-4">
              <p className="flex items-center gap-1 text-xs font-semibold text-muted">
                <Target className="size-3.5 text-primary" aria-hidden="true" /> Accuracy
              </p>
              <p className="mt-1 text-2xl font-bold telemetry">
                {overview.accuracy != null ? `${overview.accuracy}%` : "—"}
              </p>
              <p className="text-xs text-muted telemetry">
                {overview.totalCorrect}✓ · {overview.totalWrong}✗
              </p>
            </Card>
            <Card className="p-4">
              <p className="flex items-center gap-1 text-xs font-semibold text-muted">
                <Flame className="size-3.5 text-warning" aria-hidden="true" /> Current Streak
              </p>
              <p className="mt-1 text-2xl font-bold telemetry">
                {overview.streak.currentDays}d
              </p>
              <p className="text-xs text-muted telemetry">
                Longest {overview.streak.longestDays}d (UTC+6)
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs font-semibold text-muted">Active Days (30d)</p>
              <p className="mt-1 text-2xl font-bold telemetry">
                {overview.streak.activeDaysLast30}/30
              </p>
              <p className="text-xs text-muted telemetry">
                {overview.submittedAttemptsCount} timed attempts
              </p>
            </Card>
          </div>
        )}

        {/* Topic Mastery Section */}
        <section aria-labelledby="mastery-h" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 id="mastery-h" className="text-lg font-bold">
              Topic Mastery{" "}
              <span className="text-xs font-medium text-muted telemetry">
                ({visibleTopics.length})
              </span>
            </h2>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={attemptedOnly}
                  onChange={(e) => setAttemptedOnly(e.target.checked)}
                  className="size-4 accent-[var(--primary)]"
                />
                Attempted only
              </label>
              <select
                aria-label="Sort topics"
                value={sort}
                onChange={(e) => setSort(e.target.value as TopicSort)}
                className="h-9 rounded-xl border border-border bg-surface px-3 text-xs font-semibold"
              >
                <option value="accuracy_asc">Weakest accuracy first</option>
                <option value="accuracy_desc">Strongest accuracy first</option>
                <option value="attempted_desc">Most attempted</option>
                <option value="recent">Recently practiced</option>
                <option value="order">Syllabus order</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-muted">
              <Loader2 className="size-5 animate-spin text-primary" />
              <span>Loading topic mastery…</span>
            </div>
          ) : visibleTopics.length === 0 ? (
            <Card className="border-dashed p-8 text-center text-muted">
              No topics match your current filter.
            </Card>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {visibleTopics.map((tp) => {
                const meta = MASTERY_META[tp.masteryLevel];
                return (
                  <Card key={tp.topicId} className="p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          href={`/study/${tp.topicSlug}`}
                          className="block truncate font-bold hover:text-primary"
                        >
                          {tp.topicName}
                        </Link>
                        <p className="mt-0.5 text-xs text-muted telemetry">
                          {tp.attempted > 0
                            ? `${tp.correct}/${tp.attempted} (${tp.accuracy}%) · ${tp.uniqueAttempted}/${tp.totalQuestions} covered (${tp.coverage}%)`
                            : `0/${tp.totalQuestions} questions attempted`}
                        </p>
                      </div>
                      <Badge tone={meta.tone}>{meta.label}</Badge>
                    </div>

                    <Meter
                      value={tp.accuracy ?? 0}
                      label={`${tp.topicName} accuracy`}
                      className="mt-3"
                    />

                    <div className="mt-3 flex justify-end gap-3">
                      <Link
                        href={`/study/${tp.topicSlug}`}
                        className="text-xs font-semibold text-muted hover:text-foreground"
                      >
                        Study
                      </Link>
                      <Link
                        href={`/solve/topic/${tp.topicSlug}`}
                        className="text-xs font-semibold text-primary hover:underline"
                      >
                        Practise →
                      </Link>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      </div>
    );
  }

  return (
    <AppWorkspaceShell
      sidebarTitle="Analytics Filters"
      collapsedLabel="Progress"
      sidebar={sidebarContent}
    >
      {mainContent}
    </AppWorkspaceShell>
  );
}
