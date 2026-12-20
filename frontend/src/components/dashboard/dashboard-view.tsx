"use client";
import {
  ArrowRight,
  BookOpenCheck,
  CheckCircle2,
  FileText,
  Flame,
  Loader2,
  Sparkles,
  Target,
  Timer,
  Trophy,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { AppWorkspaceShell } from "@/components/app/app-workspace-shell";
import { StartAttemptButton } from "@/components/exam/start-attempt-button";
import { Meter } from "@/components/shared/meter";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { listAttempts } from "@/lib/api/attempts";
import { googleLoginUrl } from "@/lib/api/auth";
import { listPracticeSessions } from "@/lib/api/practice";
import { getProgressOverview } from "@/lib/api/progress";
import { fmtScore, formatDate } from "@/lib/format";
import { useAppState, useHydrated } from "@/lib/store/app-store";
import type {
  AttemptSummary,
  ExamSummary,
  PracticeSessionSummary,
  ProgressOverview,
} from "@/types/api";

export function DashboardView({ starterExam }: { starterExam: ExamSummary | null }) {
  const hydrated = useHydrated();
  const user = useAppState((s) => s.user);
  const [overview, setOverview] = useState<ProgressOverview | null>(null);
  const [activeAttempts, setActiveAttempts] = useState<AttemptSummary[]>([]);
  const [practiceSessions, setPracticeSessions] = useState<PracticeSessionSummary[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!user) {
      setOverview(null);
      setActiveAttempts([]);
      setPracticeSessions([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    Promise.all([
      getProgressOverview(),
      listAttempts({ status: "in_progress", limit: 5 }),
      listPracticeSessions(),
    ])
      .then(([ov, act, sess]) => {
        if (cancelled) return;
        setOverview(ov);
        setActiveAttempts(act.items);
        // One-question sessions opened from Saved aren't something to "pick up"; they'd crowd out
        // real practice sets that share the paper's title.
        setPracticeSessions(sess.filter((x) => !x.scopeKey.startsWith("question/")).slice(0, 4));
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const daysUntilExam =
    user?.targetDate
      ? Math.ceil((new Date(user.targetDate).getTime() - Date.now()) / 86_400_000)
      : null;

  const totalBankQuestions =
    overview?.bySubject.reduce((sum, s) => sum + s.totalQuestions, 0) || 3125;
  const uniqueSolved = overview?.uniqueQuestionsSolved ?? 0;
  const coveragePct = Math.min(100, Math.round((uniqueSolved / Math.max(totalBankQuestions, 1)) * 100));

  const sidebarContent = (
    <div className="space-y-4">
      {user ? (
        <>
          {/* Target Exam Countdown */}
          <div className="rounded-xl bg-surface-2 p-3.5">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-primary">
              <span>Target · IBA {user.program.toUpperCase()}</span>
              <Link href="/profile" className="hover:underline">
                Edit
              </Link>
            </div>
            {daysUntilExam !== null && daysUntilExam >= 0 ? (
              <>
                <p className="mt-1 text-2xl font-extrabold telemetry">
                  {daysUntilExam} {daysUntilExam === 1 ? "day" : "days"}
                </p>
                <p className="text-xs text-muted">until your target exam date</p>
              </>
            ) : (
              <p className="mt-1.5 text-xs text-muted">
                Set your target admission test date in{" "}
                <Link href="/profile" className="font-semibold text-primary hover:underline">
                  Profile
                </Link>{" "}
                to track your countdown.
              </p>
            )}
          </div>

          {/* Dhaka Study Streak */}
          <div className="rounded-xl border border-border bg-surface p-3.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span className="flex items-center gap-1.5">
                <Flame className="size-3.5 text-warning" aria-hidden="true" />
                Dhaka Streak
              </span>
              <span className="text-warning telemetry">
                {overview?.streak.currentDays ?? 0}d
              </span>
            </div>
            <p className="mt-1 text-[11px] text-muted telemetry">
              Best {overview?.streak.longestDays ?? 0}d · {overview?.streak.activeDaysLast30 ?? 0}/30 active days
            </p>
          </div>

          {/* Bank Coverage */}
          <div className="rounded-xl border border-border bg-surface p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold">Bank Coverage</span>
              <span className="text-muted telemetry">
                {uniqueSolved.toLocaleString()} / {totalBankQuestions.toLocaleString()}
              </span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2">
              <div
                className="h-full rounded-full bg-secondary transition-all"
                style={{ width: `${coveragePct}%` }}
              />
            </div>
          </div>
        </>
      ) : (
        <div className="rounded-xl bg-surface-2 p-3.5">
          <p className="text-xs font-bold">Track your IBA prep</p>
          <p className="mt-1 text-xs text-muted">
            Sign in to save streaks, accuracy analytics, and resume timed exams across devices.
          </p>
        </div>
      )}

      {/* Quick Launch */}
      <div className="space-y-1 border-t border-border pt-3">
        <p className="px-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
          Quick Launch
        </p>
        {activeAttempts[0] && (
          <Link
            href={`/test/${activeAttempts[0].id}`}
            className="flex items-center justify-between gap-2 rounded-lg bg-primary-tint/60 px-2.5 py-2 text-xs font-semibold text-primary hover:bg-primary-tint"
          >
            <span className="truncate">Resume {activeAttempts[0].title}</span>
            <span className="shrink-0 telemetry">Q{activeAttempts[0].currentIndex + 1}</span>
          </Link>
        )}
        <Link
          href="/papers"
          className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-surface-2"
        >
          <span className="flex items-center gap-2">
            <FileText className="size-3.5 text-muted" aria-hidden="true" />
            Past Questions
          </span>
          <span className="text-[11px] text-muted telemetry">44</span>
        </Link>
        <Link
          href="/practice"
          className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-surface-2"
        >
          <span className="flex items-center gap-2">
            <Target className="size-3.5 text-muted" aria-hidden="true" />
            Custom Timed Drill
          </span>
        </Link>
        <Link
          href="/tutor?new=1"
          className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-surface-2"
        >
          <span className="flex items-center gap-2">
            <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
            New AI Tutor chat
          </span>
        </Link>
      </div>
    </div>
  );

  let mainContent: React.ReactNode;
  if (!hydrated) {
    mainContent = <div className="h-96 animate-pulse rounded-xl bg-surface-2" />;
  } else if (!user) {
    mainContent = (
      <div className="space-y-6">
        <Card className="p-6 sm:p-8">
          <h1 className="text-2xl font-bold sm:text-3xl">Welcome to IBA Winners</h1>
          <p className="mt-2 max-w-xl text-muted">
            Sign in with Google to track your daily study streak, timed exam scores, weak topics, and bookmarks across all 44 IBA BBA &amp; MBA past papers.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href={googleLoginUrl("/dashboard")} className={buttonVariants()}>
              Continue with Google
            </a>
            <Link href="/papers" className={buttonVariants({ variant: "outline" })}>
              Browse Past Questions
            </Link>
            <Link href="/study" className={buttonVariants({ variant: "ghost" })}>
              Explore Study Syllabus
            </Link>
          </div>
        </Card>
      </div>
    );
  } else {
    mainContent = (
      <div className="space-y-7">
        {/* Greeting Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-primary">
              IBA {user.program.toUpperCase()} Preparation
            </p>
            <h1 className="mt-1 text-2xl font-bold sm:text-3xl">
              Welcome back, {user.name.split(" ")[0]}
            </h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/papers" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Past Questions
            </Link>
            <Link href="/practice" className={buttonVariants({ size: "sm" })}>
              Start custom drill
            </Link>
          </div>
        </div>

        {loading && !overview ? (
          <div className="flex items-center justify-center gap-2 py-12 text-muted">
            <Loader2 className="size-5 animate-spin text-primary" />
            <span>Loading your progress…</span>
          </div>
        ) : (
          <>
            {/* KPI Strip */}
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Card className="p-4 sm:p-5">
                <div className="flex items-center justify-between text-muted">
                  <dt className="text-xs font-semibold">Questions Answered</dt>
                  <CheckCircle2 className="size-4 text-primary" aria-hidden="true" />
                </div>
                <dd className="mt-2 text-2xl font-bold telemetry">
                  {overview?.totalAnswered ?? 0}
                </dd>
                <p className="mt-0.5 text-xs text-muted telemetry">
                  {overview?.uniqueQuestionsSolved ?? 0} unique solved
                </p>
              </Card>

              <Card className="p-4 sm:p-5">
                <div className="flex items-center justify-between text-muted">
                  <dt className="text-xs font-semibold">Overall Accuracy</dt>
                  <Target className="size-4 text-secondary" aria-hidden="true" />
                </div>
                <dd className="mt-2 text-2xl font-bold telemetry">
                  {overview?.accuracy != null ? `${overview.accuracy}%` : "—"}
                </dd>
                <p className="mt-0.5 text-xs text-muted telemetry">
                  {overview?.totalCorrect ?? 0}✓ · {overview?.totalWrong ?? 0}✗
                </p>
              </Card>

              <Card className="p-4 sm:p-5">
                <div className="flex items-center justify-between text-muted">
                  <dt className="text-xs font-semibold">Study Streak</dt>
                  <Flame className="size-4 text-warning" aria-hidden="true" />
                </div>
                <dd className="mt-2 text-2xl font-bold telemetry">
                  {overview?.streak.currentDays ?? 0}d
                </dd>
                <p className="mt-0.5 text-xs text-muted telemetry">
                  Best {overview?.streak.longestDays ?? 0}d · {overview?.streak.activeDaysLast30 ?? 0}/30d
                </p>
              </Card>

              <Card className="p-4 sm:p-5">
                <div className="flex items-center justify-between text-muted">
                  <dt className="text-xs font-semibold">Timed Tests</dt>
                  <Trophy className="size-4 text-success" aria-hidden="true" />
                </div>
                <dd className="mt-2 text-2xl font-bold telemetry">
                  {overview?.submittedAttemptsCount ?? 0}
                </dd>
                <p className="mt-0.5 text-xs text-muted telemetry">
                  {Math.round((overview?.totalTimeSec ?? 0) / 60)} min exam time
                </p>
              </Card>
            </dl>

            {/* Resume In-Progress Timed Exams / Untimed Practice */}
            {(activeAttempts.length > 0 || practiceSessions.length > 0) && (
              <section aria-labelledby="continue-h" className="space-y-3">
                <h2 id="continue-h" className="text-lg font-bold">
                  Pick up where you left off
                </h2>
                <div className="grid gap-3 md:grid-cols-2">
                  {activeAttempts.map((a) => (
                    <Card
                      key={a.id}
                      className="flex items-center justify-between gap-4 border-primary/30 bg-primary-tint/30 p-4"
                    >
                      <div className="min-w-0">
                        <Badge tone="primary">In-progress timed exam</Badge>
                        <p className="mt-1.5 truncate font-bold">{a.title}</p>
                        <p className="text-xs text-muted telemetry">
                          Question {a.currentIndex + 1} of {a.questionCount}
                        </p>
                      </div>
                      <Link href={`/test/${a.id}`} className={buttonVariants({ size: "sm" })}>
                        <Timer className="size-4" aria-hidden="true" /> Resume
                      </Link>
                    </Card>
                  ))}
                  {practiceSessions.map((s) => {
                    const total = Math.max(s.questionCount, s.answeredCount);
                    const finished = total > 0 && s.answeredCount >= total;
                    return (
                      <Card key={s.id} className="flex items-center justify-between gap-4 p-4">
                        <div className="min-w-0">
                          <Badge tone={finished ? "success" : "secondary"}>
                            {finished ? "Practice complete" : "Practice"}
                          </Badge>
                          <p className="mt-1.5 truncate font-bold">{s.title}</p>
                          <p className="text-xs text-muted telemetry">
                            {s.answeredCount}/{total} done · {s.correctCount}✓
                          </p>
                        </div>
                        <Link
                          href={`/solve/${s.scopeKey}`}
                          className={buttonVariants({ variant: "outline", size: "sm" })}
                        >
                          <BookOpenCheck className="size-4" aria-hidden="true" />{" "}
                          {finished ? "Review" : "Continue"}
                        </Link>
                      </Card>
                    );
                  })}
                </div>
              </section>
            )}

            {/* First-time starter CTA */}
            {overview && overview.totalAnswered === 0 && starterExam && (
              <Card className="flex flex-col justify-between gap-4 border-primary/20 bg-primary-tint/30 p-6 sm:flex-row sm:items-center">
                <div>
                  <Badge tone="primary">Recommended first step</Badge>
                  <h2 className="mt-2 text-xl font-bold">Try {starterExam.title}</h2>
                  <p className="mt-1 text-sm text-muted telemetry">
                    {starterExam.questionCount} real Qs · {starterExam.durationMin} min · instant breakdown
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <StartAttemptButton request={{ kind: "exam", exam: starterExam.id, resume: true }}>
                    Start timed paper
                  </StartAttemptButton>
                  <Link
                    href={`/solve/exam/${starterExam.slug}`}
                    className={buttonVariants({ variant: "outline" })}
                  >
                    Practice
                  </Link>
                </div>
              </Card>
            )}

            {/* Subject Readiness & Weak Topics */}
            <div className="grid gap-6 lg:grid-cols-2">
              <Card className="p-5 sm:p-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold">Subject Readiness</h2>
                  <Link href="/progress" className="text-xs font-semibold text-primary hover:underline">
                    Full report →
                  </Link>
                </div>
                <div className="mt-4 space-y-4">
                  {(overview?.bySubject ?? []).map((s) => (
                    <div key={s.subjectId} className="space-y-1.5">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-semibold">{s.subjectName}</span>
                        <span className="text-xs text-muted telemetry">
                          {s.attempted > 0
                            ? `${s.accuracy}% (${s.correct}/${s.attempted})`
                            : `${s.totalQuestions} Qs in bank`}
                        </span>
                      </div>
                      <Meter value={s.accuracy ?? 0} label={`${s.subjectName} readiness`} />
                    </div>
                  ))}
                </div>
              </Card>

              <Card className="p-5 sm:p-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold">Weak Topics to Fix Next</h2>
                  <Link href="/progress" className="text-xs font-semibold text-primary hover:underline">
                    All topics →
                  </Link>
                </div>
                {!overview || overview.weakTopics.length === 0 ? (
                  <p className="mt-4 text-sm text-muted">
                    Answer at least 3 questions in any topic to surface weak-spot recommendations here.
                  </p>
                ) : (
                  <ul className="mt-4 space-y-2.5">
                    {overview.weakTopics.slice(0, 5).map((tp) => (
                      <li
                        key={tp.topicId}
                        className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-2/40 p-3"
                      >
                        <div className="min-w-0">
                          <Link
                            href={`/study/${tp.topicSlug}`}
                            className="block truncate text-sm font-semibold hover:text-primary"
                          >
                            {tp.topicName}
                          </Link>
                          <p className="text-xs text-muted telemetry">
                            {tp.accuracy}% accuracy · {tp.correct}/{tp.attempted} correct
                          </p>
                        </div>
                        <Link
                          href={`/solve/topic/${tp.topicSlug}`}
                          className={buttonVariants({ variant: "outline", size: "sm" })}
                        >
                          Drill
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            {/* Recent Attempts */}
            {overview && overview.recentAttempts.length > 0 && (
              <Card className="p-5 sm:p-6">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-bold">Recent Attempts</h2>
                  <Link href="/progress" className="text-xs font-semibold text-primary hover:underline">
                    View analytics →
                  </Link>
                </div>
                <ul className="mt-4 divide-y divide-border">
                  {overview.recentAttempts.map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-3 py-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{a.title}</p>
                        <p className="text-xs text-muted telemetry">
                          {formatDate(a.startedAt, "en")} · {a.kind.replaceAll("_", " ")} ·{" "}
                          {a.status === "submitted" && a.scoreTotal !== null && a.scoreMax !== null
                            ? `${fmtScore(a.scoreTotal)}/${fmtScore(a.scoreMax)} (${a.accuracy ?? 0}%)`
                            : a.status.replace("_", " ")}
                        </p>
                      </div>
                      {a.status === "submitted" ? (
                        <Link
                          href={`/results/${a.id}`}
                          className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary hover:underline"
                        >
                          Review
                          <ArrowRight className="size-3.5" aria-hidden="true" />
                        </Link>
                      ) : a.status === "in_progress" ? (
                        <Link
                          href={`/test/${a.id}`}
                          className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary hover:underline"
                        >
                          Resume
                          <ArrowRight className="size-3.5" aria-hidden="true" />
                        </Link>
                      ) : a.examId ? (
                        // Abandoned attempts can't be resumed; offer the paper to start fresh.
                        <Link
                          href={`/papers/${a.examId}`}
                          className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-muted hover:text-foreground hover:underline"
                        >
                          Open paper
                          <ArrowRight className="size-3.5" aria-hidden="true" />
                        </Link>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </Card>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <AppWorkspaceShell
      sidebarTitle="Prep Snapshot"
      collapsedLabel="Snapshot"
      sidebar={sidebarContent}
    >
      {mainContent}
    </AppWorkspaceShell>
  );
}
