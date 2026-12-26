"use client";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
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
  Scale,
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
import { formatQuestionType, fmtScore } from "@/lib/format";
import {
  areOptionsCompact,
  formatPartHeading,
  fullSectionTitle,
  groupSectionsByPart,
  romanPart,
  shortSectionTitle,
} from "@/lib/paper-sections";
import { useAppState } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import { latestVerdict } from "./practice-verdict";
import {
  countWords,
  DifficultyBadge,
  getSectionAccentColor,
  HeaderProgressBar,
  InlineAuthGate,
  isRedundantNumberLabel,
  SectionTabBar,
  SplitGroupLayout,
  stripDuplicateLeadingNumber,
} from "./runner-ui";
import { useDraftSync } from "./use-draft-sync";
import type {
  ExamDetail,
  GroupSolution,
  PracticeResult,
  Question,
  QuestionGroup,
  QuestionTaxonomyMap,
  SectionDetail,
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
type PaletteFilter = "all" | "unchecked" | "wrong";

export function PaperSectionRunner({
  scopeKey,
  exam,
  sections,
  exitHref,
  initialSectionId,
  taxonomyMeta,
}: {
  scopeKey: string;
  exam: ExamDetail;
  sections: SectionDetail[];
  exitHref: string;
  initialSectionId?: string;
  taxonomyMeta?: QuestionTaxonomyMap;
}) {
  const pathname = usePathname();
  const user = useAppState((s) => s.user);

  const initialSecIdx = useMemo(() => {
    if (!initialSectionId) return 0;
    const found = sections.findIndex((s) => s.id === initialSectionId || s.slug === initialSectionId);
    return found >= 0 ? found : 0;
  }, [sections, initialSectionId]);

  const [sectionIdx, setSectionIdx] = useState(initialSecIdx);
  const [viewMode, setViewMode] = useState<"feed" | "focus">("feed");
  const [focusIdx, setFocusIdx] = useState(0);
  const [paletteFilter, setPaletteFilter] = useState<PaletteFilter>("all");
  const [activeVisibleQId, setActiveVisibleQId] = useState<string | null>(null);
  const [entries, setEntries] = useState<Record<string, LocalPracticeEntry>>({});
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [errorByQ, setErrorByQ] = useState<Record<string, "auth" | "premium" | string>>({});
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [highlightedQId, setHighlightedQId] = useState<string | null>(null);
  const [aiTarget, setAiTarget] = useState<AskAiTarget | null>(null);
  const [reportTarget, setReportTarget] = useState<{ id: string; title: string } | null>(null);

  const partGroups = useMemo(() => groupSectionsByPart(sections), [sections]);
  const hasMultipleParts = partGroups.length > 1;

  const groupById = useMemo(() => {
    const map = new Map<string, QuestionGroup>();
    for (const g of exam.groups) map.set(g.id, g);
    return map;
  }, [exam.groups]);

  const questionById = useMemo(() => {
    const map = new Map<string, Question>();
    for (const q of exam.questions) map.set(q.id, q);
    return map;
  }, [exam.questions]);

  const scopedQuestions = useMemo(() => {
    const out: Question[] = [];
    for (const sec of sections) {
      for (const gid of sec.groupIds) {
        const g = groupById.get(gid);
        if (!g) continue;
        for (const qid of g.questionIds) {
          const q = questionById.get(qid);
          if (q) out.push(q);
        }
      }
    }
    return out;
  }, [sections, groupById, questionById]);

  const questionGlobalIndex = useMemo(() => {
    const map = new Map<string, number>();
    scopedQuestions.forEach((q, idx) => map.set(q.id, idx));
    return map;
  }, [scopedQuestions]);

  const questionsBySectionId = useMemo(() => {
    const map = new Map<string, Question[]>();
    for (const sec of sections) {
      const list: Question[] = [];
      for (const gid of sec.groupIds) {
        const g = groupById.get(gid);
        if (!g) continue;
        for (const qid of g.questionIds) {
          const q = questionById.get(qid);
          if (q) list.push(q);
        }
      }
      map.set(sec.id, list);
    }
    return map;
  }, [sections, groupById, questionById]);

  const sessionTitle =
    sections.length === 1 && sections[0].label
      ? `${sections[0].label} · ${exam.title}`
      : exam.title;

  const userId = user?.id ?? null;
  const lastDraftQid = useRef<string | null>(null);
  const scopedQuestionIds = useMemo(() => scopedQuestions.map((q) => q.id), [scopedQuestions]);
  const markDraft = useDraftSync({
    enabled: Boolean(userId),
    scopeKey,
    title: sessionTitle,
    questionIds: scopedQuestionIds,
    getCurrentIndex: () =>
      lastDraftQid.current ? (questionGlobalIndex.get(lastDraftQid.current) ?? 0) : 0,
  });

  // Hydrate existing server practice session when signed in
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
        if (!initialSectionId && sess.currentIndex > 0 && scopedQuestions[sess.currentIndex]) {
          const targetSecId = scopedQuestions[sess.currentIndex].sectionId;
          const targetSecIdx = sections.findIndex((s) => s.id === targetSecId);
          if (targetSecIdx >= 0) setSectionIdx(targetSecIdx);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [userId, scopeKey, initialSectionId, scopedQuestions, sections]);

  const safeSectionIdx = Math.min(sectionIdx, Math.max(0, sections.length - 1));
  const activeSection = sections[safeSectionIdx];
  const activeSecId = activeSection?.id;
  const activeSectionQuestions = useMemo(
    () => (activeSecId ? (questionsBySectionId.get(activeSecId) ?? []) : []),
    [activeSecId, questionsBySectionId],
  );

  // Load read-only solutions for restored checked entries in the active section
  const missingSolutionIds = activeSectionQuestions
    .filter((q) => entries[q.id]?.result != null && !entries[q.id]?.solution)
    .map((q) => q.id)
    .join(",");
  const solutionRequested = useRef(new Set<string>());
  useEffect(() => {
    if (!userId || !missingSolutionIds) return;
    const ids = missingSolutionIds.split(",").filter((id) => !solutionRequested.current.has(id));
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
    void Promise.all([worker(), worker(), worker()]);
  }, [userId, missingSolutionIds]);

  // Scroll-spy for active question highlight in Feed mode
  useEffect(() => {
    if (viewMode !== "feed" || activeSectionQuestions.length === 0) return;
    if (typeof IntersectionObserver === "undefined") return;
    const els = activeSectionQuestions
      .map((q) => document.getElementById(`q-${q.id}`))
      .filter((el): el is HTMLElement => Boolean(el));
    if (els.length === 0) return;

    setActiveVisibleQId(activeSectionQuestions[0].id);
    const observer = new IntersectionObserver(
      (obsEntries) => {
        const visible = obsEntries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible.length > 0) {
          const id = visible[0].target.id.replace(/^q-/, "");
          setActiveVisibleQId(id);
        }
      },
      { rootMargin: "-120px 0px -55% 0px", threshold: 0.05 },
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [viewMode, activeSectionQuestions]);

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
          lastDraftQid.current = qid;
          markDraft(qid, { selectedOptions: next.selectedOptions, answerText: next.answerText });
        }
        return { ...curr, [qid]: next };
      });
    },
    [markDraft],
  );

  const submitCheck = useCallback(
    async (q: Question, reveal: boolean) => {
      if (checkingId) return;
      setErrorByQ((prev) => {
        if (!prev[q.id]) return prev;
        const copy = { ...prev };
        delete copy[q.id];
        return copy;
      });

      const entry = entries[q.id] ?? { selectedOptions: [], answerText: "", result: null };
      const isOpenEndedOrError = q.answerType === "open_ended" || q.status === "question_error";
      const hasInput = entry.selectedOptions.length > 0 || entry.answerText.trim().length > 0;

      if (!user) {
        setErrorByQ((prev) => ({ ...prev, [q.id]: "auth" }));
        return;
      }
      if (!reveal && !isOpenEndedOrError && !hasInput) {
        setErrorByQ((prev) => ({
          ...prev,
          [q.id]: "Pick or enter an answer first, or click Show solution.",
        }));
        return;
      }

      setCheckingId(q.id);
      try {
        const res = await checkPracticeAnswer({
          questionId: q.id,
          selectedOptions: entry.selectedOptions,
          answerText: entry.answerText.trim() ? entry.answerText : null,
          reveal,
          scopeKey,
          sessionTitle,
        });
        setEntries((curr) => ({
          ...curr,
          [q.id]: {
            ...(curr[q.id] ?? { selectedOptions: [], answerText: "", result: null }),
            result: res.recordedResult,
            lastVerdict: res.result,
            solution: res.solution,
            groupSolution: res.groupSolution,
            solutionCollapsed: false,
          },
        }));
        void upsertPracticeSession(scopeKey, {
          title: sessionTitle,
          questionIds: scopedQuestions.map((item) => item.id),
          currentIndex: questionGlobalIndex.get(q.id) ?? 0,
        }).catch(() => undefined);
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.status === 401) setErrorByQ((prev) => ({ ...prev, [q.id]: "auth" }));
          else if (err.code === "premium_required")
            setErrorByQ((prev) => ({ ...prev, [q.id]: "premium" }));
          else setErrorByQ((prev) => ({ ...prev, [q.id]: err.message }));
        } else {
          setErrorByQ((prev) => ({
            ...prev,
            [q.id]: "Could not check answer. Please try again.",
          }));
        }
      } finally {
        setCheckingId(null);
      }
    },
    [checkingId, entries, user, scopeKey, sessionTitle, scopedQuestions, questionGlobalIndex],
  );

  // Keyboard shortcuts when in Focus (1-by-1) mode
  const safeFocusIdx = Math.min(focusIdx, Math.max(0, activeSectionQuestions.length - 1));
  const focusQ = viewMode === "focus" ? activeSectionQuestions[safeFocusIdx] : null;
  useEffect(() => {
    if (viewMode !== "focus" || !focusQ || paletteOpen || resetOpen || summaryOpen || aiTarget || reportTarget) {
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
        if (safeFocusIdx < activeSectionQuestions.length - 1) {
          e.preventDefault();
          setFocusIdx(safeFocusIdx + 1);
        }
        return;
      }
      if (e.key === "ArrowLeft") {
        if (safeFocusIdx > 0) {
          e.preventDefault();
          setFocusIdx(safeFocusIdx - 1);
        }
        return;
      }

      if (focusQ.answerType === "single_choice" || (focusQ.answerType === "free_response" && isAeFree)) {
        const keyUpper = e.key.toUpperCase();
        const numIdx = Number(e.key) - 1;
        let picked: string | null = null;
        if (focusQ.answerType === "single_choice") {
          const match = focusQ.options.find((o) => o.label.toUpperCase() === keyUpper);
          if (match) picked = match.label;
          else if (numIdx >= 0 && numIdx < focusQ.options.length) picked = focusQ.options[numIdx].label;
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
          void submitCheck(focusQ, false);
        } else if (checked && safeFocusIdx < activeSectionQuestions.length - 1) {
          e.preventDefault();
          setFocusIdx(safeFocusIdx + 1);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    viewMode,
    focusQ,
    safeFocusIdx,
    activeSectionQuestions.length,
    paletteOpen,
    resetOpen,
    summaryOpen,
    aiTarget,
    reportTarget,
    groupById,
    entries,
    updateEntry,
    submitCheck,
  ]);

  if (sections.length === 0 || scopedQuestions.length === 0 || !activeSection) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center p-6 text-center">
        <Card className="w-full p-8">
          <h1 className="text-xl font-bold">No questions available</h1>
          <p className="mt-2 text-sm text-muted">This past paper has no questions to show yet.</p>
          <Link href={exitHref} className={buttonVariants({ className: "mt-6" })}>
            Go back
          </Link>
        </Card>
      </div>
    );
  }

  const activeGroups = activeSection.groupIds
    .map((gid) => groupById.get(gid))
    .filter((g): g is QuestionGroup => Boolean(g));
  const activeAccent = getSectionAccentColor(activeSection.subjectSlug, safeSectionIdx);

  const totalDone = scopedQuestions.filter((q) => entries[q.id]?.result != null).length;
  const totalCorrect = scopedQuestions.filter((q) => entries[q.id]?.result === "correct").length;
  const totalWrong = scopedQuestions.filter((q) => entries[q.id]?.result === "wrong").length;
  const accuracyPct = totalDone > 0 ? Math.round((totalCorrect / totalDone) * 100) : 0;

  const selectSection = (nextIdx: number, scrollTop = true) => {
    const bounded = Math.max(0, Math.min(nextIdx, sections.length - 1));
    setSectionIdx(bounded);
    setFocusIdx(0);
    setPaletteFilter("all");
    if (scrollTop) {
      // Reset reliably even after deep scroll on long sections like Mathematics
      window.scrollTo({ top: 0, behavior: "instant" });
      requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "instant" }));
    }
    const firstQ = (questionsBySectionId.get(sections[bounded].id) ?? [])[0];
    if (user && firstQ) {
      const gIdx = questionGlobalIndex.get(firstQ.id) ?? 0;
      void upsertPracticeSession(scopeKey, {
        title: sessionTitle,
        questionIds: scopedQuestions.map((item) => item.id),
        currentIndex: gIdx,
      }).catch(() => undefined);
    }
  };

  const jumpToQuestion = (qid: string) => {
    if (viewMode === "focus") {
      const idx = activeSectionQuestions.findIndex((q) => q.id === qid);
      if (idx >= 0) setFocusIdx(idx);
      return;
    }
    const el = document.getElementById(`q-${qid}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setActiveVisibleQId(qid);
      setHighlightedQId(qid);
      window.setTimeout(() => {
        setHighlightedQId((curr) => (curr === qid ? null : curr));
      }, 1500);
    }
  };

  const jumpToFirstWrong = () => {
    for (let sIdx = 0; sIdx < sections.length; sIdx++) {
      const qs = questionsBySectionId.get(sections[sIdx].id) ?? [];
      const wrongQ = qs.find((q) => entries[q.id]?.result === "wrong");
      if (wrongQ) {
        setSummaryOpen(false);
        setSectionIdx(sIdx);
        setPaletteFilter("wrong");
        if (viewMode === "focus") {
          const idx = qs.findIndex((q) => q.id === wrongQ.id);
          if (idx >= 0) setFocusIdx(idx);
        } else {
          window.setTimeout(() => jumpToQuestion(wrongQ.id), 120);
        }
        return;
      }
    }
  };

  const loadSolution = async (q: Question) => {
    if (checkingId) return;
    setCheckingId(q.id);
    try {
      const res = await getQuestionSolution(q.id);
      setEntries((curr) => ({
        ...curr,
        [q.id]: {
          ...(curr[q.id] ?? { selectedOptions: [], answerText: "", result: null }),
          solution: res.solution,
          groupSolution: res.groupSolution,
          solutionCollapsed: false,
        },
      }));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setErrorByQ((prev) => ({ ...prev, [q.id]: "auth" }));
      } else if (err instanceof ApiError && err.code === "premium_required") {
        setErrorByQ((prev) => ({ ...prev, [q.id]: "premium" }));
      } else {
        setErrorByQ((prev) => ({
          ...prev,
          [q.id]: "Could not load the solution. Please try again.",
        }));
      }
    } finally {
      setCheckingId(null);
    }
  };

  const handleReset = async () => {
    setResetOpen(false);
    setEntries({});
    setErrorByQ({});
    setSectionIdx(initialSecIdx);
    setFocusIdx(0);
    setPaletteFilter("all");
    if (user) {
      await deletePracticeSession(scopeKey).catch(() => undefined);
    }
  };

  const activePartGroup = partGroups.find((g) => g.partNo === activeSection.partNo);
  const activePartEyebrow =
    !activeSection.label?.trim() && activeSection.partLabel?.trim()
      ? `Part ${romanPart(activeSection.partNo)}`
      : activePartGroup?.partHeading ??
        formatPartHeading(activeSection.partNo, activeSection.partLabel);
  const showPartEyebrow = Boolean(
    hasMultipleParts ||
      activeSection.partLabel?.trim() ||
      activeSection.partMarksDisplay?.trim() ||
      activeSection.partInstruction?.trim(),
  );
  const hasGeneralInstructions = Boolean(
    exam.generalInstructions && exam.generalInstructions.length > 0,
  );

  const wrongMarkingDisplay =
    exam.markingScheme.wrong === 0
      ? "0"
      : `−${fmtScore(Math.abs(exam.markingScheme.wrong))}`;

  const secUncheckedCount = activeSectionQuestions.filter(
    (q) => entries[q.id]?.result == null,
  ).length;
  const secWrongCount = activeSectionQuestions.filter(
    (q) => entries[q.id]?.result === "wrong",
  ).length;

  const filteredPaletteQuestions = activeSectionQuestions.filter((q) => {
    if (paletteFilter === "unchecked") return entries[q.id]?.result == null;
    if (paletteFilter === "wrong") return entries[q.id]?.result === "wrong";
    return true;
  });

  const renderQuestionCard = (q: Question, group: QuestionGroup | null) => {
    const gIdx = questionGlobalIndex.get(q.id) ?? 0;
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
    const displayNum = q.number ?? gIdx + 1;
    const qLabel = `Question ${displayNum}`;
    const showSeparateLabel = Boolean(
      q.label?.trim() &&
        !isRedundantNumberLabel(q.label, displayNum) &&
        !q.stem.trim().startsWith(q.label.trim()),
    );
    const compactOptions =
      viewMode === "feed" && q.answerType === "single_choice" && areOptionsCompact(q.options);

    const cleanedStem =
      q.answerType === "open_ended" ? stripDuplicateLeadingNumber(q.stem, displayNum) : q.stem;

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

    return (
      <Card
        key={q.id}
        id={`q-${q.id}`}
        className={cn(
          "scroll-mt-32 p-4 transition-shadow sm:p-6",
          highlightedQId === q.id && "ring-2 ring-primary ring-offset-2 ring-offset-background",
        )}
      >
        {/* Question Header Row (actions always stay right-aligned even inside split-pane cards) */}
        <div className="flex items-start justify-between gap-2 pb-2.5">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 sm:gap-2">
            <span className="inline-flex min-w-8 items-center justify-center rounded-lg bg-surface-2 px-2 py-0.5 text-sm font-bold text-foreground tabular">
              {displayNum}.
            </span>
            <DifficultyBadge difficulty={q.difficulty} />
            {qTypeLabel && (
              <span className="rounded-md border border-border bg-surface-2/60 px-2 py-0.5 text-[11px] font-medium text-muted">
                {qTypeLabel}
              </span>
            )}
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

        {/* Topic + Explicit Study Guide Link */}
        {topicMeta && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2.5 text-xs text-muted">
            <span className="min-w-0 truncate">
              <span className="font-medium text-foreground/85">{topicMeta.name}</span>
              {subtopicMeta && subtopicMeta.name !== topicMeta.name && (
                <>
                  <span aria-hidden="true" className="mx-1 text-muted/60">
                    ›
                  </span>
                  <span>{subtopicMeta.name}</span>
                </>
              )}
            </span>
            <Link
              href={`/study/${topicMeta.slug}`}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border bg-surface-2/50 px-2 py-0.5 text-[11px] font-semibold text-foreground/85 transition-colors hover:border-primary/40 hover:bg-primary-tint hover:text-primary"
            >
              <BookOpen className="size-3 text-primary" aria-hidden="true" />
              <span>Study</span>
            </Link>
          </div>
        )}

        {/* Question Body */}
        <QuestionImages images={q.images} placement="above_stem" />
        {showSeparateLabel && (
          <p className="mb-1.5 text-sm font-semibold text-foreground">
            <RichMathText text={q.label!} />
          </p>
        )}
        {!emptyStem && (
          <RichMathText
            as="div"
            text={cleanedStem}
            className="text-[15px] leading-relaxed text-foreground sm:text-base"
          />
        )}
        {q.table && <DataTable data={q.table} className="mt-3" />}
        <QuestionImages images={q.images} placement="below_stem" />

        {/* Answer Controls */}
        <div className={cn(emptyStem ? "mt-1" : "mt-4")}>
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
              <label htmlFor={`ps-fr-${q.id}`} className="block text-xs font-semibold text-muted">
                Your answer
              </label>
              <input
                id={`ps-fr-${q.id}`}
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
                    void submitCheck(q, false);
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
                  htmlFor={`ps-essay-${q.id}`}
                  className="block text-xs font-semibold text-muted"
                >
                  Draft your response
                </label>
                <span className="text-xs text-muted tabular">
                  {countWords(entry.answerText)} words
                </span>
              </div>
              <textarea
                id={`ps-essay-${q.id}`}
                rows={5}
                value={entry.answerText}
                onChange={(e) =>
                  updateEntry(q.id, (prev) => ({
                    ...prev,
                    answerText: e.target.value,
                  }))
                }
                placeholder="Draft your response, then reveal the model approach…"
                className="w-full rounded-xl border border-border bg-surface p-3.5 text-sm leading-relaxed outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
              />
            </div>
          )}
        </div>

        {/* Per-Question Actions (Smart CTA state) */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {!isOpenEndedOrError && (
            <Button
              size="sm"
              variant={hasInput ? "primary" : "outline"}
              onClick={() => void submitCheck(q, false)}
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
                  : submitCheck(q, isOpenEndedOrError ? false : true))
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

        {/* Inline Error / Auth / Premium Banner */}
        {qError === "auth" && <InlineAuthGate nextPath={pathname || exitHref} />}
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

        {/* Animated Verdict + Solution + Ask AI */}
        <AnimatePresence>
          {checked && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="mt-4 space-y-3 border-t border-border pt-4"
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
                  {entry.result === "revealed" ? "solution revealed" : entry.result}) is what counts
                  toward your progress.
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
      </Card>
    );
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-dvh flex-col bg-background">
        {/* Sticky Top Header + Section Tabs + 2px Progress Edge */}
        <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-4">
            <div className="flex min-w-0 items-center gap-2">
              <Link
                href={exitHref}
                aria-label="Back to paper overview"
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">Paper</span>
              </Link>
              <span className="h-5 w-px shrink-0 bg-border" aria-hidden="true" />
              <div className="min-w-0">
                <h1 className="truncate font-display text-sm font-bold leading-tight sm:text-base">
                  {exam.title}
                </h1>
                <p className="flex flex-wrap items-center gap-x-2 truncate text-[11px] text-muted tabular sm:text-xs">
                  <span>
                    {totalDone}/{scopedQuestions.length} checked · {totalCorrect} correct
                  </span>
                  <span className="hidden items-center gap-2 sm:inline-flex">
                    <span aria-hidden="true">·</span>
                    <span>Untimed practice</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Scale className="size-3" aria-hidden="true" />
                      +{fmtScore(exam.markingScheme.correct)} / {wrongMarkingDisplay}
                    </span>
                  </span>
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {/* Feed vs Focus (1-by-1) Mode Switcher */}
              <div
                role="group"
                aria-label="Practice layout mode"
                className="hidden rounded-lg bg-surface-2 p-0.5 text-xs font-semibold sm:inline-flex"
              >
                <button
                  type="button"
                  aria-pressed={viewMode === "feed"}
                  onClick={() => setViewMode("feed")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2 py-1 transition-colors",
                    viewMode === "feed"
                      ? "bg-surface text-foreground shadow-xs"
                      : "text-muted hover:text-foreground",
                  )}
                >
                  <Rows3 className="size-3.5" aria-hidden="true" />
                  <span>Feed</span>
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === "focus"}
                  onClick={() => {
                    const currentVisibleIdx = activeVisibleQId
                      ? activeSectionQuestions.findIndex((q) => q.id === activeVisibleQId)
                      : 0;
                    setFocusIdx(currentVisibleIdx >= 0 ? currentVisibleIdx : 0);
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
                  <span>Focus</span>
                </button>
              </div>

              {totalDone > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setResetOpen(true)}
                  className="hidden md:inline-flex"
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" /> Reset
                </Button>
              )}
              <ThemeToggle />
              <Button
                variant="outline"
                size="icon"
                className="lg:hidden"
                aria-label="Open section navigator"
                onClick={() => setPaletteOpen(true)}
              >
                <Grid2x2 />
              </Button>
            </div>
          </div>

          {sections.length > 1 && (
            <SectionTabBar
              partGroups={partGroups}
              sections={sections}
              activeIdx={safeSectionIdx}
              onSelect={(idx) => selectSection(idx)}
              getCountLabel={(sec) => {
                const secQs = questionsBySectionId.get(sec.id) ?? [];
                const secDone = secQs.filter((q) => entries[q.id]?.result != null).length;
                return `${secDone}/${secQs.length}`;
              }}
              idPrefix="sec-tab"
              ariaLabel="Paper sections"
              layoutId="practice-section-tab-indicator"
            />
          )}

          <HeaderProgressBar
            completed={totalDone}
            total={scopedQuestions.length}
            color={activeAccent}
          />
        </header>

        <div className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-4 py-5 sm:py-6 lg:grid-cols-[1fr_280px]">
          <main
            role={sections.length > 1 ? "tabpanel" : undefined}
            aria-labelledby={sections.length > 1 ? `sec-tab-${activeSection.id}` : undefined}
            className="min-w-0 space-y-5"
          >
            {/* Optional Collapsible General Instructions */}
            {hasGeneralInstructions && (
              <details className="group rounded-2xl border border-border bg-surface px-5 py-3 sm:px-6">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-bold uppercase tracking-wide text-muted hover:text-foreground [&::-webkit-details-marker]:hidden">
                  <span className="inline-flex items-center gap-1.5">
                    <BookOpen className="size-3.5 text-primary" aria-hidden="true" />
                    General Instructions
                  </span>
                  <ChevronDown
                    className="size-4 transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <ul className="mt-2.5 list-disc space-y-1 pl-5 text-sm leading-relaxed text-foreground/85">
                  {exam.generalInstructions!.map((line, i) => (
                    <li key={i}>
                      <RichMathText text={line} />
                    </li>
                  ))}
                </ul>
              </details>
            )}

            {/* Unified Part & Section Header Banner */}
            <div className="rounded-xl border border-border bg-surface-2/65 px-4 py-3.5 sm:px-6 sm:py-4">
              {showPartEyebrow && (
                <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
                  <p
                    className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide"
                    style={{ color: activeAccent }}
                  >
                    <span
                      className="size-2 rounded-full"
                      style={{ backgroundColor: activeAccent }}
                      aria-hidden="true"
                    />
                    <span>{activePartEyebrow}</span>
                  </p>
                  {activeSection.partMarksDisplay && (
                    <span className="text-xs font-semibold text-muted tabular">
                      {activeSection.partMarksDisplay}
                    </span>
                  )}
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold sm:text-lg">
                  {activeSection.label ? (
                    <RichMathText text={activeSection.label} />
                  ) : (
                    fullSectionTitle(activeSection, true)
                  )}
                </h2>
                <div className="flex shrink-0 items-center gap-2">
                  {activeSection.marksDisplay && (
                    <span className="text-xs font-semibold text-foreground/80 tabular">
                      {activeSection.marksDisplay}
                    </span>
                  )}
                  <Badge tone="neutral" className="tabular">
                    {activeSectionQuestions.length} Qs
                  </Badge>
                </div>
              </div>
              {activeSection.partInstruction && (
                <div className="mt-2.5 border-t border-border/70 pt-2.5 text-sm leading-relaxed text-foreground/90">
                  <RichMathText as="div" text={activeSection.partInstruction} />
                </div>
              )}
            </div>

            {/* Main Content: Focus (1-by-1) Mode OR Scroll Feed Mode with Sticky Split-View */}
            {viewMode === "focus" && focusQ ? (
              <div className="space-y-4">
                {(() => {
                  const group = groupById.get(focusQ.groupId) ?? null;
                  const emptyStem = !focusQ.stem.trim();
                  return (
                    <>
                      {group && (
                        <GroupStimulus
                          group={group}
                          hideInstruction={emptyStem}
                          activeBlankNumber={focusQ.number ?? null}
                        />
                      )}
                      {renderQuestionCard(focusQ, group)}
                    </>
                  );
                })()}

                <div className="flex items-center justify-between gap-3 pt-1">
                  <Button
                    variant="outline"
                    onClick={() => setFocusIdx((i) => Math.max(0, i - 1))}
                    disabled={safeFocusIdx === 0}
                  >
                    <ChevronLeft aria-hidden="true" /> Previous
                  </Button>
                  <span className="hidden items-center gap-1.5 text-[11px] text-muted lg:inline-flex">
                    <Keyboard className="size-3.5" aria-hidden="true" />
                    <span>
                      Q{safeFocusIdx + 1}/{activeSectionQuestions.length}
                      {focusQ.answerType === "single_choice" ||
                      isAeChoiceFreeResponse(focusQ, groupById.get(focusQ.groupId) ?? null)
                        ? " · A–E select · Enter check/next"
                        : focusQ.answerType !== "open_ended"
                          ? " · Enter check"
                          : ""}
                      {" · ← → switch"}
                    </span>
                  </span>
                  {safeFocusIdx < activeSectionQuestions.length - 1 ? (
                    <Button onClick={() => setFocusIdx((i) => i + 1)}>
                      Next <ChevronRight aria-hidden="true" />
                    </Button>
                  ) : safeSectionIdx < sections.length - 1 ? (
                    <Button onClick={() => selectSection(safeSectionIdx + 1)}>
                      Next: {shortSectionTitle(sections[safeSectionIdx + 1], hasMultipleParts)}
                      <ChevronRight className="size-4" aria-hidden="true" />
                    </Button>
                  ) : (
                    <Button onClick={() => setSummaryOpen(true)}>
                      Finish paper <CheckCircle2 className="size-4" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-8">
                  {activeGroups.map((group) => {
                    const groupQuestions = group.questionIds
                      .map((qid) => questionById.get(qid))
                      .filter((q): q is Question => Boolean(q));

                    if (groupQuestions.length === 0) return null;

                    const visibleInGroup = groupQuestions.find((q) => q.id === activeVisibleQId);

                    return (
                      <SplitGroupLayout
                        key={group.id}
                        group={group}
                        questionCount={groupQuestions.length}
                        activeBlankNumber={visibleInGroup?.number ?? null}
                      >
                        {groupQuestions.map((q) => renderQuestionCard(q, group))}
                      </SplitGroupLayout>
                    );
                  })}
                </div>

                {/* Bottom Section-to-Section Navigation */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
                  {sections.length > 1 && safeSectionIdx > 0 ? (
                    <Button variant="outline" onClick={() => selectSection(safeSectionIdx - 1)}>
                      <ChevronLeft className="size-4" aria-hidden="true" />
                      <span className="max-w-[200px] truncate">
                        {shortSectionTitle(sections[safeSectionIdx - 1], hasMultipleParts)}
                      </span>
                    </Button>
                  ) : (
                    <Link href={exitHref} className={buttonVariants({ variant: "outline" })}>
                      <ChevronLeft className="size-4" aria-hidden="true" /> Back to paper
                    </Link>
                  )}

                  {sections.length > 1 && safeSectionIdx < sections.length - 1 ? (
                    <Button onClick={() => selectSection(safeSectionIdx + 1)}>
                      <span className="max-w-[200px] truncate">
                        Next: {shortSectionTitle(sections[safeSectionIdx + 1], hasMultipleParts)}
                      </span>
                      <ChevronRight className="size-4" aria-hidden="true" />
                    </Button>
                  ) : (
                    <Button onClick={() => setSummaryOpen(true)}>
                      Finish paper <CheckCircle2 className="size-4" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </>
            )}
          </main>

          {/* Streamlined Desktop Sidebar: Session Scorecard + Filterable Section Palette (no duplicate Sections card) */}
          <aside className="hidden lg:block">
            <div className="sticky top-28 space-y-4">
              {/* Live Session Scorecard */}
              <Card className="p-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-bold uppercase tracking-wide text-muted">
                    Session progress
                  </h2>
                  <span className="text-xs font-semibold text-foreground tabular">
                    {totalDone > 0 ? `${accuracyPct}% acc` : "Untimed"}
                  </span>
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-1.5 text-center">
                  <div className="rounded-lg bg-surface-2/80 py-2">
                    <dt className="text-[10px] font-medium text-muted">Checked</dt>
                    <dd className="text-sm font-bold text-foreground tabular">{totalDone}</dd>
                  </div>
                  <div className="rounded-lg bg-success-tint/70 py-2">
                    <dt className="text-[10px] font-medium text-muted">Correct</dt>
                    <dd className="text-sm font-bold text-success tabular">{totalCorrect}</dd>
                  </div>
                  <div className="rounded-lg bg-error-tint/70 py-2">
                    <dt className="text-[10px] font-medium text-muted">Wrong</dt>
                    <dd className="text-sm font-bold text-error tabular">{totalWrong}</dd>
                  </div>
                </dl>
              </Card>

              {/* Filterable Question Palette with Scroll-Spy */}
              <Card className="p-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-bold uppercase tracking-wide text-muted">
                    {shortSectionTitle(activeSection, hasMultipleParts)}
                  </h2>
                  <span className="text-xs text-muted tabular">
                    {activeSectionQuestions.filter((q) => entries[q.id]?.result != null).length}/
                    {activeSectionQuestions.length}
                  </span>
                </div>

                {/* Quick Filter Pills */}
                <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-lg bg-surface-2 p-0.5 text-[11px] font-semibold">
                  {(
                    [
                      { k: "all", label: "All" },
                      { k: "unchecked", label: `Left (${secUncheckedCount})` },
                      { k: "wrong", label: `Wrong (${secWrongCount})` },
                    ] as const
                  ).map(({ k, label }) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setPaletteFilter(k)}
                      className={cn(
                        "rounded-md px-1 py-1 text-center transition-colors",
                        paletteFilter === k
                          ? "bg-surface text-foreground shadow-xs"
                          : "text-muted hover:text-foreground",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {filteredPaletteQuestions.length === 0 ? (
                  <p className="mt-3 py-4 text-center text-xs text-muted">
                    No {paletteFilter} questions in this section.
                  </p>
                ) : (
                  <div className="mt-2.5 grid max-h-[44dvh] grid-cols-5 gap-1.5 overflow-y-auto p-1">
                    {filteredPaletteQuestions.map((item, i) => {
                      const e = entries[item.id];
                      const res = e?.result;
                      const hasDraft =
                        !res &&
                        Boolean(
                          e && (e.selectedOptions.length > 0 || e.answerText.trim().length > 0),
                        );
                      const isActive =
                        viewMode === "focus"
                          ? focusQ?.id === item.id
                          : activeVisibleQId === item.id;
                      const num = item.number ?? i + 1;

                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => jumpToQuestion(item.id)}
                          aria-label={`Jump to question ${num}`}
                          className={cn(
                            "grid aspect-square place-items-center rounded-lg border text-xs font-semibold tabular transition-all",
                            isActive && "ring-2 ring-primary ring-offset-1 ring-offset-surface",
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
                          {num}
                        </button>
                      );
                    })}
                  </div>
                )}

                <Button
                  size="sm"
                  variant="outline"
                  className="mt-3 w-full"
                  onClick={() => setSummaryOpen(true)}
                >
                  <Trophy className="size-3.5 text-primary" aria-hidden="true" />
                  <span>Session summary</span>
                </Button>
              </Card>
            </div>
          </aside>
        </div>

        {/* Mobile Navigator Dialog */}
        <Dialog
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          title="Jump to section or question"
        >
          <div className="mt-3 space-y-4">
            {/* Mobile View Mode Toggle */}
            <div className="flex items-center justify-between rounded-xl bg-surface-2/70 p-2.5">
              <span className="text-xs font-semibold text-foreground">Layout mode</span>
              <div className="inline-flex rounded-lg bg-surface p-0.5 text-xs font-semibold ring-1 ring-border">
                <button
                  type="button"
                  onClick={() => {
                    setViewMode("feed");
                    setPaletteOpen(false);
                  }}
                  className={cn(
                    "rounded-md px-2.5 py-1",
                    viewMode === "feed" ? "bg-primary text-primary-foreground" : "text-muted",
                  )}
                >
                  Feed
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setViewMode("focus");
                    setPaletteOpen(false);
                  }}
                  className={cn(
                    "rounded-md px-2.5 py-1",
                    viewMode === "focus" ? "bg-primary text-primary-foreground" : "text-muted",
                  )}
                >
                  Focus (1-by-1)
                </button>
              </div>
            </div>

            {sections.length > 1 && (
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wide text-muted">Sections</p>
                <div className="grid gap-1">
                  {sections.map((sec, i) => {
                    const active = i === safeSectionIdx;
                    const secQs = questionsBySectionId.get(sec.id) ?? [];
                    const secDone = secQs.filter((q) => entries[q.id]?.result != null).length;
                    const accent = getSectionAccentColor(sec.subjectSlug, i);
                    return (
                      <button
                        key={sec.id}
                        type="button"
                        onClick={() => {
                          selectSection(i);
                          setPaletteOpen(false);
                        }}
                        className={cn(
                          "flex items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-semibold",
                          active
                            ? "bg-primary-tint text-primary"
                            : "bg-surface-2/60 text-foreground",
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span
                            className="size-2 shrink-0 rounded-full"
                            style={{ backgroundColor: accent }}
                            aria-hidden="true"
                          />
                          <span className="truncate">
                            {shortSectionTitle(sec, hasMultipleParts)}
                          </span>
                        </span>
                        <span className="shrink-0 tabular">
                          {secDone}/{secQs.length}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">
                Current section questions
              </p>
              <div className="grid max-h-56 grid-cols-6 gap-2 overflow-y-auto p-1">
                {activeSectionQuestions.map((item, i) => {
                  const e = entries[item.id];
                  const res = e?.result;
                  const hasDraft =
                    !res &&
                    Boolean(e && (e.selectedOptions.length > 0 || e.answerText.trim().length > 0));
                  const num = item.number ?? i + 1;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setPaletteOpen(false);
                        window.setTimeout(() => jumpToQuestion(item.id), 50);
                      }}
                      className={cn(
                        "grid aspect-square place-items-center rounded-lg border text-xs font-semibold tabular",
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
                      {num}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2 border-t border-border pt-3">
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => {
                  setPaletteOpen(false);
                  setSummaryOpen(true);
                }}
              >
                <Trophy className="size-3.5 text-primary" aria-hidden="true" /> View session summary
              </Button>
              {totalDone > 0 && (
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
              )}
            </div>
          </div>
        </Dialog>

        {/* End-of-Paper Practice Summary Dialog */}
        <Dialog
          open={summaryOpen}
          onClose={() => setSummaryOpen(false)}
          title="Practice session summary"
          description={exam.title}
        >
          <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-surface-2 p-3">
              <dt className="text-xs text-muted">Checked</dt>
              <dd className="mt-0.5 text-lg font-bold text-foreground tabular">
                {totalDone}/{scopedQuestions.length}
              </dd>
            </div>
            <div className="rounded-xl bg-success-tint/70 p-3">
              <dt className="text-xs text-muted">Correct</dt>
              <dd className="mt-0.5 text-lg font-bold text-success tabular">{totalCorrect}</dd>
            </div>
            <div className="rounded-xl bg-primary-tint/70 p-3">
              <dt className="text-xs text-muted">Accuracy</dt>
              <dd className="mt-0.5 text-lg font-bold text-primary tabular">
                {totalDone > 0 ? `${accuracyPct}%` : "—"}
              </dd>
            </div>
          </dl>

          {sections.length > 1 && (
            <div className="mt-3 space-y-1.5 rounded-xl border border-border bg-surface-2/40 p-3 text-xs">
              {sections.map((sec, i) => {
                const secQs = questionsBySectionId.get(sec.id) ?? [];
                const secDone = secQs.filter((q) => entries[q.id]?.result != null).length;
                const secCorrect = secQs.filter((q) => entries[q.id]?.result === "correct").length;
                const accent = getSectionAccentColor(sec.subjectSlug, i);
                return (
                  <div key={sec.id} className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2 font-medium text-foreground">
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ backgroundColor: accent }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{shortSectionTitle(sec, hasMultipleParts)}</span>
                    </span>
                    <span className="shrink-0 text-muted tabular">
                      {secDone}/{secQs.length} checked
                      {secDone > 0 ? ` · ${secCorrect} ✓` : ""}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-5 flex flex-col gap-2">
            {totalWrong > 0 && (
              <Button variant="outline" onClick={jumpToFirstWrong} className="w-full">
                <RotateCcw className="size-4 text-error" aria-hidden="true" />
                Review {totalWrong} wrong {totalWrong === 1 ? "question" : "questions"}
              </Button>
            )}
            <Link href={exitHref} className={buttonVariants({ className: "w-full" })}>
              Back to paper overview
            </Link>
            <Button variant="ghost" onClick={() => setSummaryOpen(false)} className="w-full">
              Keep practising
            </Button>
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
    </MotionConfig>
  );
}
