"use client";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Flag,
  Grid2x2,
  Loader2,
  Lock,
  RotateCcw,
  Sparkles,
  Tag,
  X,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import type { AskAiTarget } from "@/components/ai/chips";
import { LazyAskAiPanel as AskAiPanel } from "@/components/ai/lazy";
import { ReportDialog } from "@/components/ai/report-dialog";
import { BookmarkButton } from "@/components/shared/bookmark-button";
import {
  DataTable,
  GroupStimulus,
  isAeChoiceFreeResponse,
  QuestionImages,
} from "@/components/shared/question-stimulus";
import { RichMathText } from "@/components/shared/rich-math-text";
import { SolutionCard } from "@/components/shared/solution-card";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { googleLoginUrl } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/http";
import { getQuestionSolution } from "@/lib/api/questions";
import {
  checkPracticeAnswer,
  deletePracticeSession,
  getPracticeSession,
  upsertPracticeSession,
} from "@/lib/api/practice";
import { formatDifficulty, formatQuestionType } from "@/lib/format";
import { useAppState } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import { latestVerdict } from "./practice-verdict";
import { useDraftSync } from "./use-draft-sync";
import type {
  GroupSolution,
  PracticeResult,
  Question,
  QuestionGroup,
  QuestionTaxonomyMap,
  Solution,
} from "@/types/api";

interface LocalPracticeEntry {
  selectedOptions: string[];
  answerText: string;
  /** Outcome recorded for the session (the first one; drives counts and Progress). */
  result: PracticeResult | null;
  /** Verdict of the latest check, shown to the student; may differ from the recorded one. */
  lastVerdict?: PracticeResult | null;
  solution?: Solution | null;
  groupSolution?: GroupSolution | null;
}

const AE_LABELS = ["A", "B", "C", "D", "E"] as const;

export function PracticeRunner({
  scopeKey,
  title,
  subtitle,
  exitHref,
  questions,
  groups,
  taxonomyMeta,
  sourceByExamId,
  paperScoped = false,
  allPapersHref,
  allPapersCount,
}: {
  scopeKey: string;
  title: string;
  subtitle?: string;
  exitHref: string;
  questions: Question[];
  groups: QuestionGroup[];
  taxonomyMeta?: QuestionTaxonomyMap;
  /** examId → paper title, for questions drawn from several papers. */
  sourceByExamId?: Record<string, string>;
  /** All questions come from one paper: label them by their number in that paper. */
  paperScoped?: boolean;
  /** Same topic/subtopic across every paper. */
  allPapersHref?: string;
  allPapersCount?: number;
}) {
  const pathname = usePathname();
  const user = useAppState((s) => s.user);
  const [index, setIndex] = useState(0);
  const [entries, setEntries] = useState<Record<string, LocalPracticeEntry>>({});
  const [checking, setChecking] = useState(false);
  const [errorBanner, setErrorBanner] = useState<"auth" | "premium" | string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [aiTarget, setAiTarget] = useState<AskAiTarget | null>(null);
  const [reportTarget, setReportTarget] = useState<{ id: string; title: string } | null>(null);

  const groupById = useMemo(() => {
    const map = new Map<string, QuestionGroup>();
    for (const g of groups) map.set(g.id, g);
    return map;
  }, [groups]);

  const userId = user?.id ?? null;
  const indexRef = useRef(0);
  indexRef.current = index;
  const questionIds = useMemo(() => questions.map((item) => item.id), [questions]);
  const markDraft = useDraftSync({
    enabled: Boolean(userId),
    scopeKey,
    title,
    questionIds,
    getCurrentIndex: () => indexRef.current,
  });

  // Hydrate the existing server session when signed in (once per user and scope).
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getPracticeSession(scopeKey)
      .then((sess) => {
        if (cancelled || !sess) return;
        const restored: Record<string, LocalPracticeEntry> = {};
        for (const [qid, e] of Object.entries(sess.entries)) {
          restored[qid] = {
            selectedOptions: e.selectedOptions ?? [],
            answerText: e.answerText ?? "",
            result: e.result ?? null,
          };
        }
        // Merge: anything the student touched before the session loaded wins.
        setEntries((curr) => ({ ...restored, ...curr }));
        // Restore by question id: the saved list may differ from today's (content changes, limits).
        const savedQid = sess.questionIds[sess.currentIndex || 0];
        const byId = savedQid ? questions.findIndex((item) => item.id === savedQid) : -1;
        setIndex(
          byId >= 0 ? byId : Math.min(sess.currentIndex || 0, Math.max(0, questions.length - 1)),
        );
      })
      .catch(() => {
        // Session doesn't exist yet; will be created on first check or navigation
      });
    return () => {
      cancelled = true;
    };
  }, [userId, scopeKey, questions]);

  const navigate = (nextIdx: number) => {
    const bounded = Math.max(0, Math.min(nextIdx, questions.length - 1));
    setIndex(bounded);
    setErrorBanner(null);
    if (user && questions.length > 0) {
      void upsertPracticeSession(scopeKey, {
        title,
        questionIds: questions.map((q) => q.id),
        currentIndex: bounded,
      }).catch(() => undefined);
    }
  };

  const updateEntry = (qid: string, updater: (prev: LocalPracticeEntry) => LocalPracticeEntry) => {
    setErrorBanner(null);
    setEntries((curr) => {
      const prev = curr[qid] ?? { selectedOptions: [], answerText: "", result: null };
      const next = updater(prev);
      if (
        next.answerText !== prev.answerText ||
        next.selectedOptions.join("|") !== prev.selectedOptions.join("|")
      ) {
        markDraft(qid, { selectedOptions: next.selectedOptions, answerText: next.answerText });
      }
      return { ...curr, [qid]: next };
    });
  };

  // A checked question restored from the server (after a reload or Continue) has no solution yet,
  // and without it neither the explanation nor the right/wrong option highlights can render.
  // Load it read-only (no re-check, so the recorded outcome stays), once per question.
  const currentId = questions[index]?.id;
  const currentChecked = currentId ? entries[currentId]?.result != null : false;
  const currentHasSolution = currentId ? Boolean(entries[currentId]?.solution) : false;
  const solutionRequested = useRef(new Set<string>());
  useEffect(() => {
    if (!userId || !currentId || !currentChecked || currentHasSolution) return;
    if (solutionRequested.current.has(currentId)) return;
    solutionRequested.current.add(currentId);
    getQuestionSolution(currentId)
      .then((res) =>
        setEntries((curr) => {
          const prev = curr[currentId];
          if (!prev || prev.solution) return curr;
          return {
            ...curr,
            [currentId]: { ...prev, solution: res.solution, groupSolution: res.groupSolution },
          };
        }),
      )
      .catch(() => {
        // Leave the "Show solution" button as the manual fallback.
        solutionRequested.current.delete(currentId);
      });
  }, [userId, currentId, currentChecked, currentHasSolution]);

  if (questions.length === 0) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center p-6 text-center">
        <Card className="w-full p-8">
          <h1 className="text-xl font-bold">No questions available</h1>
          <p className="mt-2 text-sm text-muted">This practice set has no questions to show yet.</p>
          <Link href={exitHref} className={buttonVariants({ className: "mt-6" })}>
            Go back
          </Link>
        </Card>
      </div>
    );
  }

  const q = questions[index];
  const group = groupById.get(q.groupId) ?? null;
  const entry = entries[q.id] ?? { selectedOptions: [], answerText: "", result: null };
  const emptyStem = !q.stem.trim();
  const isAeFree = isAeChoiceFreeResponse(q, group);
  const isOpenEndedOrError = q.answerType === "open_ended" || q.status === "question_error";
  const hasInput = entry.selectedOptions.length > 0 || entry.answerText.trim().length > 0;
  const checked = entry.result !== null;
  const shownVerdict = latestVerdict(entry);
  const verdict = shownVerdict ?? entry.result;
  const notCounted = Boolean(shownVerdict) && shownVerdict !== entry.result;

  const doneCount = questions.filter((item) => entries[item.id]?.result != null).length;
  const correctCount = questions.filter((item) => entries[item.id]?.result === "correct").length;

  const submitCheck = async (reveal: boolean) => {
    if (checking) return;
    setErrorBanner(null);
    if (!user) {
      setErrorBanner("auth");
      return;
    }
    if (!reveal && !isOpenEndedOrError && !hasInput) {
      setErrorBanner("Pick or enter an answer first, or click Show solution.");
      return;
    }

    setChecking(true);
    try {
      const res = await checkPracticeAnswer({
        questionId: q.id,
        selectedOptions: entry.selectedOptions,
        answerText: entry.answerText.trim() ? entry.answerText : null,
        reveal,
        scopeKey,
        sessionTitle: title,
      });
      setEntries((curr) => ({
        ...curr,
        [q.id]: {
          ...(curr[q.id] ?? { selectedOptions: [], answerText: "", result: null }),
          result: res.recordedResult,
          lastVerdict: res.result,
          solution: res.solution,
          groupSolution: res.groupSolution,
        },
      }));
      // Keep question list & currentIndex synced on the session
      void upsertPracticeSession(scopeKey, {
        title,
        questionIds: questions.map((item) => item.id),
        currentIndex: index,
      }).catch(() => undefined);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) setErrorBanner("auth");
        else if (err.code === "premium_required") setErrorBanner("premium");
        else setErrorBanner(err.message);
      } else {
        setErrorBanner("Could not check answer. Please try again.");
      }
    } finally {
      setChecking(false);
    }
  };

  // Already-checked question whose solution isn't loaded (e.g. after a reload): fetch it without
  // re-checking, so the recorded outcome isn't touched.
  const loadSolution = async () => {
    if (checking) return;
    setChecking(true);
    setErrorBanner(null);
    try {
      const res = await getQuestionSolution(q.id);
      setEntries((curr) => ({
        ...curr,
        [q.id]: {
          ...(curr[q.id] ?? { selectedOptions: [], answerText: "", result: null }),
          solution: res.solution,
          groupSolution: res.groupSolution,
        },
      }));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) setErrorBanner("auth");
      else if (err instanceof ApiError && err.code === "premium_required") setErrorBanner("premium");
      else setErrorBanner("Could not load the solution. Please try again.");
    } finally {
      setChecking(false);
    }
  };

  const handleReset = async () => {
    setResetOpen(false);
    setEntries({});
    setIndex(0);
    setErrorBanner(null);
    if (user) {
      await deletePracticeSession(scopeKey).catch(() => undefined);
    }
  };

  // Where this question sits in its original paper, so "Question 3 of 5" isn't confused with it.
  const paperQ = q.number != null ? `Q${q.number}` : null;
  const sourceTitle = sourceByExamId?.[q.examId];
  const qLabel =
    sourceTitle && !paperScoped
      ? `${sourceTitle} · Question ${q.number ?? index + 1}`
      : `Question ${q.number ?? index + 1}`;
  const sourceLabel = paperScoped
    ? paperQ && `Paper ${paperQ}`
    : sourceTitle
      ? paperQ
        ? `${sourceTitle} · ${paperQ}`
        : sourceTitle
      : null;
  const chosenForAi =
    entry.selectedOptions.length > 0
      ? entry.selectedOptions.join(",")
      : entry.answerText.trim() || null;

  const openAi = () => {
    setAiTarget({
      questionId: q.id,
      title: qLabel,
      chosen: chosenForAi,
      canExplainWrong: verdict === "wrong",
      answerType: q.answerType,
    });
  };

  const topicMeta = taxonomyMeta?.topics[q.topicId];
  const subtopicMeta = taxonomyMeta?.subtopics[q.subtopicId];
  const qTypeLabel = formatQuestionType(q.questionType);
  const correctOptionSet = new Set(entry.solution?.correctOptions ?? []);

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href={exitHref}
              aria-label="Exit practice"
              className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-foreground"
            >
              <X className="size-5" />
            </Link>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold leading-tight">{title}</p>
              <p className="truncate text-xs text-muted tabular">
                {doneCount}/{questions.length} checked · {correctCount} correct
                {subtitle ? ` · ${subtitle}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {allPapersHref && allPapersCount != null && (
              <Link
                href={allPapersHref}
                className="hidden text-xs font-semibold text-primary hover:underline sm:inline"
              >
                Practise across all papers ({allPapersCount}) →
              </Link>
            )}
            {doneCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setResetOpen(true)}
                className="hidden sm:inline-flex"
              >
                <RotateCcw className="size-4" aria-hidden="true" /> Reset
              </Button>
            )}
            <Button
              variant="outline"
              size="icon"
              className="lg:hidden"
              aria-label="Open question palette"
              onClick={() => setPaletteOpen(true)}
            >
              <Grid2x2 />
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-4 py-6 lg:grid-cols-[1fr_280px]">
        <main className="min-w-0 space-y-5">
          {/* Question Meta Header */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="secondary">Practice</Badge>
              <Badge tone="primary">
                Question {index + 1} of {questions.length}
              </Badge>
              {sourceLabel && (
                <span className="rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-muted telemetry">
                  {sourceLabel}
                </span>
              )}
              <Badge
                tone={
                  q.difficulty === "easy"
                    ? "success"
                    : q.difficulty === "hard"
                      ? "accent"
                      : "neutral"
                }
              >
                {formatDifficulty(q.difficulty)}
              </Badge>
              {qTypeLabel && (
                <span className="rounded-md border border-border bg-surface-2/60 px-2 py-0.5 text-[11px] font-medium text-muted">
                  {qTypeLabel}
                </span>
              )}
              {q.marksDisplay && (
                <span className="text-xs font-semibold text-muted telemetry">
                  {q.marksDisplay}
                </span>
              )}
              {q.status === "question_error" && (
                <Badge tone="accent">
                  <AlertTriangle className="size-3" aria-hidden="true" /> Question error
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-2">
              <BookmarkButton itemType="question" itemId={q.id} compact />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setReportTarget({ id: q.id, title: qLabel })}
              >
                <Flag className="size-4" aria-hidden="true" /> Report
              </Button>
            </div>
          </div>

          {topicMeta && (
            <div className="-mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted">
              <Tag className="size-3 shrink-0 text-primary/80" aria-hidden="true" />
              <Link
                href={`/study/${topicMeta.slug}`}
                className="rounded-md bg-surface-2 px-2 py-0.5 font-medium text-foreground/90 transition-colors hover:bg-primary-tint hover:text-primary"
              >
                {topicMeta.name}
              </Link>
              {subtopicMeta && subtopicMeta.name !== topicMeta.name && (
                <>
                  <span aria-hidden="true" className="text-muted/70">
                    ›
                  </span>
                  <span>{subtopicMeta.name}</span>
                </>
              )}
            </div>
          )}

          {/* Group Stimulus */}
          {group && <GroupStimulus group={group} hideInstruction={emptyStem} />}

          {/* Question Card */}
          <Card className="p-5 sm:p-6">
            <QuestionImages images={q.images} placement="above_stem" />
            {emptyStem ? (
              group?.instruction ? (
                <RichMathText
                  as="div"
                  text={group.instruction}
                  className="text-base font-medium leading-relaxed"
                />
              ) : (
                <p className="text-sm text-muted">Answer based on the shared stimulus above.</p>
              )
            ) : (
              <RichMathText as="div" text={q.stem} className="text-base leading-relaxed" />
            )}
            {q.table && <DataTable data={q.table} className="mt-4" />}
            <QuestionImages images={q.images} placement="below_stem" />

            {/* Answer Controls */}
            <div className="mt-6">
              {q.answerType === "single_choice" && (
                <div role="radiogroup" aria-label="Answer options" className="space-y-2.5">
                  {q.options.map((opt) => {
                    const selected = entry.selectedOptions.includes(opt.label);
                    const isRight = checked && correctOptionSet.has(opt.label);
                    const isWrongPick = checked && selected && !isRight && entry.solution;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() =>
                          updateEntry(q.id, (prev) => ({
                            ...prev,
                            selectedOptions: [opt.label],
                            result: null,
                          }))
                        }
                        className={cn(
                          "flex w-full items-start gap-3 rounded-xl border-2 px-4 py-3 text-left text-[15px] transition-colors",
                          isRight
                            ? "border-success bg-success-tint/60 font-medium"
                            : isWrongPick
                              ? "border-error bg-error-tint/60"
                              : selected
                                ? "border-primary bg-primary-tint font-medium"
                                : "border-border bg-surface hover:border-primary/40",
                        )}
                      >
                        <span
                          className={cn(
                            "mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border text-xs font-bold",
                            isRight
                              ? "border-success bg-success text-white"
                              : isWrongPick
                                ? "border-error bg-error text-white"
                                : selected
                                  ? "border-primary bg-primary text-primary-foreground"
                                  : "border-border text-muted",
                          )}
                        >
                          {opt.label}
                        </span>
                        <RichMathText text={opt.text || ""} className="leading-relaxed" />
                      </button>
                    );
                  })}
                </div>
              )}

              {q.answerType === "multi_choice" && (
                <div role="group" aria-label="Multiple choice options" className="space-y-2.5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                    Select all that apply
                  </p>
                  {q.options.map((opt) => {
                    const selected = entry.selectedOptions.includes(opt.label);
                    const isRight = checked && correctOptionSet.has(opt.label);
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        role="checkbox"
                        aria-checked={selected}
                        onClick={() =>
                          updateEntry(q.id, (prev) => ({
                            ...prev,
                            selectedOptions: selected
                              ? prev.selectedOptions.filter((x) => x !== opt.label)
                              : [...prev.selectedOptions, opt.label].sort(),
                            result: null,
                          }))
                        }
                        className={cn(
                          "flex w-full items-start gap-3 rounded-xl border-2 px-4 py-3 text-left text-[15px] transition-colors",
                          isRight
                            ? "border-success bg-success-tint/60 font-medium"
                            : selected
                              ? "border-primary bg-primary-tint font-medium"
                              : "border-border bg-surface hover:border-primary/40",
                        )}
                      >
                        <span
                          className={cn(
                            "mt-0.5 grid size-6 shrink-0 place-items-center rounded-md border text-xs font-bold",
                            selected
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border text-muted",
                          )}
                        >
                          {selected ? <Check className="size-3.5" /> : opt.label}
                        </span>
                        <RichMathText text={opt.text || ""} />
                      </button>
                    );
                  })}
                </div>
              )}

              {q.answerType === "free_response" && isAeFree && (
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                    Choose option A–E
                  </p>
                  <div className="flex flex-wrap gap-2.5">
                    {AE_LABELS.map((label) => {
                      const selected = entry.selectedOptions.includes(label);
                      return (
                        <button
                          key={label}
                          type="button"
                          aria-pressed={selected}
                          onClick={() =>
                            updateEntry(q.id, (prev) => ({
                              ...prev,
                              selectedOptions: [label],
                              answerText: label,
                              result: null,
                            }))
                          }
                          className={cn(
                            "grid size-12 place-items-center rounded-xl border-2 text-base font-bold transition-colors",
                            selected
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-border bg-surface hover:border-primary/50",
                          )}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {q.answerType === "free_response" && !isAeFree && (
                <div className="space-y-2">
                  <label htmlFor={`p-fr-${q.id}`} className="block text-sm font-semibold">
                    Your answer
                  </label>
                  <input
                    id={`p-fr-${q.id}`}
                    type="text"
                    value={entry.answerText}
                    onChange={(e) =>
                      updateEntry(q.id, (prev) => ({
                        ...prev,
                        answerText: e.target.value,
                        result: null,
                      }))
                    }
                    placeholder="Type your answer…"
                    className="h-12 w-full max-w-md rounded-xl border border-border bg-surface px-4 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
                  />
                </div>
              )}

              {q.answerType === "open_ended" && (
                <div className="space-y-2">
                  <label htmlFor={`p-essay-${q.id}`} className="block text-sm font-semibold">
                    Draft your response
                  </label>
                  <textarea
                    id={`p-essay-${q.id}`}
                    rows={6}
                    value={entry.answerText}
                    onChange={(e) =>
                      updateEntry(q.id, (prev) => ({ ...prev, answerText: e.target.value }))
                    }
                    placeholder="Draft your answer, then reveal the model approach…"
                    className="w-full rounded-xl border border-border bg-surface p-4 text-[15px] leading-relaxed outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
                  />
                </div>
              )}
            </div>

            {/* Action buttons */}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              {!isOpenEndedOrError && (
                <Button onClick={() => void submitCheck(false)} disabled={checking}>
                  {checking && <Loader2 className="animate-spin" aria-hidden="true" />}
                  Check answer
                </Button>
              )}
              <Button
                variant={isOpenEndedOrError ? "primary" : "outline"}
                onClick={() =>
                  void (checked && !entry.solution
                    ? loadSolution()
                    : submitCheck(isOpenEndedOrError ? false : true))
                }
                disabled={checking}
              >
                <Eye className="size-4" aria-hidden="true" />
                {isOpenEndedOrError ? "Show model approach" : "Show solution"}
              </Button>
            </div>

            {/* Error / Auth / Premium prompts */}
            {errorBanner === "auth" && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-2 p-4 text-sm">
                <p className="text-muted">Sign in to check answers, view solutions, and save progress.</p>
                <a
                  href={googleLoginUrl(pathname || "/practice")}
                  className={buttonVariants({ size: "sm" })}
                >
                  Continue with Google
                </a>
              </div>
            )}
            {errorBanner === "premium" && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/30 bg-accent-tint/40 p-4 text-sm">
                <p className="flex items-center gap-2 font-medium">
                  <Lock className="size-4 text-warning" aria-hidden="true" />
                  This question belongs to a Premium paper.
                </p>
                <Link href="/pricing" className={buttonVariants({ size: "sm" })}>
                  See plans
                </Link>
              </div>
            )}
            {errorBanner && errorBanner !== "auth" && errorBanner !== "premium" && (
              <p role="alert" className="mt-3 text-sm text-error">
                {errorBanner}
              </p>
            )}

            {/* Verdict + Solution */}
            {checked && (
              <div className="mt-6 space-y-4 border-t border-border pt-5">
                <div
                  className={cn(
                    "flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-bold",
                    verdict === "correct"
                      ? "bg-success-tint text-success"
                      : verdict === "wrong"
                        ? "bg-error-tint text-error"
                        : "bg-surface-2 text-foreground",
                  )}
                >
                  {verdict === "correct" ? (
                    <>
                      <CheckCircle2 className="size-5" aria-hidden="true" />
                      Correct!
                    </>
                  ) : verdict === "wrong" ? (
                    <>
                      <XCircle className="size-5" aria-hidden="true" />
                      Not quite right. Check the solution below.
                    </>
                  ) : verdict === "done" ? (
                    <>
                      <CheckCircle2 className="size-5 text-secondary" aria-hidden="true" />
                      Model approach opened.
                    </>
                  ) : (
                    <>
                      <Eye className="size-5 text-primary" aria-hidden="true" />
                      Solution revealed.
                    </>
                  )}
                </div>
                {notCounted && (
                  <p className="text-xs text-muted">
                    Your first outcome for this question (
                    {entry.result === "revealed" ? "solution revealed" : entry.result}) is what
                    counts toward your progress.
                  </p>
                )}

                {entry.solution ? (
                  <SolutionCard solution={entry.solution} groupSolution={entry.groupSolution} />
                ) : (
                  <p className="text-sm text-muted">
                    Click <strong>Show solution</strong> to load the full explanation for this saved entry.
                  </p>
                )}

                {/* Ask AI prompt */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border bg-surface px-3.5 py-2.5">
                  <p className="flex items-center gap-2 text-xs text-muted sm:text-sm">
                    <Sparkles className="size-4 shrink-0 text-primary" aria-hidden="true" />
                    <span>Not clear yet? Ask AI for a clearer walkthrough.</span>
                  </p>
                  <Button variant="outline" size="sm" onClick={openAi}>
                    <Sparkles className="size-3.5 text-primary" aria-hidden="true" />
                    Ask AI
                  </Button>
                </div>
              </div>
            )}
          </Card>

          {/* Navigation */}
          <div className="flex items-center justify-between gap-3 pt-1">
            <Button variant="outline" onClick={() => navigate(index - 1)} disabled={index === 0}>
              <ChevronLeft aria-hidden="true" /> Previous
            </Button>
            {index < questions.length - 1 ? (
              <Button onClick={() => navigate(index + 1)}>
                Next <ChevronRight aria-hidden="true" />
              </Button>
            ) : (
              <Link href={exitHref} className={buttonVariants()}>
                Finish practice
              </Link>
            )}
          </div>
        </main>

        {/* Desktop Palette */}
        <aside className="hidden lg:block">
          <Card className="sticky top-20 p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">Questions</h2>
              <span className="text-xs text-muted tabular">
                {doneCount}/{questions.length}
              </span>
            </div>
            <div className="mt-3 grid max-h-[55dvh] grid-cols-5 gap-1.5 overflow-y-auto pr-1">
              {questions.map((item, i) => {
                const res = entries[item.id]?.result;
                const current = i === index;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(i)}
                    className={cn(
                      "grid aspect-square place-items-center rounded-lg border text-xs font-semibold tabular transition-colors",
                      current && "ring-2 ring-primary ring-offset-1 ring-offset-background",
                      res === "correct"
                        ? "border-success bg-success-tint text-success"
                        : res === "wrong"
                          ? "border-error bg-error-tint text-error"
                          : res === "revealed" || res === "done"
                            ? "border-secondary bg-secondary-tint text-secondary"
                            : "border-border bg-surface text-muted hover:bg-surface-2",
                    )}
                  >
                    {i + 1}
                  </button>
                );
              })}
            </div>
          </Card>
        </aside>
      </div>

      {/* Mobile Palette Dialog */}
      <Dialog open={paletteOpen} onClose={() => setPaletteOpen(false)} title="Questions">
        <div className="mt-3 grid max-h-72 grid-cols-6 gap-2 overflow-y-auto">
          {questions.map((item, i) => {
            const res = entries[item.id]?.result;
            const current = i === index;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  navigate(i);
                  setPaletteOpen(false);
                }}
                className={cn(
                  "grid aspect-square place-items-center rounded-lg border text-xs font-semibold tabular",
                  current && "ring-2 ring-primary",
                  res === "correct"
                    ? "border-success bg-success-tint text-success"
                    : res === "wrong"
                      ? "border-error bg-error-tint text-error"
                      : res === "revealed" || res === "done"
                        ? "border-secondary bg-secondary-tint text-secondary"
                        : "border-border bg-surface text-muted",
                )}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
      </Dialog>

      {/* Reset Session Dialog */}
      <Dialog
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Reset this practice session?"
        description="This clears your saved answers for this practice scope. Your timed exam history is unaffected."
      >
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setResetOpen(false)}>
            Cancel
          </Button>
          <Button onClick={() => void handleReset()}>Reset session</Button>
        </div>
      </Dialog>

      <AskAiPanel
        target={aiTarget}
        onClose={() => {
          setAiTarget(null);
        }}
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
