"use client";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Flag,
  Grid2x2,
  Keyboard,
  Loader2,
  Lock,
  RotateCcw,
  Rows3,
  Sparkles,
  Square,
  Trophy,
  XCircle,
} from "lucide-react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import type { AskAiTarget } from "@/components/ai/chips";
import { LazyAskAiPanel as AskAiPanel } from "@/components/ai/lazy";
import { ReportDialog } from "@/components/ai/report-dialog";
import { ThemeToggle } from "@/components/layout/theme-toggle";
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
import { ApiError } from "@/lib/api/http";
import { getQuestionSolution } from "@/lib/api/questions";
import {
  checkPracticeAnswer,
  deletePracticeSession,
  getPracticeSession,
  upsertPracticeSession,
} from "@/lib/api/practice";
import { formatQuestionType } from "@/lib/format";
import { areOptionsCompact } from "@/lib/paper-sections";
import { useAppState } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import { latestVerdict } from "./practice-verdict";
import {
  countWords,
  DifficultyBadge,
  HeaderProgressBar,
  InlineAuthGate,
  SplitGroupLayout,
  stripDuplicateLeadingNumber,
} from "./runner-ui";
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
  solutionCollapsed?: boolean;
}

const AE_LABELS = ["A", "B", "C", "D", "E"] as const;

function splitScopedTitle(rawTitle: string): { primary: string; paperShort: string | null } {
  const sepIdx = rawTitle.indexOf(" · ");
  if (sepIdx === -1) return { primary: rawTitle, paperShort: null };
  const primary = rawTitle.slice(0, sepIdx).trim();
  const rest = rawTitle
    .slice(sepIdx + 3)
    .replace(/^IBA\s*\(DU\)\s*/i, "")
    .trim();
  return { primary, paperShort: rest || null };
}

interface FeedBlock {
  key: string;
  group: QuestionGroup | null;
  items: { q: Question; idx: number }[];
}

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
  // Show all questions together on one page by default for paper-scoped sets and small drills
  const defaultMode: "feed" | "focus" = paperScoped || questions.length <= 15 ? "feed" : "focus";
  const [viewMode, setViewMode] = useState<"feed" | "focus">(defaultMode);
  const [index, setIndex] = useState(0);
  const [navDir, setNavDir] = useState(1);
  const [showSummary, setShowSummary] = useState(false);
  const [activeVisibleQId, setActiveVisibleQId] = useState<string | null>(questions[0]?.id ?? null);
  const [highlightedQId, setHighlightedQId] = useState<string | null>(null);
  const [entries, setEntries] = useState<Record<string, LocalPracticeEntry>>({});
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [errorByQ, setErrorByQ] = useState<Record<string, "auth" | "premium" | string>>({});
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [aiTarget, setAiTarget] = useState<AskAiTarget | null>(null);
  const [reportTarget, setReportTarget] = useState<{ id: string; title: string } | null>(null);

  const groupById = useMemo(() => {
    const map = new Map<string, QuestionGroup>();
    for (const g of groups) map.set(g.id, g);
    return map;
  }, [groups]);

  // Group contiguous questions that share the same groupId so passages/puzzles appear once with SplitGroupLayout
  const feedBlocks = useMemo<FeedBlock[]>(() => {
    const blocks: FeedBlock[] = [];
    questions.forEach((item, idx) => {
      const grp = groupById.get(item.groupId) ?? null;
      const prev = blocks[blocks.length - 1];
      if (prev && grp && prev.group?.id === grp.id) {
        prev.items.push({ q: item, idx });
      } else {
        blocks.push({
          key: grp ? `${grp.id}-${idx}` : `q-${item.id}`,
          group: grp,
          items: [{ q: item, idx }],
        });
      }
    });
    return blocks;
  }, [questions, groupById]);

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
        setEntries((curr) => ({ ...restored, ...curr }));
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

  // Scroll-spy for active question highlight in Feed mode
  useEffect(() => {
    if (viewMode !== "feed" || showSummary || questions.length === 0) return;
    if (typeof IntersectionObserver === "undefined") return;
    const els = questions
      .map((item) => document.getElementById(`pq-${item.id}`))
      .filter((el): el is HTMLElement => Boolean(el));
    if (els.length === 0) return;

    const observer = new IntersectionObserver(
      (obsEntries) => {
        const visible = obsEntries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          const id = visible[0].target.id.replace(/^pq-/, "");
          setActiveVisibleQId(id);
        }
      },
      { rootMargin: "-110px 0px -55% 0px", threshold: 0.05 },
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [viewMode, showSummary, questions]);

  const navigate = useCallback(
    (nextIdx: number) => {
      const bounded = Math.max(0, Math.min(nextIdx, questions.length - 1));
      setNavDir(bounded >= indexRef.current ? 1 : -1);
      setShowSummary(false);
      setIndex(bounded);
      const targetQ = questions[bounded];
      if (viewMode === "feed" && targetQ) {
        setActiveVisibleQId(targetQ.id);
        window.setTimeout(() => {
          const el = document.getElementById(`pq-${targetQ.id}`);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            setHighlightedQId(targetQ.id);
            window.setTimeout(() => {
              setHighlightedQId((curr) => (curr === targetQ.id ? null : curr));
            }, 1400);
          }
        }, 40);
      }
      if (user && questions.length > 0) {
        void upsertPracticeSession(scopeKey, {
          title,
          questionIds: questions.map((item) => item.id),
          currentIndex: bounded,
        }).catch(() => undefined);
      }
    },
    [questions, scopeKey, title, user, viewMode],
  );

  const updateEntry = useCallback(
    (qid: string, updater: (prev: LocalPracticeEntry) => LocalPracticeEntry) => {
      setErrorByQ((prev) => {
        if (!prev[qid]) return prev;
        const copy = { ...prev };
        delete copy[qid];
        return copy;
      });
      setEntries((curr) => {
        const prev = curr[qid] ?? { selectedOptions: [], answerText: "", result: null };
        const next = updater(prev);
        if (
          next.answerText !== prev.answerText ||
          next.selectedOptions.join("|") !== prev.selectedOptions.join("|")
        ) {
          const qIdx = questions.findIndex((item) => item.id === qid);
          if (qIdx >= 0) indexRef.current = qIdx;
          markDraft(qid, { selectedOptions: next.selectedOptions, answerText: next.answerText });
        }
        return { ...curr, [qid]: next };
      });
    },
    [markDraft, questions],
  );

  // Load read-only solutions for restored checked entries (current question in Focus, all checked in Feed)
  const solutionTargets = useMemo(() => {
    if (viewMode === "feed") {
      return questions
        .filter((item) => entries[item.id]?.result != null && !entries[item.id]?.solution)
        .map((item) => item.id)
        .join(",");
    }
    const cur = questions[index];
    if (cur && entries[cur.id]?.result != null && !entries[cur.id]?.solution) return cur.id;
    return "";
  }, [viewMode, questions, index, entries]);

  const solutionRequested = useRef(new Set<string>());
  useEffect(() => {
    if (!userId || !solutionTargets) return;
    const ids = solutionTargets.split(",").filter((id) => !solutionRequested.current.has(id));
    if (ids.length === 0) return;
    for (const id of ids) solutionRequested.current.add(id);
    let i = 0;
    const worker = async () => {
      while (i < ids.length) {
        const id = ids[i++];
        try {
          const res = await getQuestionSolution(id);
          setEntries((curr) => {
            const prev = curr[id];
            if (!prev || prev.solution) return curr;
            return {
              ...curr,
              [id]: { ...prev, solution: res.solution, groupSolution: res.groupSolution },
            };
          });
        } catch {
          solutionRequested.current.delete(id);
        }
      }
    };
    void Promise.all([worker(), worker()]);
  }, [userId, solutionTargets]);

  const submitCheck = useCallback(
    async (targetQ: Question, qIdx: number, reveal: boolean) => {
      if (checkingId) return;
      setErrorByQ((prev) => {
        if (!prev[targetQ.id]) return prev;
        const copy = { ...prev };
        delete copy[targetQ.id];
        return copy;
      });

      const entry = entries[targetQ.id] ?? { selectedOptions: [], answerText: "", result: null };
      const isOpenEndedOrError =
        targetQ.answerType === "open_ended" || targetQ.status === "question_error";
      const hasInput = entry.selectedOptions.length > 0 || entry.answerText.trim().length > 0;

      if (!user) {
        setErrorByQ((prev) => ({ ...prev, [targetQ.id]: "auth" }));
        return;
      }
      if (!reveal && !isOpenEndedOrError && !hasInput) {
        setErrorByQ((prev) => ({
          ...prev,
          [targetQ.id]: "Pick or enter an answer first, or click Show solution.",
        }));
        return;
      }

      setCheckingId(targetQ.id);
      try {
        const res = await checkPracticeAnswer({
          questionId: targetQ.id,
          selectedOptions: entry.selectedOptions,
          answerText: entry.answerText.trim() ? entry.answerText : null,
          reveal,
          scopeKey,
          sessionTitle: title,
        });
        setEntries((curr) => ({
          ...curr,
          [targetQ.id]: {
            ...(curr[targetQ.id] ?? { selectedOptions: [], answerText: "", result: null }),
            result: res.recordedResult,
            lastVerdict: res.result,
            solution: res.solution,
            groupSolution: res.groupSolution,
            solutionCollapsed: false,
          },
        }));
        void upsertPracticeSession(scopeKey, {
          title,
          questionIds: questions.map((item) => item.id),
          currentIndex: qIdx,
        }).catch(() => undefined);
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.status === 401) setErrorByQ((prev) => ({ ...prev, [targetQ.id]: "auth" }));
          else if (err.code === "premium_required")
            setErrorByQ((prev) => ({ ...prev, [targetQ.id]: "premium" }));
          else setErrorByQ((prev) => ({ ...prev, [targetQ.id]: err.message }));
        } else {
          setErrorByQ((prev) => ({
            ...prev,
            [targetQ.id]: "Could not check answer. Please try again.",
          }));
        }
      } finally {
        setCheckingId(null);
      }
    },
    [checkingId, entries, user, scopeKey, title, questions],
  );

  const loadSolution = useCallback(
    async (targetQ: Question) => {
      if (checkingId) return;
      setCheckingId(targetQ.id);
      setErrorByQ((prev) => {
        if (!prev[targetQ.id]) return prev;
        const copy = { ...prev };
        delete copy[targetQ.id];
        return copy;
      });
      try {
        const res = await getQuestionSolution(targetQ.id);
        setEntries((curr) => ({
          ...curr,
          [targetQ.id]: {
            ...(curr[targetQ.id] ?? { selectedOptions: [], answerText: "", result: null }),
            solution: res.solution,
            groupSolution: res.groupSolution,
            solutionCollapsed: false,
          },
        }));
      } catch (err) {
        if (err instanceof ApiError && err.status === 401)
          setErrorByQ((prev) => ({ ...prev, [targetQ.id]: "auth" }));
        else if (err instanceof ApiError && err.code === "premium_required")
          setErrorByQ((prev) => ({ ...prev, [targetQ.id]: "premium" }));
        else
          setErrorByQ((prev) => ({
            ...prev,
            [targetQ.id]: "Could not load the solution. Please try again.",
          }));
      } finally {
        setCheckingId(null);
      }
    },
    [checkingId],
  );

  const focusQ = questions[index];

  // Keyboard shortcuts when in Focus (1-by-1) mode
  useEffect(() => {
    if (
      viewMode !== "focus" ||
      !focusQ ||
      showSummary ||
      paletteOpen ||
      resetOpen ||
      aiTarget ||
      reportTarget
    ) {
      return;
    }
    const group = groupById.get(focusQ.groupId) ?? null;
    const isAeFree = isAeChoiceFreeResponse(focusQ, group);
    const entry = entries[focusQ.id] ?? { selectedOptions: [], answerText: "", result: null };
    const isOpenEndedOrError =
      focusQ.answerType === "open_ended" || focusQ.status === "question_error";
    const hasInput = entry.selectedOptions.length > 0 || entry.answerText.trim().length > 0;
    const checked = entry.result !== null;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
        return;
      }

      if (e.key === "ArrowRight") {
        if (index < questions.length - 1) {
          e.preventDefault();
          navigate(index + 1);
        }
        return;
      }
      if (e.key === "ArrowLeft") {
        if (index > 0) {
          e.preventDefault();
          navigate(index - 1);
        }
        return;
      }

      if (
        focusQ.answerType === "single_choice" ||
        (focusQ.answerType === "free_response" && isAeFree)
      ) {
        const keyUpper = e.key.toUpperCase();
        const numIdx = Number(e.key) - 1;
        let picked: string | null = null;
        if (focusQ.answerType === "single_choice") {
          const matchByLabel = focusQ.options.find((o) => o.label.toUpperCase() === keyUpper);
          if (matchByLabel) picked = matchByLabel.label;
          else if (numIdx >= 0 && numIdx < focusQ.options.length)
            picked = focusQ.options[numIdx].label;
        } else if (isAeFree) {
          if ((AE_LABELS as readonly string[]).includes(keyUpper)) picked = keyUpper;
          else if (numIdx >= 0 && numIdx < AE_LABELS.length) picked = AE_LABELS[numIdx];
        }
        if (picked) {
          e.preventDefault();
          const finalPick = picked;
          updateEntry(focusQ.id, (prev) => ({
            ...prev,
            selectedOptions: [finalPick],
            answerText: isAeFree ? finalPick : prev.answerText,
            result: null,
          }));
          return;
        }
      }

      if (e.key === "Enter") {
        if (!checked && hasInput && !isOpenEndedOrError) {
          e.preventDefault();
          void submitCheck(focusQ, index, false);
        } else if (checked) {
          e.preventDefault();
          if (index < questions.length - 1) navigate(index + 1);
          else setShowSummary(true);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    viewMode,
    focusQ,
    showSummary,
    paletteOpen,
    resetOpen,
    aiTarget,
    reportTarget,
    index,
    questions.length,
    navigate,
    groupById,
    entries,
    updateEntry,
    submitCheck,
  ]);

  if (questions.length === 0 || !focusQ) {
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

  const doneCount = questions.filter((item) => entries[item.id]?.result != null).length;
  const correctCount = questions.filter((item) => entries[item.id]?.result === "correct").length;
  const wrongCount = questions.filter((item) => entries[item.id]?.result === "wrong").length;
  const accuracyPct = doneCount > 0 ? Math.round((correctCount / doneCount) * 100) : 0;

  const handleReset = async () => {
    setResetOpen(false);
    setEntries({});
    setErrorByQ({});
    setIndex(0);
    setShowSummary(false);
    if (user) {
      await deletePracticeSession(scopeKey).catch(() => undefined);
    }
  };

  const { primary: headerPrimaryTitle, paperShort } = splitScopedTitle(title);
  const firstWrongIdx = questions.findIndex((item) => entries[item.id]?.result === "wrong");
  const firstTopicMeta = Object.values(taxonomyMeta?.topics ?? {})[0];
  const primaryTopicSlug = taxonomyMeta?.topics[focusQ.topicId]?.slug ?? firstTopicMeta?.slug;
  const primaryTopicName = taxonomyMeta?.topics[focusQ.topicId]?.name ?? headerPrimaryTitle;

  const renderQuestionCard = (q: Question, qIdx: number, group: QuestionGroup | null) => {
    const entry = entries[q.id] ?? { selectedOptions: [], answerText: "", result: null };
    const emptyStem = !q.stem.trim();
    const isAeFree = isAeChoiceFreeResponse(q, group);
    const isOpenEndedOrError = q.answerType === "open_ended" || q.status === "question_error";
    const hasInput = entry.selectedOptions.length > 0 || entry.answerText.trim().length > 0;
    const checked = entry.result !== null;
    const shownVerdict = latestVerdict(entry);
    const verdict = shownVerdict ?? entry.result;
    const notCounted = Boolean(shownVerdict) && shownVerdict !== entry.result;
    const isChecking = checkingId === q.id;
    const qError = errorByQ[q.id];
    const correctOptionSet = new Set(entry.solution?.correctOptions ?? []);

    const paperQ = q.number != null ? `Q${q.number}` : null;
    const sourceTitle = sourceByExamId?.[q.examId];
    const qLabel =
      sourceTitle && !paperScoped
        ? `${sourceTitle} · Question ${q.number ?? qIdx + 1}`
        : `Question ${q.number ?? qIdx + 1}`;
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
    const compactOptions = q.answerType === "single_choice" && areOptionsCompact(q.options);
    const cleanedStem =
      q.answerType === "open_ended" && q.number != null
        ? stripDuplicateLeadingNumber(q.stem, q.number)
        : q.stem;

    return (
      <Card
        key={q.id}
        id={`pq-${q.id}`}
        className={cn(
          "scroll-mt-24 overflow-hidden transition-shadow",
          highlightedQId === q.id && "ring-2 ring-primary ring-offset-2 ring-offset-background",
        )}
      >
        {/* Unified Compact Question Header Inside Card */}
        <div className="border-b border-border/70 bg-surface-2/35 px-4 py-3 sm:px-6">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 sm:gap-2">
              <span className="inline-flex items-center rounded-lg bg-primary-tint px-2 py-0.5 text-xs font-bold text-primary tabular">
                Q{qIdx + 1} / {questions.length}
              </span>
              {sourceLabel && (
                <span className="rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-muted tabular">
                  {sourceLabel}
                </span>
              )}
              <DifficultyBadge difficulty={q.difficulty} />
              {q.marksDisplay && (
                <span className="text-xs font-semibold text-muted tabular">{q.marksDisplay}</span>
              )}
              {q.status === "question_error" && (
                <Badge tone="accent">
                  <AlertTriangle className="size-3" aria-hidden="true" /> Question error
                </Badge>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <BookmarkButton itemType="question" itemId={q.id} compact />
              <Button
                variant="ghost"
                size="sm"
                aria-label="Report issue"
                onClick={() => setReportTarget({ id: q.id, title: qLabel })}
                className="px-2"
              >
                <Flag className="size-3.5" aria-hidden="true" />
                <span className="hidden sm:inline xl:hidden 2xl:inline">Report</span>
              </Button>
            </div>
          </div>

          {(qTypeLabel || topicMeta) && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <span className="min-w-0 truncate">
                {qTypeLabel}
                {qTypeLabel && (subtopicMeta || topicMeta) ? " · " : ""}
                {subtopicMeta?.name ?? topicMeta?.name}
              </span>
              {topicMeta && (
                <Link
                  href={`/study/${topicMeta.slug}`}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] font-semibold text-foreground/85 transition-colors hover:border-primary/40 hover:bg-primary-tint hover:text-primary"
                >
                  <BookOpen className="size-3 text-primary" aria-hidden="true" />
                  <span>Study guide</span>
                </Link>
              )}
            </div>
          )}
        </div>

        <div className="p-4 sm:p-6">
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
            <RichMathText
              as="div"
              text={cleanedStem}
              className="text-[15px] leading-relaxed text-foreground sm:text-base"
            />
          )}
          {q.table && <DataTable data={q.table} className="mt-4" />}
          <QuestionImages images={q.images} placement="below_stem" />

          {/* Answer Controls */}
          <div className={cn(emptyStem ? "mt-2" : "mt-5")}>
            {q.answerType === "single_choice" && (
              <div
                role="radiogroup"
                aria-label={`Answer options for ${qLabel}`}
                className={cn("grid gap-2", compactOptions ? "sm:grid-cols-2" : "grid-cols-1")}
              >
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
                        "flex w-full items-start gap-3 rounded-xl border px-3.5 py-2.5 text-left text-[15px] transition-all",
                        isRight
                          ? "border-success bg-success-tint/60 font-medium"
                          : isWrongPick
                            ? "border-error bg-error-tint/60"
                            : selected
                              ? "border-primary bg-primary-tint font-medium shadow-xs"
                              : "border-border bg-surface hover:border-primary/40 hover:bg-surface-2/40",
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
              <div
                role="group"
                aria-label={`Multiple choice options for ${qLabel}`}
                className="space-y-2"
              >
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
                        "flex w-full items-start gap-3 rounded-xl border px-3.5 py-2.5 text-left text-[15px] transition-colors",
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
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Choose option A–E
                </p>
                <div className="flex flex-wrap gap-2">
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
                          "grid size-11 place-items-center rounded-xl border-2 text-sm font-bold transition-colors",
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
              <div className="space-y-1.5">
                <label htmlFor={`p-fr-${q.id}`} className="block text-xs font-semibold text-muted">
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
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && hasInput && !checked) {
                      e.preventDefault();
                      void submitCheck(q, qIdx, false);
                    }
                  }}
                  placeholder="Type your answer…"
                  className="h-11 w-full max-w-md rounded-xl border border-border bg-surface px-3.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
                />
              </div>
            )}

            {q.answerType === "open_ended" && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor={`p-essay-${q.id}`}
                    className="block text-xs font-semibold text-muted"
                  >
                    Draft your response
                  </label>
                  <span className="text-xs text-muted tabular">
                    {countWords(entry.answerText)} words
                  </span>
                </div>
                <textarea
                  id={`p-essay-${q.id}`}
                  rows={5}
                  value={entry.answerText}
                  onChange={(e) =>
                    updateEntry(q.id, (prev) => ({
                      ...prev,
                      answerText: e.target.value,
                    }))
                  }
                  placeholder="Draft your answer, then reveal the model approach…"
                  className="w-full rounded-xl border border-border bg-surface p-3.5 text-sm leading-relaxed outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
                />
              </div>
            )}
          </div>

          {/* Smart Action Buttons */}
          <div className="mt-5 flex flex-wrap items-center gap-2">
            {!isOpenEndedOrError && (
              <Button
                size="sm"
                variant={hasInput ? "primary" : "outline"}
                onClick={() => void submitCheck(q, qIdx, false)}
                disabled={isChecking}
                className={cn(!hasInput && "text-muted")}
              >
                {isChecking && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
                Check answer
              </Button>
            )}
            {checked && entry.solution ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  updateEntry(q.id, (prev) => ({
                    ...prev,
                    solutionCollapsed: !prev.solutionCollapsed,
                  }))
                }
              >
                {entry.solutionCollapsed ? (
                  <>
                    <Eye className="size-3.5" aria-hidden="true" /> Show solution
                  </>
                ) : (
                  <>
                    <EyeOff className="size-3.5" aria-hidden="true" /> Hide solution
                  </>
                )}
              </Button>
            ) : (
              <Button
                size="sm"
                variant={isOpenEndedOrError ? "primary" : "outline"}
                onClick={() =>
                  void (checked
                    ? loadSolution(q)
                    : submitCheck(q, qIdx, isOpenEndedOrError ? false : true))
                }
                disabled={isChecking}
              >
                {isChecking && (isOpenEndedOrError || checked) && (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                )}
                <Eye className="size-3.5" aria-hidden="true" />
                {isOpenEndedOrError ? "Show model approach" : "Show solution"}
              </Button>
            )}
          </div>

          {/* Error / Auth / Premium prompts */}
          {qError === "auth" && <InlineAuthGate nextPath={pathname || "/practice"} />}
          {qError === "premium" && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/30 bg-accent-tint/40 p-3.5 text-sm">
              <p className="flex items-center gap-2 font-medium">
                <Lock className="size-4 text-warning" aria-hidden="true" />
                This question belongs to a Premium paper.
              </p>
              <Link href="/pricing" className={buttonVariants({ size: "sm" })}>
                See plans
              </Link>
            </div>
          )}
          {qError && qError !== "auth" && qError !== "premium" && (
            <p role="alert" className="mt-2.5 text-sm text-error">
              {qError}
            </p>
          )}

          {/* Animated Verdict + Solution */}
          <AnimatePresence>
            {checked && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="mt-5 space-y-3 border-t border-border pt-4"
              >
                <div
                  className={cn(
                    "flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-bold",
                    verdict === "correct"
                      ? "bg-success-tint text-success"
                      : verdict === "wrong"
                        ? "bg-error-tint text-error"
                        : "bg-surface-2 text-foreground",
                  )}
                >
                  {verdict === "correct" ? (
                    <>
                      <CheckCircle2 className="size-4" aria-hidden="true" />
                      Correct!
                    </>
                  ) : verdict === "wrong" ? (
                    <>
                      <XCircle className="size-4" aria-hidden="true" />
                      Not quite right. Check the solution below.
                    </>
                  ) : verdict === "done" ? (
                    <>
                      <CheckCircle2 className="size-4 text-secondary" aria-hidden="true" />
                      Model approach opened.
                    </>
                  ) : (
                    <>
                      <Eye className="size-4 text-primary" aria-hidden="true" />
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

                {!entry.solutionCollapsed && (
                  <>
                    {entry.solution ? (
                      <SolutionCard solution={entry.solution} groupSolution={entry.groupSolution} />
                    ) : (
                      <p className="text-sm text-muted">
                        Click <strong>Show solution</strong> to load the full explanation for this
                        saved entry.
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
                  </>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </Card>
    );
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-dvh flex-col bg-background">
        {/* Clean Sticky Top Bar with Feed | Focus Switcher + Progress Edge */}
        <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-4">
            <div className="flex min-w-0 items-center gap-2">
              <Link
                href={exitHref}
                aria-label={paperScoped ? "Back to paper" : "Exit practice"}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">{paperScoped ? "Paper" : "Back"}</span>
              </Link>
              <span className="h-5 w-px shrink-0 bg-border" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-bold leading-tight text-foreground">
                  {headerPrimaryTitle}
                </p>
                <p className="truncate text-[11px] text-muted tabular sm:text-xs">
                  {paperShort ? `${paperShort} · ` : ""}
                  {doneCount}/{questions.length} checked
                  {doneCount > 0 ? ` · ${correctCount} correct` : ""}
                  {!paperShort && subtitle ? ` · ${subtitle}` : ""}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {/* Feed (All at once) vs Focus (1-by-1) Mode Switcher */}
              {questions.length > 1 && (
                <div
                  role="group"
                  aria-label="Question layout mode"
                  className="hidden rounded-lg bg-surface-2 p-0.5 text-xs font-semibold sm:inline-flex"
                >
                  <button
                    type="button"
                    aria-pressed={viewMode === "feed"}
                    onClick={() => {
                      setShowSummary(false);
                      setViewMode("feed");
                    }}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md px-2 py-1 transition-colors",
                      viewMode === "feed"
                        ? "bg-surface text-foreground shadow-xs"
                        : "text-muted hover:text-foreground",
                    )}
                  >
                    <Rows3 className="size-3.5" aria-hidden="true" />
                    <span>All</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={viewMode === "focus"}
                    onClick={() => {
                      const activeIdx = activeVisibleQId
                        ? questions.findIndex((item) => item.id === activeVisibleQId)
                        : index;
                      setIndex(activeIdx >= 0 ? activeIdx : 0);
                      setShowSummary(false);
                      setViewMode("focus");
                      window.scrollTo({ top: 0, behavior: "instant" });
                    }}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md px-2 py-1 transition-colors",
                      viewMode === "focus"
                        ? "bg-surface text-foreground shadow-xs"
                        : "text-muted hover:text-foreground",
                    )}
                  >
                    <Square className="size-3.5" aria-hidden="true" />
                    <span>1-by-1</span>
                  </button>
                </div>
              )}

              {allPapersHref && allPapersCount != null && (
                <Link
                  href={allPapersHref}
                  className="hidden items-center gap-1 rounded-lg border border-primary/25 bg-primary-tint/70 px-2.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary-tint md:inline-flex"
                >
                  <span>All papers ({allPapersCount})</span>
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              )}
              {doneCount > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setResetOpen(true)}
                  className="hidden lg:inline-flex"
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" /> Reset
                </Button>
              )}
              <ThemeToggle />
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
          <HeaderProgressBar completed={doneCount} total={questions.length} />
        </header>

        <div className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-4 py-5 sm:py-6 lg:grid-cols-[1fr_280px]">
          <main className="min-w-0 space-y-5">
            <AnimatePresence mode="wait" initial={false}>
              {showSummary ? (
                /* End-of-Topic Completion Summary Screen */
                <motion.div
                  key="practice-summary"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                >
                  <Card className="p-6 sm:p-8">
                    <div className="flex flex-col items-center text-center">
                      <div className="grid size-14 place-items-center rounded-2xl bg-primary-tint text-primary">
                        <Trophy className="size-7" aria-hidden="true" />
                      </div>
                      <h1 className="mt-4 font-display text-xl font-bold sm:text-2xl">
                        {doneCount === questions.length
                          ? "Topic set complete!"
                          : "Practice set summary"}
                      </h1>
                      <p className="mt-1 text-sm text-muted">
                        {headerPrimaryTitle}
                        {paperShort ? ` · ${paperShort}` : ""}
                      </p>

                      <dl className="mt-6 grid w-full max-w-md grid-cols-3 gap-2.5">
                        <div className="rounded-xl bg-surface-2/80 p-3">
                          <dt className="text-[11px] font-medium text-muted">Checked</dt>
                          <dd className="mt-0.5 text-lg font-bold text-foreground tabular">
                            {doneCount}/{questions.length}
                          </dd>
                        </div>
                        <div className="rounded-xl bg-success-tint/70 p-3">
                          <dt className="text-[11px] font-medium text-muted">Correct</dt>
                          <dd className="mt-0.5 text-lg font-bold text-success tabular">
                            {correctCount}
                          </dd>
                        </div>
                        <div className="rounded-xl bg-primary-tint/70 p-3">
                          <dt className="text-[11px] font-medium text-muted">Accuracy</dt>
                          <dd className="mt-0.5 text-lg font-bold text-primary tabular">
                            {doneCount > 0 ? `${accuracyPct}%` : "—"}
                          </dd>
                        </div>
                      </dl>

                      {/* Clickable per-question review strip */}
                      <div className="mt-5 flex flex-wrap justify-center gap-1.5">
                        {questions.map((item, i) => {
                          const res = entries[item.id]?.result;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => navigate(i)}
                              className={cn(
                                "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold tabular transition-colors hover:border-primary/50",
                                res === "correct"
                                  ? "border-success/50 bg-success-tint text-success"
                                  : res === "wrong"
                                    ? "border-error/50 bg-error-tint text-error"
                                    : res === "revealed" || res === "done"
                                      ? "border-secondary/50 bg-secondary-tint text-secondary"
                                      : "border-border bg-surface text-muted",
                              )}
                            >
                              <span>Q{i + 1}</span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Primary Actionable Next Steps */}
                      <div className="mt-6 flex w-full max-w-md flex-col gap-2.5">
                        {allPapersHref && allPapersCount != null && (
                          <Link
                            href={allPapersHref}
                            className={buttonVariants({ className: "w-full" })}
                          >
                            <span>
                              Practise all {allPapersCount} {primaryTopicName} questions
                            </span>
                            <ArrowRight className="size-4" aria-hidden="true" />
                          </Link>
                        )}

                        <div className="grid gap-2.5 sm:grid-cols-2">
                          {primaryTopicSlug && (
                            <Link
                              href={`/study/${primaryTopicSlug}`}
                              className={buttonVariants({ variant: "outline", className: "w-full" })}
                            >
                              <BookOpen className="size-4 text-primary" aria-hidden="true" />
                              <span>Study guide</span>
                            </Link>
                          )}
                          {wrongCount > 0 && firstWrongIdx >= 0 ? (
                            <Button
                              variant="outline"
                              className="w-full"
                              onClick={() => navigate(firstWrongIdx)}
                            >
                              <RotateCcw className="size-4 text-error" aria-hidden="true" />
                              <span>Review {wrongCount} wrong</span>
                            </Button>
                          ) : (
                            <Link
                              href={exitHref}
                              className={buttonVariants({ variant: "outline", className: "w-full" })}
                            >
                              <ArrowLeft className="size-4" aria-hidden="true" />
                              <span>Back to paper</span>
                            </Link>
                          )}
                        </div>

                        {wrongCount > 0 && (
                          <Link
                            href={exitHref}
                            className="mt-1 text-xs font-semibold text-muted hover:text-foreground hover:underline"
                          >
                            Back to paper breakdown
                          </Link>
                        )}
                      </div>
                    </div>
                  </Card>
                </motion.div>
              ) : viewMode === "feed" ? (
                /* Feed Mode: All Questions Rendered Together on One Page */
                <motion.div
                  key="practice-feed"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-6"
                >
                  {feedBlocks.map((block) => {
                    const visibleItem = block.items.find((it) => it.q.id === activeVisibleQId);
                    if (block.group) {
                      return (
                        <SplitGroupLayout
                          key={block.key}
                          group={block.group}
                          questionCount={block.items.length}
                          activeBlankNumber={visibleItem?.q.number ?? block.items[0]?.q.number ?? null}
                        >
                          {block.items.map(({ q, idx }) => renderQuestionCard(q, idx, block.group))}
                        </SplitGroupLayout>
                      );
                    }
                    return (
                      <div key={block.key} className="space-y-4">
                        {block.items.map(({ q, idx }) => renderQuestionCard(q, idx, null))}
                      </div>
                    );
                  })}

                  {/* Bottom Feed Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                    <Link href={exitHref} className={buttonVariants({ variant: "outline" })}>
                      <ArrowLeft className="size-4" aria-hidden="true" />
                      <span>{paperScoped ? "Back to paper" : "Exit practice"}</span>
                    </Link>

                    <Button onClick={() => setShowSummary(true)}>
                      Finish &amp; review <CheckCircle2 className="size-4" aria-hidden="true" />
                    </Button>
                  </div>

                  {/* Mobile-Visible Bridge to All Papers Bank */}
                  {allPapersHref && allPapersCount != null && (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary-tint/45 px-3.5 py-2.5 text-xs md:hidden">
                      <span className="font-medium text-foreground">
                        Want more {primaryTopicName} practice?
                      </span>
                      <Link
                        href={allPapersHref}
                        className="inline-flex shrink-0 items-center gap-1 font-bold text-primary hover:underline"
                      >
                        <span>All {allPapersCount} Qs</span>
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  )}
                </motion.div>
              ) : (
                /* Focus Mode: One-Question-at-a-Time Drill */
                <motion.div
                  key={focusQ.id}
                  initial={{ opacity: 0, x: navDir * 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: navDir * -10 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-4"
                >
                  {(() => {
                    const group = groupById.get(focusQ.groupId) ?? null;
                    const emptyStem = !focusQ.stem.trim();
                    const isAeFree = isAeChoiceFreeResponse(focusQ, group);
                    return (
                      <>
                        {group && (
                          <GroupStimulus
                            group={group}
                            hideInstruction={emptyStem}
                            activeBlankNumber={focusQ.number ?? null}
                          />
                        )}
                        {renderQuestionCard(focusQ, index, group)}

                        {/* Navigation + Context-Aware Keyboard Hint */}
                        <div className="flex items-center justify-between gap-3 pt-1">
                          <Button
                            variant="outline"
                            onClick={() => navigate(index - 1)}
                            disabled={index === 0}
                          >
                            <ChevronLeft aria-hidden="true" /> Previous
                          </Button>

                          <span className="hidden items-center gap-1.5 text-[11px] text-muted lg:inline-flex">
                            <Keyboard className="size-3.5" aria-hidden="true" />
                            <span>
                              {focusQ.answerType === "single_choice" || isAeFree
                                ? "A–E select · Enter check/next · ← → switch"
                                : focusQ.answerType !== "open_ended"
                                  ? "Enter check · ← → switch"
                                  : "← → switch"}
                            </span>
                          </span>

                          {index < questions.length - 1 ? (
                            <Button onClick={() => navigate(index + 1)}>
                              Next <ChevronRight aria-hidden="true" />
                            </Button>
                          ) : (
                            <Button onClick={() => setShowSummary(true)}>
                              Finish &amp; review{" "}
                              <CheckCircle2 className="size-4" aria-hidden="true" />
                            </Button>
                          )}
                        </div>
                      </>
                    );
                  })()}

                  {/* Mobile-Visible Bridge to All Papers Bank */}
                  {allPapersHref && allPapersCount != null && (
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary-tint/45 px-3.5 py-2.5 text-xs md:hidden">
                      <span className="font-medium text-foreground">
                        Want more {primaryTopicName} practice?
                      </span>
                      <Link
                        href={allPapersHref}
                        className="inline-flex shrink-0 items-center gap-1 font-bold text-primary hover:underline"
                      >
                        <span>All {allPapersCount} Qs</span>
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </main>

          {/* Desktop Palette Sidebar */}
          <aside className="hidden lg:block">
            <div className="sticky top-20 space-y-4">
              <Card className="p-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-bold uppercase tracking-wide text-muted">
                    Questions
                  </h2>
                  <span className="text-xs font-semibold text-foreground tabular">
                    {doneCount}/{questions.length}
                  </span>
                </div>
                {/* Extra p-1 prevents overflow-y-auto from clipping active ring-2 */}
                <div className="mt-2.5 grid max-h-[52dvh] grid-cols-5 gap-1.5 overflow-y-auto p-1">
                  {questions.map((item, i) => {
                    const e = entries[item.id];
                    const res = e?.result;
                    const hasDraft =
                      !res &&
                      Boolean(e && (e.selectedOptions.length > 0 || e.answerText.trim().length > 0));
                    const current =
                      !showSummary &&
                      (viewMode === "focus" ? i === index : activeVisibleQId === item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigate(i)}
                        aria-label={`Question ${i + 1}`}
                        className={cn(
                          "grid aspect-square place-items-center rounded-lg border text-xs font-semibold tabular transition-all",
                          current && "ring-2 ring-primary ring-offset-1 ring-offset-surface",
                          res === "correct"
                            ? "border-success bg-success-tint text-success"
                            : res === "wrong"
                              ? "border-error bg-error-tint text-error"
                              : res === "revealed" || res === "done"
                                ? "border-secondary bg-secondary-tint text-secondary"
                                : hasDraft
                                  ? "border-primary/60 bg-primary-tint/50 text-primary"
                                  : "border-border bg-surface text-muted hover:bg-surface-2 hover:text-foreground",
                        )}
                      >
                        {i + 1}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-border pt-3 text-xs text-muted">
                  <span>Accuracy</span>
                  <span className="font-semibold text-foreground tabular">
                    {doneCount > 0 ? `${accuracyPct}% (${correctCount}/${doneCount})` : "—"}
                  </span>
                </div>

                <Button
                  size="sm"
                  variant="outline"
                  className="mt-3 w-full"
                  onClick={() => setShowSummary(true)}
                >
                  <Trophy className="size-3.5 text-primary" aria-hidden="true" />
                  <span>Set summary</span>
                </Button>
              </Card>

              {allPapersHref && allPapersCount != null && (
                <Card className="p-4">
                  <p className="text-xs font-bold text-foreground">Go beyond this paper</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    Drill all {allPapersCount} {primaryTopicName} questions across every IBA past
                    paper.
                  </p>
                  <Link
                    href={allPapersHref}
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                      className: "mt-3 w-full",
                    })}
                  >
                    <span>Practise all {allPapersCount} Qs</span>
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </Card>
              )}
            </div>
          </aside>
        </div>

        {/* Mobile Palette Dialog */}
        <Dialog open={paletteOpen} onClose={() => setPaletteOpen(false)} title="Questions">
          {questions.length > 1 && (
            <div className="mt-3 flex items-center justify-between rounded-xl bg-surface-2/70 p-2.5">
              <span className="text-xs font-semibold text-foreground">Layout mode</span>
              <div className="inline-flex rounded-lg bg-surface p-0.5 text-xs font-semibold ring-1 ring-border">
                <button
                  type="button"
                  onClick={() => {
                    setViewMode("feed");
                    setShowSummary(false);
                    setPaletteOpen(false);
                  }}
                  className={cn(
                    "rounded-md px-2.5 py-1",
                    viewMode === "feed" ? "bg-primary text-primary-foreground" : "text-muted",
                  )}
                >
                  All on page
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setViewMode("focus");
                    setShowSummary(false);
                    setPaletteOpen(false);
                  }}
                  className={cn(
                    "rounded-md px-2.5 py-1",
                    viewMode === "focus" ? "bg-primary text-primary-foreground" : "text-muted",
                  )}
                >
                  1-by-1
                </button>
              </div>
            </div>
          )}

          <div className="mt-3 grid max-h-72 grid-cols-6 gap-2 overflow-y-auto p-1">
            {questions.map((item, i) => {
              const e = entries[item.id];
              const res = e?.result;
              const hasDraft =
                !res &&
                Boolean(e && (e.selectedOptions.length > 0 || e.answerText.trim().length > 0));
              const current =
                !showSummary && (viewMode === "focus" ? i === index : activeVisibleQId === item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setPaletteOpen(false);
                    navigate(i);
                  }}
                  className={cn(
                    "grid aspect-square place-items-center rounded-lg border text-xs font-semibold tabular",
                    current && "ring-2 ring-primary ring-offset-1 ring-offset-surface",
                    res === "correct"
                      ? "border-success bg-success-tint text-success"
                      : res === "wrong"
                        ? "border-error bg-error-tint text-error"
                        : res === "revealed" || res === "done"
                          ? "border-secondary bg-secondary-tint text-secondary"
                          : hasDraft
                            ? "border-primary/60 bg-primary-tint/50 text-primary"
                            : "border-border bg-surface text-muted",
                  )}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
          {allPapersHref && allPapersCount != null && (
            <div className="mt-4 border-t border-border pt-3">
              <Link
                href={allPapersHref}
                onClick={() => setPaletteOpen(false)}
                className={buttonVariants({ variant: "outline", size: "sm", className: "w-full" })}
              >
                <span>Practise across all papers ({allPapersCount})</span>
                <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
          )}
          {doneCount > 0 && (
            <div className="mt-2.5">
              <Button
                variant="ghost"
                size="sm"
                className="w-full"
                onClick={() => {
                  setPaletteOpen(false);
                  setResetOpen(true);
                }}
              >
                <RotateCcw className="size-3.5" aria-hidden="true" /> Reset session
              </Button>
            </div>
          )}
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
    </MotionConfig>
  );
}
