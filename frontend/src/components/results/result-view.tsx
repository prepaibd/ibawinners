"use client";
import { ChevronLeft, Flag, Loader2, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import type { AskAiTarget } from "@/components/ai/chips";
import { LazyAskAiPanel as AskAiPanel } from "@/components/ai/lazy";
import { ReportDialog } from "@/components/ai/report-dialog";
import { AppWorkspaceShell } from "@/components/app/app-workspace-shell";
import { useSidebarDrawer } from "@/components/app/sidebar-drawer-context";
import { StartAttemptButton } from "@/components/exam/start-attempt-button";
import { Meter } from "@/components/shared/meter";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getAttemptReview } from "@/lib/api/attempts";
import { googleLoginUrl } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/http";
import { fmtScore } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AttemptReview, AttemptReviewItem, ReviewGroup } from "@/types/api";
import { ReviewCard } from "./review-card";

type ReviewFilter = "all" | "wrong" | "blank" | "flagged" | "correct" | "unscored";

function formatDuration(sec: number | null): string {
  if (sec == null) return "—";
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

/**
 * Label for a question in the jump grid / review. Writing (Part II) restarts numbering at 1, so
 * plain numbers would show "1, 2" again right after "40": prefix open-ended items with "W", and
 * fall back to the position in the attempt for any other repeated number.
 */
function questionLabels(items: AttemptReviewItem[]): string[] {
  const seen = new Set<string>();
  return items.map((item, idx) => {
    const base = String(item.question.number ?? idx + 1);
    let label = item.question.answerType === "open_ended" ? `W${base}` : base;
    if (seen.has(label)) label = String(idx + 1);
    seen.add(label);
    return label;
  });
}

function chosenString(item: AttemptReviewItem): string | null {
  if (item.answer.selectedOptions.length > 0) return item.answer.selectedOptions.join(",");
  const txt = item.answer.answerText?.trim();
  return txt ? txt : null;
}

export function ResultView({ attemptId }: { attemptId: string }) {
  const { setDrawerOpen } = useSidebarDrawer();
  const [review, setReview] = useState<AttemptReview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [filter, setFilter] = useState<ReviewFilter>("all");
  const [aiTarget, setAiTarget] = useState<AskAiTarget | null>(null);
  const [reportTarget, setReportTarget] = useState<{ id: string; title: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getAttemptReview(attemptId)
      .then((data) => {
        if (!cancelled) setReview(data);
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError) {
          setError({ code: err.code, message: err.message });
        } else {
          setError({ code: "network", message: "Could not load attempt results." });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [attemptId]);

  const labels = useMemo(() => questionLabels(review?.items ?? []), [review]);
  const mistakeCount = (review?.wrongCount ?? 0) + (review?.blankCount ?? 0);

  const groupById = useMemo(() => {
    const map = new Map<string, ReviewGroup>();
    for (const g of review?.groups ?? []) map.set(g.id, g);
    return map;
  }, [review]);

  const filteredItems = useMemo(() => {
    if (!review) return [];
    return review.items.filter((item) => {
      if (filter === "all") return true;
      if (filter === "flagged") return item.answer.isFlagged;
      return item.answer.outcome === filter;
    });
  }, [review, filter]);

  const filterCounts: Record<ReviewFilter, number> = useMemo(
    () => ({
      all: review?.items.length ?? 0,
      wrong: review?.wrongCount ?? 0,
      blank: review?.blankCount ?? 0,
      flagged: review?.items.filter((i) => i.answer.isFlagged).length ?? 0,
      correct: review?.correctCount ?? 0,
      unscored: review?.unscoredCount ?? 0,
    }),
    [review],
  );

  const jumpToQuestion = (origIndex: number) => {
    setDrawerOpen(false);
    const el = document.getElementById(`review-q-${origIndex}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const sidebarContent = review ? (
    <div className="space-y-4">
      <div className="rounded-xl bg-surface-2 p-3.5 text-center">
        <p className="truncate text-[11px] font-bold uppercase tracking-wider text-muted">
          {review.title}
        </p>
        <p className="mt-1 text-2xl font-extrabold text-primary telemetry">
          {fmtScore(review.scoreTotal ?? 0)} / {fmtScore(review.scoreMax ?? 0)}
        </p>
        <p className="text-xs font-semibold text-success telemetry">
          {review.accuracy != null ? `${review.accuracy}% accuracy` : "Submitted"}
        </p>
      </div>

      {/* Filter Pills */}
      <div className="grid grid-cols-2 gap-1.5 text-[11px] font-semibold">
        {(["all", "wrong", "correct", "blank", "flagged", "unscored"] as const)
          .filter((f) => f !== "unscored" || filterCounts.unscored > 0)
          .map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={cn(
              "flex items-center justify-between rounded-lg border px-2.5 py-1.5 capitalize transition-colors",
              filter === f
                ? "border-primary/40 bg-primary-tint text-primary"
                : "border-border bg-surface text-foreground hover:bg-surface-2",
            )}
          >
            <span>{f}</span>
            <span className="telemetry">{filterCounts[f]}</span>
          </button>
        ))}
      </div>

      {/* Question Jump Grid */}
      <div>
        <p className="mb-2 px-0.5 text-[11px] font-bold uppercase tracking-wider text-muted">
          Question Jump Grid
        </p>
        {filteredItems.length === 0 ? (
          <p className="text-xs text-muted">No questions in this filter.</p>
        ) : (
          <div className="grid grid-cols-5 gap-1.5">
            {filteredItems.map((item) => {
              const origIndex = review.items.indexOf(item);
              const qNum = labels[origIndex];
              const outcome = item.answer.outcome;
              const cls =
                outcome === "correct"
                  ? "bg-success-tint text-success"
                  : outcome === "wrong"
                    ? "bg-error-tint text-error"
                    : "bg-surface-2 text-muted";
              return (
                <button
                  key={item.question.id}
                  type="button"
                  onClick={() => jumpToQuestion(origIndex)}
                  title={`Question ${qNum} (${outcome})`}
                  className={cn(
                    "relative flex h-8 items-center justify-center rounded-lg text-xs font-bold transition-transform hover:scale-105 telemetry",
                    cls,
                  )}
                >
                  {qNum}
                  {item.answer.isFlagged && (
                    <Flag
                      className="absolute right-0.5 top-0.5 size-2.5 text-warning"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  ) : (
    <div className="space-y-2 p-1 text-xs text-muted">
      <p className="font-semibold text-foreground">Exam Results</p>
      <p>Filter answers and jump directly to any question once loaded.</p>
    </div>
  );

  let mainContent: React.ReactNode;
  if (loading) {
    mainContent = (
      <div className="flex items-center justify-center gap-3 py-20 text-muted">
        <Loader2 className="size-5 animate-spin text-primary" />
        <span>Loading results…</span>
      </div>
    );
  } else if (error || !review) {
    mainContent = (
      <Card className="mx-auto max-w-lg p-8 text-center">
        <h1 className="text-xl font-bold">
          {error?.code === "not_authenticated" ? "Sign in required" : "Results unavailable"}
        </h1>
        <p className="mt-2 text-sm text-muted">{error?.message || "Attempt not found."}</p>
        <div className="mt-6 flex justify-center gap-3">
          {error?.code === "not_authenticated" ? (
            <a href={googleLoginUrl(`/results/${attemptId}`)} className={buttonVariants()}>
              Continue with Google
            </a>
          ) : (
            <Link href="/dashboard" className={buttonVariants()}>
              Back to dashboard
            </Link>
          )}
        </div>
      </Card>
    );
  } else {
    mainContent = (
      <div className="space-y-8">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {review.kind === "exam" && review.examId ? (
            <Link
              href={`/papers/${review.examId}`}
              className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-foreground"
            >
              <ChevronLeft className="size-4" aria-hidden="true" /> Back to paper
            </Link>
          ) : null}
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-foreground"
          >
            {review.kind === "exam" && review.examId ? null : (
              <ChevronLeft className="size-4" aria-hidden="true" />
            )}
            Dashboard
          </Link>
        </div>

        {/* Score Hero */}
        <Card className="p-6 sm:p-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <Badge tone="primary">{review.kind.replace("_", " ")}</Badge>
              <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{review.title}</h1>
              {review.subtitle && <p className="mt-1 text-sm text-muted">{review.subtitle}</p>}
            </div>
            {mistakeCount > 0 && (
              <StartAttemptButton
                request={{ kind: "mistake_retry", sourceAttemptId: review.id, resume: true }}
              >
                <RotateCcw className="size-4" aria-hidden="true" />
                Retry wrong &amp; skipped ({mistakeCount})
              </StartAttemptButton>
            )}
          </div>

          <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
            <div className="rounded-xl bg-primary-tint/50 p-3.5">
              <dt className="text-xs font-semibold text-primary">Total Score</dt>
              <dd className="mt-1 text-xl font-bold text-primary telemetry">
                {fmtScore(review.scoreTotal ?? 0)}/{fmtScore(review.scoreMax ?? 0)}
              </dd>
            </div>
            <div className="rounded-xl bg-surface-2 p-3.5">
              <dt className="text-xs text-muted">Accuracy</dt>
              <dd className="mt-1 text-xl font-bold telemetry">
                {review.accuracy != null ? `${review.accuracy}%` : "—"}
              </dd>
            </div>
            <div className="rounded-xl bg-surface-2 p-3.5">
              <dt className="text-xs text-muted">Correct</dt>
              <dd className="mt-1 text-xl font-bold text-success telemetry">
                {review.correctCount ?? 0}
              </dd>
            </div>
            <div className="rounded-xl bg-surface-2 p-3.5">
              <dt className="text-xs text-muted">Wrong / Blank</dt>
              <dd className="mt-1 text-xl font-bold telemetry">
                <span className="text-error">{review.wrongCount ?? 0}</span>
                <span className="mx-1 text-muted">/</span>
                <span className="text-muted">{review.blankCount ?? 0}</span>
              </dd>
            </div>
            <div className="rounded-xl bg-surface-2 p-3.5">
              <dt className="text-xs text-muted">Time Used</dt>
              <dd className="mt-1 text-xl font-bold telemetry">
                {formatDuration(review.timeUsedSec)}
              </dd>
            </div>
          </dl>
        </Card>

        {/* Breakdowns */}
        <div className="grid gap-6 lg:grid-cols-2">
          {review.breakdowns.bySubject.length > 0 && (
            <Card className="p-5 sm:p-6">
              <h2 className="text-lg font-bold">By Subject</h2>
              <div className="mt-4 space-y-4">
                {review.breakdowns.bySubject.map((row) => (
                  <div key={row.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-semibold">{row.name}</span>
                      <span className="text-xs text-muted telemetry">
                        {fmtScore(row.score)}/{fmtScore(row.maxScore)} marks · {row.correct}✓{" "}
                        {row.wrong}✗ {row.blank > 0 ? `${row.blank} blank` : ""}
                      </span>
                    </div>
                    <Meter value={row.accuracy} label={`${row.name} accuracy`} />
                    <p className="text-[11px] text-muted telemetry">
                      {row.accuracy != null
                        ? `Accuracy ${row.accuracy}% of attempted`
                        : row.unscored === row.total
                          ? "Not scored (writing)"
                          : "Not attempted"}
                    </p>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {review.breakdowns.byTopic.length > 0 && (
            <Card className="p-5 sm:p-6">
              <h2 className="text-lg font-bold">By Topic</h2>
              <div className="sidebar-scroll mt-4 max-h-72 space-y-3 overflow-y-auto pr-1">
                {review.breakdowns.byTopic.map((row) => (
                  <div key={row.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      {row.slug ? (
                        <Link
                          href={`/study/${row.slug}`}
                          className="truncate font-medium hover:text-primary"
                        >
                          {row.name}
                        </Link>
                      ) : (
                        <span className="truncate font-medium">{row.name}</span>
                      )}
                      <span className="shrink-0 text-xs text-muted telemetry">
                        {row.correct}/{row.total} correct
                        {row.accuracy != null ? ` · ${row.accuracy}% of attempted` : ""}
                      </span>
                    </div>
                    <Meter value={row.accuracy} label={`${row.name} accuracy`} />
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>

        {/* Question-by-Question Review */}
        <section aria-labelledby="review-h" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 id="review-h" className="text-xl font-bold">
              Detailed Review &amp; Solutions
            </h2>
            <div role="group" aria-label="Filter review questions" className="flex flex-wrap gap-1.5">
              {(["all", "wrong", "blank", "flagged", "correct", "unscored"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-semibold capitalize transition-colors",
                    filter === f
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-surface text-muted hover:text-foreground",
                  )}
                >
                  {f} <span className="telemetry">({filterCounts[f]})</span>
                </button>
              ))}
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <Card className="border-dashed p-8 text-center text-muted">
              No questions match this filter.
            </Card>
          ) : (
            <div className="space-y-4">
              {filteredItems.map((item, fIdx) => {
                const origIndex = review.items.indexOf(item);
                const qLabel = `Question ${labels[origIndex]}`;
                // Show a shared passage once, on the first visible question of its group.
                const firstOfGroup =
                  fIdx === 0 || filteredItems[fIdx - 1].question.groupId !== item.question.groupId;
                const group = groupById.get(item.question.groupId) ?? null;
                return (
                  <div
                    key={item.question.id}
                    id={`review-q-${origIndex}`}
                    className="scroll-mt-20"
                  >
                    <ReviewCard
                      index={origIndex}
                      label={labels[origIndex]}
                      item={item}
                      group={group}
                      groupContinued={!firstOfGroup}
                      onAskAi={() =>
                        setAiTarget({
                          questionId: item.question.id,
                          title: qLabel,
                          chosen: chosenString(item),
                          canExplainWrong: item.answer.outcome === "wrong",
                        })
                      }
                      onReport={() => setReportTarget({ id: item.question.id, title: qLabel })}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <AskAiPanel
          target={aiTarget}
          onClose={() => setAiTarget(null)}
          onReport={
            aiTarget
              ? () => setReportTarget({ id: aiTarget.questionId, title: aiTarget.title })
              : undefined
          }
        />
        <ReportDialog
          questionId={reportTarget?.id ?? null}
          title={reportTarget?.title}
          onClose={() => setReportTarget(null)}
        />
      </div>
    );
  }

  return (
    <AppWorkspaceShell
      sidebarTitle="Result Navigator"
      collapsedLabel="Result Grid"
      sidebar={sidebarContent}
    >
      {mainContent}
    </AppWorkspaceShell>
  );
}
