"use client";
import {
  BookOpenCheck,
  ChevronRight,
  History,
  Loader2,
  Lock,
  LogIn,
  Timer,
} from "lucide-react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { useSidebarDrawer } from "@/components/app/sidebar-drawer-context";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { getExamAttemptSummaries, startAttempt } from "@/lib/api/attempts";
import { googleLoginUrl } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/http";
import { getPracticeSession } from "@/lib/api/practice";
import { useEntitlements } from "@/lib/entitlements";
import { formatDate, formatMinutes, fmtScore } from "@/lib/format";
import { useAppState } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import type { AccessTier, ExamAttemptSummary, PracticeSessionDetail } from "@/types/api";

/** The two ways into an exam paper: sit timed (server-backed Attempt) or practise untimed. */
export function PaperActions({
  examId,
  examSlug,
  examLabel,
  access,
  durationMin,
  questionCount,
}: {
  examId: string;
  examSlug: string;
  examLabel?: string;
  access: AccessTier;
  durationMin: number;
  questionCount: number;
}) {
  const t = useTranslations("papers.actions");
  const router = useRouter();
  const pathname = usePathname();
  const { desktopCollapsed } = useSidebarDrawer();
  const user = useAppState((s) => s.user);
  const userId = user?.id ?? null;
  const ent = useEntitlements();
  const locked = ent.hydrated && !ent.canTakeTest(access);

  const [starting, setStarting] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [authPromptOpen, setAuthPromptOpen] = useState(false);
  const [showStickyBar, setShowStickyBar] = useState(false);
  const [summary, setSummary] = useState<ExamAttemptSummary | null>(null);
  const [practiceSession, setPracticeSession] = useState<PracticeSessionDetail | null>(null);

  const actionsRef = useRef<HTMLDivElement>(null);
  const scopeKey = `exam/${examSlug}`;

  useEffect(() => {
    const el = actionsRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        // Show the compact sticky launch bar once the primary hero CTAs scroll above the viewport
        setShowStickyBar(!entry.isIntersecting && entry.boundingClientRect.bottom < 80);
      },
      { threshold: 0, rootMargin: "-72px 0px 0px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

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
      setAuthPromptOpen(true);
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

  const timedLabel = inProgress
    ? "Resume timed exam"
    : best
      ? "Take timed test again"
      : t("test.title");

  const timedStatus = inProgress
    ? `In progress · Q${inProgress.currentIndex + 1}/${inProgress.questionCount}`
    : best && best.scoreTotal !== null && best.scoreMax !== null
      ? `Best: ${fmtScore(best.scoreTotal)}/${fmtScore(best.scoreMax)}` +
        (summary && summary.submittedCount > 1 ? ` · ${summary.submittedCount} attempts` : "")
      : "Not attempted yet";

  const nextPath = pathname || `/papers/${examSlug}`;

  return (
    <MotionConfig reducedMotion="user">
      <div ref={actionsRef} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <motion.button
            type="button"
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.99 }}
            transition={{ duration: 0.16 }}
            onClick={() => void handleTimedStart()}
            disabled={starting}
            className="group flex flex-col rounded-xl border-2 border-primary bg-primary p-4 text-left text-primary-foreground shadow-xs transition-colors hover:bg-primary-hover hover:shadow-md disabled:opacity-70 sm:p-5"
          >
            <span className="flex items-center gap-2 text-base font-bold sm:text-lg">
              {starting ? (
                <Loader2 className="size-5 animate-spin" aria-hidden="true" />
              ) : locked ? (
                <Lock className="size-5" aria-hidden="true" />
              ) : (
                <Timer className="size-5" aria-hidden="true" />
              )}
              {timedLabel}
              <ChevronRight
                className="ml-auto size-5 transition-transform duration-150 group-hover:translate-x-1"
                aria-hidden="true"
              />
            </span>
            <span className="mt-1 text-xs opacity-90 sm:text-sm">
              {locked
                ? t("test.locked")
                : t("test.desc", { time: formatMinutes(durationMin) })}
            </span>
            <span className="mt-2.5 text-xs font-semibold opacity-90 tabular sm:mt-3">
              {timedStatus}
            </span>
          </motion.button>

          <motion.div
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.99 }}
            transition={{ duration: 0.16 }}
          >
            <Link
              href={locked ? "/pricing" : `/solve/exam/${examSlug}`}
              className="group flex h-full flex-col rounded-xl border-2 border-border bg-surface p-4 transition-colors hover:border-secondary hover:shadow-sm sm:p-5"
            >
              <span className="flex items-center gap-2 text-base font-bold sm:text-lg">
                <BookOpenCheck className="size-5 text-secondary" aria-hidden="true" />
                {t("practice.title")}
                <ChevronRight
                  className="ml-auto size-5 text-muted transition-transform duration-150 group-hover:translate-x-1 group-hover:text-secondary"
                  aria-hidden="true"
                />
              </span>
              <span className="mt-1 text-xs text-muted sm:text-sm">
                {locked ? t("test.locked") : t("practice.desc")}
              </span>
              <span className="mt-2.5 sm:mt-3">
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
          </motion.div>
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
                  <span className="min-w-0 truncate text-muted tabular">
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

      {/* Scroll-aware Sticky Mini-Action Bar (scoped to main workspace column, never overlaps sidebar) */}
      <AnimatePresence>
        {showStickyBar && (
          <motion.div
            initial={{ opacity: 0, y: -14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -14 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className={cn(
              "fixed right-0 top-16 z-20 border-b border-border bg-surface/95 shadow-sm backdrop-blur-md",
              desktopCollapsed ? "left-0 lg:left-11" : "left-0 lg:left-[288px]",
            )}
          >
            <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:px-8">
              <div className="min-w-0">
                <p className="truncate font-display text-xs font-bold text-foreground sm:text-sm">
                  {examLabel || examSlug}
                </p>
                <p className="hidden text-[11px] text-muted tabular sm:block">
                  {questionCount} questions · {formatMinutes(durationMin)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Link
                  href={locked ? "/pricing" : `/solve/exam/${examSlug}`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  <BookOpenCheck className="size-3.5 text-secondary" aria-hidden="true" />
                  <span>Practice</span>
                </Link>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void handleTimedStart()}
                  disabled={starting}
                >
                  {starting ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : locked ? (
                    <Lock className="size-3.5" aria-hidden="true" />
                  ) : (
                    <Timer className="size-3.5" aria-hidden="true" />
                  )}
                  <span>{inProgress ? "Resume" : "Timed test"}</span>
                </Button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Friendly Sign-in Dialog instead of abrupt Google OAuth redirect */}
      <Dialog
        open={authPromptOpen}
        onClose={() => setAuthPromptOpen(false)}
        title="Sign in to take a timed test"
        description="Timed tests save your attempt, calculate your IBA marking score, and unlock full result analytics."
      >
        <div className="mt-5 flex flex-col gap-2.5">
          <Button
            type="button"
            onClick={() => {
              window.location.href = googleLoginUrl(nextPath);
            }}
            className="w-full"
          >
            <LogIn className="size-4" aria-hidden="true" />
            Continue with Google
          </Button>
          <Link
            href={`/login?next=${encodeURIComponent(nextPath)}`}
            onClick={() => setAuthPromptOpen(false)}
            className={buttonVariants({ variant: "outline", className: "w-full" })}
          >
            Sign in with email
          </Link>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-border pt-3.5 text-xs">
          <Link
            href={`/solve/exam/${examSlug}`}
            onClick={() => setAuthPromptOpen(false)}
            className="font-medium text-secondary hover:underline"
          >
            Browse questions untimed without signing in →
          </Link>
          <button
            type="button"
            onClick={() => setAuthPromptOpen(false)}
            className="font-medium text-muted hover:text-foreground"
          >
            Cancel
          </button>
        </div>
      </Dialog>
    </MotionConfig>
  );
}
