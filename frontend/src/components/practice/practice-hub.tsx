"use client";
import {
  BookOpenCheck,
  PlayCircle,
  RotateCcw,
  SlidersHorizontal,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { AppWorkspaceShell } from "@/components/app/app-workspace-shell";
import { StartAttemptButton } from "@/components/exam/start-attempt-button";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { listPracticeSessions } from "@/lib/api/practice";
import { searchQuestions } from "@/lib/api/questions";
import { useAppState } from "@/lib/store/app-store";
import type {
  Difficulty,
  ExamSummary,
  PracticeSessionSummary,
  Program,
  TaxonomyEnumsOut,
  TaxonomyTreeOut,
} from "@/types/api";

export function PracticeHub({
  exams,
  tree,
  enums,
}: {
  exams: ExamSummary[];
  tree: TaxonomyTreeOut;
  enums: TaxonomyEnumsOut;
}) {
  const user = useAppState((s) => s.user);
  const [sessions, setSessions] = useState<PracticeSessionSummary[]>([]);
  const [mistakeErr, setMistakeErr] = useState<string | null>(null);
  const [customErr, setCustomErr] = useState<string | null>(null);

  // Custom drill builder state
  const [program, setProgram] = useState<Program | "">("");
  const [subject, setSubject] = useState<string>("");
  const [topic, setTopic] = useState<string>("");
  const [difficulty, setDifficulty] = useState<Difficulty | "">("");
  const [limit, setLimit] = useState<number>(20);
  const [matchingCount, setMatchingCount] = useState<number | null>(null);
  const [countLoading, setCountLoading] = useState(false);

  useEffect(() => {
    if (!user) {
      setSessions([]);
      return;
    }
    let cancelled = false;
    listPracticeSessions()
      .then((list) => {
        if (!cancelled) setSessions(list);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user]);

  // Live matching question count preview from /api/v1/questions
  useEffect(() => {
    let cancelled = false;
    setCountLoading(true);
    searchQuestions({
      program: program || undefined,
      subject: subject || undefined,
      topic: topic || undefined,
      difficulty: difficulty || undefined,
      limit: 1,
      offset: 0,
    })
      .then((res) => {
        if (!cancelled) setMatchingCount(res.total);
      })
      .catch(() => {
        if (!cancelled) setMatchingCount(null);
      })
      .finally(() => {
        if (!cancelled) setCountLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [program, subject, topic, difficulty]);

  const availableTopics = useMemo(() => {
    return tree.subjects
      .filter((s) => !subject || s.slug === subject)
      .flatMap((s) => s.modules.flatMap((m) => m.topics))
      .filter((tp) => !tp.studyOnly && tp.questionCount > 0);
  }, [tree, subject]);

  const totalBankQs = useMemo(
    () => tree.subjects.reduce((sum, s) => sum + s.questionCount, 0),
    [tree],
  );

  const sidebarContent = (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="px-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
          Training Modes
        </p>
        <a
          href="#custom-drill"
          className="flex items-center justify-between rounded-lg bg-primary-tint px-2.5 py-2 text-xs font-semibold text-primary"
        >
          <span>Custom Timed Drill</span>
          <span className="telemetry">
            {matchingCount !== null ? matchingCount.toLocaleString() : totalBankQs.toLocaleString()}
          </span>
        </a>
        <a
          href="#mistake-retry"
          className="flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-surface-2"
        >
          <span>Retry Mistakes</span>
          <RotateCcw className="size-3.5 text-muted" aria-hidden="true" />
        </a>
        <a
          href="#quick-sprints"
          className="flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-semibold text-foreground hover:bg-surface-2"
        >
          <span>Quick Timed Sprints</span>
          <Zap className="size-3.5 text-warning" aria-hidden="true" />
        </a>
      </div>

      {/* Active Untimed Sessions */}
      <div className="space-y-2 border-t border-border pt-3">
        <div className="flex items-center justify-between px-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted">
            Practice Sessions
          </p>
          <span className="text-[11px] text-muted telemetry">{sessions.length}</span>
        </div>
        {sessions.length === 0 ? (
          <p className="px-1.5 text-xs text-muted">
            Start practising any paper or topic to resume it here.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {sessions.slice(0, 6).map((s) => (
              <li key={s.id}>
                <Link
                  href={`/solve/${s.scopeKey}`}
                  className="block rounded-lg bg-surface-2/70 p-2.5 transition-colors hover:bg-surface-2"
                >
                  <p className="truncate text-xs font-semibold">{s.title}</p>
                  <p className="mt-0.5 text-[11px] text-muted telemetry">
                    {s.answeredCount}/{s.questionCount || s.answeredCount} done · {s.correctCount}✓
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Quick Links to Past Questions & Study */}
      <div className="space-y-1 border-t border-border pt-3">
        <p className="px-1.5 text-[11px] font-bold uppercase tracking-wider text-muted">
          Full Archive
        </p>
        <Link
          href="/papers"
          className="flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-semibold text-muted hover:bg-surface-2 hover:text-foreground"
        >
          <span>All Past Questions</span>
          <span className="telemetry">{exams.length}</span>
        </Link>
        <Link
          href="/study"
          className="flex items-center justify-between rounded-lg px-2.5 py-2 text-xs font-semibold text-muted hover:bg-surface-2 hover:text-foreground"
        >
          <span>Study Syllabus</span>
          <span className="telemetry">{tree.subjects.length} subj</span>
        </Link>
      </div>
    </div>
  );

  const sprints = [
    {
      title: "Math Speed Sprint",
      meta: "15 Qs · 15 min",
      desc: "Timed quantitative set drawn across high-yield IBA math topics.",
      request: {
        kind: "custom" as const,
        filters: { subject: "mathematics" },
        limit: 15,
        shuffle: true,
        durationSec: 15 * 60,
        title: "Math Speed Sprint (15 Qs)",
      },
    },
    {
      title: "Language & Vocab Blitz",
      meta: "20 Qs · 15 min",
      desc: "Fast grammar, usage, and vocabulary drill under exam timing.",
      request: {
        kind: "custom" as const,
        filters: { subject: "language" },
        limit: 20,
        shuffle: true,
        durationSec: 15 * 60,
        title: "Language & Vocab Blitz (20 Qs)",
      },
    },
    {
      title: "Analytical Logic Sprint",
      meta: "12 Qs · 15 min",
      desc: "Critical reasoning, data sufficiency, and timed puzzle practice.",
      request: {
        kind: "custom" as const,
        filters: { subject: "analytical" },
        limit: 12,
        shuffle: true,
        durationSec: 15 * 60,
        title: "Analytical Logic Sprint (12 Qs)",
      },
    },
  ];

  return (
    <AppWorkspaceShell
      sidebarTitle="Practice Modes"
      collapsedLabel="Practice"
      sidebar={sidebarContent}
    >
      <div className="space-y-8">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-primary">
            Focused Training
          </p>
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl">Practice Hub</h1>
          <p className="mt-1 text-sm text-muted">
            Build custom timed drills from the {totalBankQs.toLocaleString()}-question bank, retry your mistakes, or run quick timed sprints.
          </p>
        </div>

        {/* Custom Drill Builder + Mistake Retry */}
        <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
          <Card id="custom-drill" className="scroll-mt-24 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="size-5 text-primary" aria-hidden="true" />
                <h2 className="text-lg font-bold">Custom Timed Drill</h2>
              </div>
              <Badge tone="secondary" className="telemetry">
                {countLoading
                  ? "Counting…"
                  : matchingCount !== null
                    ? `${matchingCount.toLocaleString()} matching Qs`
                    : `${totalBankQs.toLocaleString()} Qs in bank`}
              </Badge>
            </div>
            <p className="mt-1 text-xs text-muted">
              Combine program, subject, topic, and difficulty filters to build a tailored drill.
            </p>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <label className="text-xs font-semibold text-muted">
                Program
                <select
                  value={program}
                  onChange={(e) => setProgram(e.target.value as Program | "")}
                  className="mt-1 block h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm font-normal text-foreground"
                >
                  <option value="">All programs</option>
                  {enums.programs.map((p) => (
                    <option key={p} value={p}>
                      {p.toUpperCase()}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs font-semibold text-muted">
                Subject
                <select
                  value={subject}
                  onChange={(e) => {
                    setSubject(e.target.value);
                    setTopic("");
                  }}
                  className="mt-1 block h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm font-normal text-foreground"
                >
                  <option value="">All subjects</option>
                  {tree.subjects.map((s) => (
                    <option key={s.id} value={s.slug}>
                      {s.name} ({s.questionCount})
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs font-semibold text-muted">
                Topic
                <select
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="mt-1 block h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm font-normal text-foreground"
                >
                  <option value="">Any topic</option>
                  {availableTopics.map((tp) => (
                    <option key={tp.id} value={tp.slug}>
                      {tp.name} ({tp.questionCount})
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs font-semibold text-muted">
                Difficulty
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as Difficulty | "")}
                  className="mt-1 block h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm font-normal text-foreground"
                >
                  <option value="">Any difficulty</option>
                  {enums.difficulties.map((d) => (
                    <option key={d} value={d}>
                      {d[0].toUpperCase() + d.slice(1)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-xs font-semibold text-muted">
                Questions
                <select
                  value={limit}
                  onChange={(e) => setLimit(Number(e.target.value))}
                  className="mt-1 block h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm font-normal text-foreground"
                >
                  {[10, 15, 20, 30].map((n) => (
                    <option key={n} value={n}>
                      {n} questions ({n} min)
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {customErr && (
              <p role="alert" className="mt-3 text-sm text-error">
                {customErr}
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <StartAttemptButton
                onError={setCustomErr}
                disabled={matchingCount === 0}
                request={{
                  kind: "custom",
                  filters: {
                    program: program || undefined,
                    subject: subject || undefined,
                    topic: topic || undefined,
                    difficulty: difficulty || undefined,
                  },
                  limit,
                  shuffle: true,
                  durationSec: limit * 60,
                  title: topic
                    ? `Custom Drill · ${availableTopics.find((t) => t.slug === topic)?.name ?? topic}`
                    : subject
                      ? `Custom ${subject[0].toUpperCase() + subject.slice(1)} Drill`
                      : "Custom Mixed Drill",
                }}
              >
                <PlayCircle className="size-4" aria-hidden="true" />
                Start {limit}-question drill
              </StartAttemptButton>
              {matchingCount === 0 && (
                <span className="text-xs text-error">
                  No questions match this filter combination.
                </span>
              )}
            </div>
          </Card>

          {/* Mistake Retry Card */}
          <Card id="mistake-retry" className="flex scroll-mt-24 flex-col justify-between p-5 sm:p-6">
            <div>
              <div className="flex items-center gap-2">
                <RotateCcw className="size-5 text-secondary" aria-hidden="true" />
                <h2 className="text-lg font-bold">Retry Recent Mistakes</h2>
              </div>
              <p className="mt-2 text-sm text-muted">
                Re-attempt up to 20 questions you missed across your submitted timed exams until you clear them.
              </p>
              {mistakeErr && (
                <p role="alert" className="mt-3 text-sm text-error">
                  {mistakeErr}
                </p>
              )}
            </div>
            <StartAttemptButton
              variant="outline"
              className="mt-5 w-full"
              onError={setMistakeErr}
              request={{ kind: "mistake_retry", limit: 20, shuffle: true }}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              Launch mistake retry
            </StartAttemptButton>
          </Card>
        </div>

        {/* Quick Timed Sprints */}
        <section id="quick-sprints" aria-labelledby="sprints-h" className="scroll-mt-24">
          <div className="mb-3.5 flex items-baseline justify-between gap-2">
            <div>
              <h2 id="sprints-h" className="text-lg font-bold">
                Quick Timed Sprints
              </h2>
              <p className="text-xs text-muted">
                1-click 15-minute sets designed for daily exam pacing.
              </p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {sprints.map((sp) => (
              <Card key={sp.title} className="flex flex-col justify-between p-5">
                <div>
                  <span className="text-xs font-bold text-primary telemetry">{sp.meta}</span>
                  <h3 className="mt-1 text-base font-bold">{sp.title}</h3>
                  <p className="mt-1 text-xs text-muted">{sp.desc}</p>
                </div>
                <StartAttemptButton
                  variant="outline"
                  size="sm"
                  className="mt-4 w-full"
                  request={sp.request}
                >
                  <Zap className="size-3.5" aria-hidden="true" />
                  Start sprint
                </StartAttemptButton>
              </Card>
            ))}
          </div>
        </section>

        {/* Resume Untimed Sessions (also visible in main canvas on mobile) */}
        {sessions.length > 0 && (
          <section aria-labelledby="resume-h" className="lg:hidden">
            <h2 id="resume-h" className="mb-3 text-lg font-bold">
              Continue practice
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {sessions.slice(0, 4).map((s) => (
                <Card key={s.id} className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{s.title}</p>
                    <p className="mt-0.5 text-xs text-muted telemetry">
                      {s.answeredCount}/{s.questionCount || s.answeredCount} done · {s.correctCount}✓
                    </p>
                  </div>
                  <Link
                    href={`/solve/${s.scopeKey}`}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    <BookOpenCheck className="size-4" aria-hidden="true" />
                    Resume
                  </Link>
                </Card>
              ))}
            </div>
          </section>
        )}
      </div>
    </AppWorkspaceShell>
  );
}
