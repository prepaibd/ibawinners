"use client";
import { BookOpenCheck, ChevronRight, History, Loader2, Lock, Timer } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { getExamAttemptSummaries, startAttempt } from "@/lib/api/attempts";
import { googleLoginUrl } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/http";
import { getPracticeSession } from "@/lib/api/practice";
import { useEntitlements } from "@/lib/entitlements";
import { formatDate, formatMinutes, fmtScore } from "@/lib/format";
import { useAppState } from "@/lib/store/app-store";
import type { AccessTier, ExamAttemptSummary, PracticeSessionDetail } from "@/types/api";

/** The two ways into an exam paper: sit timed (server-backed Attempt) or practise untimed. */
export function PaperActions({
  examId,
  examSlug,
  access,
  durationMin,
  questionCount,
}: {
  examId: string;
  examSlug: string;
  access: AccessTier;
  durationMin: number;
  questionCount: number;
}) {
  const t = useTranslations("papers.actions");
  const router = useRouter();
  const pathname = usePathname();
  const user = useAppState((s) => s.user);
  const userId = user?.id ?? null;
  const ent = useEntitlements();
  const locked = ent.hydrated && !ent.canTakeTest(access);

  const [starting, setStarting] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [summary, setSummary] = useState<ExamAttemptSummary | null>(null);
  const [practiceSession, setPracticeSession] = useState<PracticeSessionDetail | null>(null);

  const scopeKey = `exam/${examSlug}`;

  useEffect(() => {
    if (!userId) {
      setSummary(null);
      setPracticeSession(null);
      return;
    }
    let cancelled = false;
    // Server-computed: best of *all* attempts, the active one, and recent results.
    getExamAttemptSummaries(examId)
      .then((rows) => {
        if (!cancelled) setSummary(rows[0] ?? null);
      })
      .catch(() => undefined);

    // `null` when this paper hasn't been practised yet (not an error).
    getPracticeSession(scopeKey)
      .then((sess) => {
        if (!cancelled) setPracticeSession(sess);
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [userId, examId, scopeKey]);

  const inProgress = summary?.active ?? null;
  const best = summary?.best ?? null;
  const recent = summary?.recent ?? [];

  const handleTimedStart = async () => {
    if (starting) return;
    setErrMsg(null);
    if (locked) {
      router.push("/pricing");
      return;
    }
    if (!user) {
      window.location.href = googleLoginUrl(pathname || `/papers/${examSlug}`);
      return;
    }
    setStarting(true);
    try {
      const attempt = await startAttempt({ kind: "exam", exam: examId, resume: true });
      router.push(`/test/${attempt.id}`);
    } catch (err) {
      if (err instanceof ApiError && err.code === "premium_required") {
        router.push("/pricing");
        return;
      }
      setErrMsg(err instanceof ApiError ? err.message : "Could not start the test.");
      setStarting(false);
    }
  };

  // Count only this paper's questions (the session list can't contain others, but be safe).
  const practiceEntries = Object.values(practiceSession?.entries ?? {});
  const practiceDone = practiceEntries.filter((e) => e.result).length;
  const practiceCorrect = practiceEntries.filter((e) => e.result === "correct").length;

  const timedStatus = inProgress
    ? `In progress · Q${inProgress.currentIndex + 1}/${inProgress.questionCount}`
    : best && best.scoreTotal !== null && best.scoreMax !== null
      ? `Best: ${fmtScore(best.scoreTotal)}/${fmtScore(best.scoreMax)}` +
        (summary && summary.submittedCount > 1 ? ` · ${summary.submittedCount} attempts` : "")
      : "Not attempted yet";

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => void handleTimedStart()}
          disabled={starting}
          className="group flex flex-col rounded-xl border-2 border-primary bg-primary p-5 text-left text-primary-foreground transition-colors hover:bg-primary-hover disabled:opacity-70"
        >
          <span className="flex items-center gap-2 text-lg font-bold">
            {starting ? (
              <Loader2 className="size-5 animate-spin" aria-hidden="true" />
            ) : locked ? (
              <Lock className="size-5" aria-hidden="true" />
            ) : (
              <Timer className="size-5" aria-hidden="true" />
            )}
            {inProgress ? "Resume timed exam" : best ? "Take timed test again" : t("test.title")}
            <ChevronRight
              className="ml-auto size-5 transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </span>
          <span className="mt-1 text-sm opacity-90">
            {locked
              ? t("test.locked")
              : t("test.desc", { time: formatMinutes(durationMin) })}
          </span>
          <span className="mt-3 text-xs font-semibold opacity-90 tabular">{timedStatus}</span>
        </button>

        <Link
          href={locked ? "/pricing" : `/solve/exam/${examSlug}`}
          className="group flex flex-col rounded-xl border-2 border-border bg-surface p-5 transition-colors hover:border-secondary"
        >
          <span className="flex items-center gap-2 text-lg font-bold">
            <BookOpenCheck className="size-5 text-secondary" aria-hidden="true" />
            {t("practice.title")}
            <ChevronRight
              className="ml-auto size-5 text-muted transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </span>
          <span className="mt-1 text-sm text-muted">
            {locked ? t("test.locked") : t("practice.desc")}
          </span>
          <span className="mt-3">
            {practiceDone > 0 ? (
              <span className="text-xs font-semibold text-secondary tabular">
                {t("practice.progress", {
                  done: practiceDone,
                  total: questionCount,
                  correct: practiceCorrect,
                })}
              </span>
            ) : (
              <span className="text-xs text-muted">{t("practice.notStarted")}</span>
            )}
          </span>
        </Link>
      </div>
      {errMsg && (
        <p role="alert" className="text-sm text-error">
          {errMsg}
        </p>
      )}

      {/* Past timed attempts on this paper, each linking to its full results */}
      {recent.length > 0 && (
        <div className="rounded-xl border border-border bg-surface-2/40 p-4">
          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted">
            <History className="size-3.5" aria-hidden="true" />
            Your timed attempts
            {summary && summary.submittedCount > recent.length
              ? ` (latest ${recent.length} of ${summary.submittedCount})`
              : ""}
          </p>
          <ul className="mt-2 divide-y divide-border">
            {recent.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 truncate text-muted telemetry">
                  {formatDate(a.submittedAt ?? a.startedAt, "en")}
                  {" · "}
                  <span className="font-semibold text-foreground">
                    {fmtScore(a.scoreTotal ?? 0)}/{fmtScore(a.scoreMax ?? 0)}
                  </span>
                  {a.accuracy != null ? ` · ${a.accuracy}%` : ""}
                  {best?.id === a.id ? " · best" : ""}
                </span>
                <Link
                  href={`/results/${a.id}`}
                  className="shrink-0 text-xs font-semibold text-primary hover:underline"
                >
                  Review results →
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
