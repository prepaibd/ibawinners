"use client";
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  FileText,
  Flag,
  Grid2x2,
  Loader2,
  Lock,
  RotateCcw,
  Scale,
  Sparkles,
  Tag,
  X,
  XCircle,
} from "lucide-react";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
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
import { formatDifficulty, formatMinutes, formatQuestionType, fmtScore } from "@/lib/format";
import {
  areOptionsCompact,
  formatPartHeading,
  fullSectionTitle,
  groupSectionsByPart,
  romanPart,
  truncateLabel,
} from "@/lib/paper-sections";
import { useAppState } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import { latestVerdict } from "./practice-verdict";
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
  const [entries, setEntries] = useState<Record<string, LocalPracticeEntry>>({});
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [errorByQ, setErrorByQ] = useState<Record<string, "auth" | "premium" | string>>({});
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [highlightedQId, setHighlightedQId] = useState<string | null>(null);
  const [aiTarget, setAiTarget] = useState<AskAiTarget | null>(null);
  const [reportTarget, setReportTarget] = useState<{ id: string; title: string } | null>(null);

  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const mainTopRef = useRef<HTMLDivElement | null>(null);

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

  // Flat ordered question list across the sections in this scope (for session persistence & totals)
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

  // Precompute question lists per section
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

  // A one-section session names its paper too, so "Section I: Mathematics" on the dashboard
  // says which paper it belongs to.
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

  // Hydrate the existing server practice session when signed in (once per user and scope).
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
        if (!initialSectionId && sess.currentIndex > 0 && scopedQuestions[sess.currentIndex]) {
          const targetSecId = scopedQuestions[sess.currentIndex].sectionId;
          const targetSecIdx = sections.findIndex((s) => s.id === targetSecId);
          if (targetSecIdx >= 0) setSectionIdx(targetSecIdx);
        }
      })
      .catch(() => {
        // Session doesn't exist yet; will be created on first check or section change
      });
    return () => {
      cancelled = true;
    };
  }, [userId, scopeKey, initialSectionId, scopedQuestions, sections]);

  // Checked questions restored from the server (after a reload or Continue) have no solution yet,
  // and without it neither the explanation nor the right/wrong option highlights can render.
  // Load them read-only (no re-check, so recorded outcomes stay) for the section on screen.
  const activeSecId = sections[Math.min(sectionIdx, Math.max(0, sections.length - 1))]?.id;
  const missingSolutionIds = (activeSecId ? (questionsBySectionId.get(activeSecId) ?? []) : [])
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
          // Leave the "Show solution" button as the manual fallback.
          solutionRequested.current.delete(id);
        }
      }
    };
    void Promise.all([worker(), worker(), worker()]);
  }, [userId, missingSolutionIds]);

  // Keep active section tab scrolled into view inside the horizontal tablist
  useEffect(() => {
    const el = tabRefs.current[sectionIdx];
    if (el) {
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, [sectionIdx]);

  if (sections.length === 0 || scopedQuestions.length === 0) {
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

  const activeSection = sections[Math.min(sectionIdx, sections.length - 1)];
  const activeGroups = activeSection.groupIds
    .map((gid) => groupById.get(gid))
    .filter((g): g is QuestionGroup => Boolean(g));
  const activeSectionQuestions = questionsBySectionId.get(activeSection.id) ?? [];

  const totalDone = scopedQuestions.filter((q) => entries[q.id]?.result != null).length;
  const totalCorrect = scopedQuestions.filter((q) => entries[q.id]?.result === "correct").length;

  const selectSection = (nextIdx: number, scrollTop = true) => {
    const bounded = Math.max(0, Math.min(nextIdx, sections.length - 1));
    setSectionIdx(bounded);
    if (scrollTop) {
      window.scrollTo({ top: 0, behavior: "smooth" });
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

  const scrollToQuestion = (qid: string) => {
    const el = document.getElementById(`q-${qid}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightedQId(qid);
      window.setTimeout(() => {
        setHighlightedQId((curr) => (curr === qid ? null : curr));
      }, 1500);
    }
  };

  const updateEntry = (qid: string, updater: (prev: LocalPracticeEntry) => LocalPracticeEntry) => {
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
  };

  // Already-checked question whose solution isn't loaded (e.g. after a reload): fetch it without
  // re-checking, so the recorded outcome isn't touched.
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
        setErrorByQ((prev) => ({ ...prev, [q.id]: "Could not load the solution. Please try again." }));
      }
    } finally {
      setCheckingId(null);
    }
  };

  const submitCheck = async (q: Question, reveal: boolean) => {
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
        else if (err.code === "premium_required") setErrorByQ((prev) => ({ ...prev, [q.id]: "premium" }));
        else setErrorByQ((prev) => ({ ...prev, [q.id]: err.message }));
      } else {
        setErrorByQ((prev) => ({ ...prev, [q.id]: "Could not check answer. Please try again." }));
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
    if (user) {
      await deletePracticeSession(scopeKey).catch(() => undefined);
    }
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % sections.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + sections.length) % sections.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = sections.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      selectSection(nextIdx);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  const activePartGroup = partGroups.find((g) => g.partNo === activeSection.partNo);
  const activePartEyebrow =
    !activeSection.label?.trim() && activeSection.partLabel?.trim()
      ? `Part ${romanPart(activeSection.partNo)}`
      : activePartGroup?.partHeading ?? formatPartHeading(activeSection.partNo, activeSection.partLabel);
  const showPartEyebrow = Boolean(
    hasMultipleParts ||
      activeSection.partLabel?.trim() ||
      activeSection.partMarksDisplay?.trim() ||
      activeSection.partInstruction?.trim(),
  );
  const hasGeneralInstructions = Boolean(
    exam.generalInstructions && exam.generalInstructions.length > 0,
  );

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      {/* Sticky Top Header + Section Tabs */}
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href={exitHref}
              aria-label="Back to paper overview"
              className="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-foreground"
            >
              <X className="size-5" />
            </Link>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold leading-tight sm:text-base">
                {exam.title}
              </h1>
              <p className="flex flex-wrap items-center gap-x-2 truncate text-xs text-muted tabular">
                <span>
                  {totalDone}/{scopedQuestions.length} checked · {totalCorrect} correct
                </span>
                <span className="hidden items-center gap-2 sm:inline-flex">
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="size-3" aria-hidden="true" />
                    {exam.timeAllowed || formatMinutes(exam.durationMin)}
                  </span>
                  {exam.totalMarks && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        <FileText className="size-3" aria-hidden="true" />
                        {exam.totalMarks}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Scale className="size-3" aria-hidden="true" />
                    +{fmtScore(exam.markingScheme.correct)} / {fmtScore(exam.markingScheme.wrong)}
                  </span>
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {totalDone > 0 && (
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
              aria-label="Open section navigator"
              onClick={() => setPaletteOpen(true)}
            >
              <Grid2x2 />
            </Button>
          </div>
        </div>

        {/* Single-Row Scrollable Section Tablist (when viewing multi-section exam) */}
        {sections.length > 1 && (
          <div className="border-t border-border/70 bg-surface">
            <div
              role="tablist"
              aria-label="Paper sections"
              className="mx-auto flex max-w-6xl snap-x snap-proximity items-stretch overflow-x-auto px-4"
            >
              {partGroups.map((grp, grpIdx) => (
                <Fragment key={grp.partNo}>
                  {hasMultipleParts && grpIdx > 0 && (
                    <span
                      role="presentation"
                      aria-hidden="true"
                      className="my-2 mx-1.5 w-px shrink-0 bg-border"
                    />
                  )}
                  {hasMultipleParts && (
                    <span
                      role="presentation"
                      aria-hidden="true"
                      className="flex shrink-0 items-center pr-1.5 text-[10px] font-bold uppercase tracking-wider text-muted select-none"
                    >
                      {grp.partShort}
                    </span>
                  )}
                  {grp.items.map(({ sec, index: i }) => {
                    const selected = i === sectionIdx;
                    const secQs = questionsBySectionId.get(sec.id) ?? [];
                    const secDone = secQs.filter((q) => entries[q.id]?.result != null).length;
                    const fullTitle = fullSectionTitle(sec, hasMultipleParts);
                    return (
                      <button
                        key={sec.id}
                        ref={(el) => {
                          tabRefs.current[i] = el;
                        }}
                        id={`sec-tab-${sec.id}`}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        aria-label={
                          hasMultipleParts ? `${grp.partShort}: ${fullTitle}` : fullTitle
                        }
                        title={fullTitle}
                        tabIndex={selected ? 0 : -1}
                        onClick={() => selectSection(i)}
                        onKeyDown={(e) => handleTabKeyDown(e, i)}
                        className={cn(
                          "relative flex shrink-0 snap-start items-center gap-2 px-3 py-2.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                          selected
                            ? "text-primary after:absolute after:inset-x-0 after:bottom-0 after:border-b-2 after:border-primary"
                            : "text-muted hover:text-foreground",
                        )}
                      >
                        <span>{truncateLabel(fullTitle)}</span>
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.5 text-[10px] tabular",
                            selected ? "bg-primary-tint text-primary" : "bg-surface-2 text-muted",
                          )}
                        >
                          {secDone}/{secQs.length}
                        </span>
                      </button>
                    );
                  })}
                </Fragment>
              ))}
            </div>
          </div>
        )}
      </header>

      <div
        ref={mainTopRef}
        className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-4 py-6 lg:grid-cols-[1fr_280px]"
      >
        <main
          role={sections.length > 1 ? "tabpanel" : undefined}
          aria-labelledby={sections.length > 1 ? `sec-tab-${activeSection.id}` : undefined}
          className="min-w-0 space-y-6"
        >
          {/* Optional Collapsible General Instructions (without repeating exam title) */}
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
          <div className="rounded-xl border border-border bg-surface-2 px-5 py-4 sm:px-6">
            {showPartEyebrow && (
              <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wide text-primary">
                  {activePartEyebrow}
                </p>
                {activeSection.partMarksDisplay && (
                  <span className="text-xs font-semibold text-muted telemetry">
                    {activeSection.partMarksDisplay}
                  </span>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-bold sm:text-lg">
                {activeSection.label ? (
                  <RichMathText text={activeSection.label} />
                ) : (
                  fullSectionTitle(activeSection, true)
                )}
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                {activeSection.marksDisplay && (
                  <span className="text-xs font-semibold text-foreground/80 telemetry">
                    {activeSection.marksDisplay}
                  </span>
                )}
                <Badge tone="neutral" className="telemetry">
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

          {/* Question Groups within the Section */}
          <div className="space-y-8">
            {activeGroups.map((group) => {
              const groupQuestions = group.questionIds
                .map((qid) => questionById.get(qid))
                .filter((q): q is Question => Boolean(q));

              if (groupQuestions.length === 0) return null;

              const hasGroupHeader = Boolean(group.label?.trim() || group.marksDisplay?.trim());
              const hasStimulus = Boolean(
                group.instruction?.trim() ||
                  group.passage?.trim() ||
                  group.wordBox?.length ||
                  group.table ||
                  group.image,
              );

              return (
                <section key={group.id} className="space-y-4">
                  {/* Group Label & Shared Stimulus (Instruction / Passage / Word Box / Table / Image) */}
                  {(hasGroupHeader || hasStimulus) && (
                    <div className="space-y-3 rounded-2xl border border-border bg-surface p-4 sm:p-5">
                      {hasGroupHeader && (
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          {group.label && (
                            <h3 className="text-sm font-bold text-foreground sm:text-base">
                              <RichMathText text={group.label} />
                            </h3>
                          )}
                          {group.marksDisplay && (
                            <span className="text-xs font-semibold text-muted telemetry">
                              {group.marksDisplay}
                            </span>
                          )}
                        </div>
                      )}
                      {hasStimulus && <GroupStimulus group={group} fullPassage />}
                    </div>
                  )}

                  {/* Questions in this Group */}
                  <div className="space-y-4">
                    {groupQuestions.map((q) => {
                      const gIdx = questionGlobalIndex.get(q.id) ?? 0;
                      const entry = entries[q.id] ?? {
                        selectedOptions: [],
                        answerText: "",
                        result: null,
                      };
                      const emptyStem = !q.stem.trim();
                      const isAeFree = isAeChoiceFreeResponse(q, group);
                      const isOpenEndedOrError =
                        q.answerType === "open_ended" || q.status === "question_error";
                      const checked = entry.result !== null;
                      const shownVerdict = latestVerdict(entry);
                      const verdict = shownVerdict ?? entry.result;
                      const notCounted =
                        Boolean(shownVerdict) && shownVerdict !== entry.result;
                      const isChecking = checkingId === q.id;
                      const qError = errorByQ[q.id];
                      const correctOptionSet = new Set(entry.solution?.correctOptions ?? []);
                      const displayNum = q.number ?? gIdx + 1;
                      const qLabel = `Question ${displayNum}`;
                      const showSeparateLabel = Boolean(
                        q.label?.trim() &&
                          !q.stem.trim().startsWith(q.label.trim()),
                      );
                      const compactOptions =
                        q.answerType === "single_choice" && areOptionsCompact(q.options);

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
                          {/* Question Header Row */}
                          <div className={cn("flex flex-wrap items-center justify-between gap-2", topicMeta ? "pb-2" : "pb-3")}>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex min-w-8 items-center justify-center rounded-lg bg-surface-2 px-2 py-0.5 text-sm font-bold text-foreground tabular">
                                {displayNum}.
                              </span>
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

                            <div className="flex items-center gap-1.5">
                              <BookmarkButton itemType="question" itemId={q.id} compact />
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setReportTarget({ id: q.id, title: qLabel })}
                              >
                                <Flag className="size-3.5" aria-hidden="true" />
                                <span className="hidden sm:inline">Report</span>
                              </Button>
                            </div>
                          </div>

                          {/* Topic & Subtopic Metadata */}
                          {topicMeta && (
                            <div className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-muted">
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
                              text={q.stem}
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
                                className={cn(
                                  "grid gap-2",
                                  compactOptions ? "sm:grid-cols-2" : "grid-cols-1",
                                )}
                              >
                                {q.options.map((opt) => {
                                  const selected = entry.selectedOptions.includes(opt.label);
                                  const isRight = checked && correctOptionSet.has(opt.label);
                                  const isWrongPick =
                                    checked && selected && !isRight && entry.solution;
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
                                        "flex w-full items-start gap-3 rounded-xl border px-3.5 py-2.5 text-left text-[15px] transition-colors",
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
                                      <RichMathText
                                        text={opt.text || ""}
                                        className="leading-relaxed"
                                      />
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
                                <label
                                  htmlFor={`ps-fr-${q.id}`}
                                  className="block text-xs font-semibold text-muted"
                                >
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
                                  placeholder="Type your answer…"
                                  className="h-11 w-full max-w-md rounded-xl border border-border bg-surface px-3.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
                                />
                              </div>
                            )}

                            {q.answerType === "open_ended" && (
                              <div className="space-y-1.5">
                                <label
                                  htmlFor={`ps-essay-${q.id}`}
                                  className="block text-xs font-semibold text-muted"
                                >
                                  Draft your response
                                </label>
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

                          {/* Per-Question Actions */}
                          <div className="mt-4 flex flex-wrap items-center gap-2">
                            {!isOpenEndedOrError && (
                              <Button
                                size="sm"
                                onClick={() => void submitCheck(q, false)}
                                disabled={isChecking}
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
                          {qError === "auth" && (
                            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-2 p-3.5 text-sm">
                              <p className="text-muted">
                                Sign in to check answers, view solutions, and save progress.
                              </p>
                              <a
                                href={googleLoginUrl(pathname || exitHref)}
                                className={buttonVariants({ size: "sm" })}
                              >
                                Continue with Google
                              </a>
                            </div>
                          )}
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

                          {/* Verdict + Solution + Ask AI */}
                          {checked && (
                            <div className="mt-4 space-y-3 border-t border-border pt-4">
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
                                  {entry.result === "revealed" ? "solution revealed" : entry.result})
                                  is what counts toward your progress.
                                </p>
                              )}

                              {!entry.solutionCollapsed && (
                                <>
                                  {entry.solution ? (
                                    <SolutionCard
                                      solution={entry.solution}
                                      groupSolution={entry.groupSolution}
                                    />
                                  ) : (
                                    <p className="text-sm text-muted">
                                      Click <strong>Show solution</strong> to load the full
                                      explanation for this saved entry.
                                    </p>
                                  )}

                                  <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border bg-surface px-3.5 py-2.5">
                                    <p className="flex items-center gap-2 text-xs text-muted sm:text-sm">
                                      <Sparkles
                                        className="size-4 shrink-0 text-primary"
                                        aria-hidden="true"
                                      />
                                      <span>Not clear yet? Ask AI for a clearer walkthrough.</span>
                                    </p>
                                    <Button variant="outline" size="sm" onClick={openAi}>
                                      <Sparkles
                                        className="size-3.5 text-primary"
                                        aria-hidden="true"
                                      />
                                      Ask AI
                                    </Button>
                                  </div>
                                </>
                              )}
                            </div>
                          )}
                        </Card>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>

          {/* Bottom Section-to-Section Navigation */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
            {sections.length > 1 && sectionIdx > 0 ? (
              <Button variant="outline" onClick={() => selectSection(sectionIdx - 1)}>
                <ChevronLeft className="size-4" aria-hidden="true" />
                <span className="truncate max-w-[200px]">
                  {truncateLabel(fullSectionTitle(sections[sectionIdx - 1], false))}
                </span>
              </Button>
            ) : (
              <Link href={exitHref} className={buttonVariants({ variant: "outline" })}>
                <ChevronLeft className="size-4" aria-hidden="true" /> Back to paper
              </Link>
            )}

            {sections.length > 1 && sectionIdx < sections.length - 1 ? (
              <Button onClick={() => selectSection(sectionIdx + 1)}>
                <span className="truncate max-w-[200px]">
                  Next: {truncateLabel(fullSectionTitle(sections[sectionIdx + 1], false))}
                </span>
                <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
            ) : (
              <Link href={exitHref} className={buttonVariants()}>
                Finish paper
              </Link>
            )}
          </div>
        </main>

        {/* Desktop Sticky Navigator Sidebar */}
        <aside className="hidden lg:block">
          <div className="sticky top-28 space-y-4">
            {sections.length > 1 && (
              <Card className="p-4">
                <h2 className="text-xs font-bold uppercase tracking-wide text-muted">Sections</h2>
                <div className={cn("mt-2.5", hasMultipleParts ? "space-y-3" : "space-y-1")}>
                  {partGroups.map((grp) => (
                    <div key={grp.partNo} className="space-y-1">
                      {hasMultipleParts && (
                        <p className="px-2 pt-0.5 text-[11px] font-bold uppercase tracking-wide text-muted">
                          {grp.sidebarHeading}
                        </p>
                      )}
                      <ul className="space-y-1">
                        {grp.items.map(({ sec, index: i }) => {
                          const active = i === sectionIdx;
                          const secQs = questionsBySectionId.get(sec.id) ?? [];
                          const secDone = secQs.filter((q) => entries[q.id]?.result != null).length;
                          const fullTitle = fullSectionTitle(sec, hasMultipleParts);
                          return (
                            <li key={sec.id}>
                              <button
                                type="button"
                                title={fullTitle}
                                onClick={() => selectSection(i)}
                                className={cn(
                                  "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors",
                                  active
                                    ? "bg-primary-tint text-primary"
                                    : "text-foreground hover:bg-surface-2",
                                )}
                              >
                                <span className="truncate">{truncateLabel(fullTitle)}</span>
                                <span className="shrink-0 text-[11px] opacity-80 tabular">
                                  {secDone}/{secQs.length}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            <Card className="p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wide text-muted">
                  Section questions
                </h2>
                <span className="text-xs text-muted tabular">
                  {activeSectionQuestions.filter((q) => entries[q.id]?.result != null).length}/
                  {activeSectionQuestions.length}
                </span>
              </div>
              <div className="mt-3 grid max-h-[45dvh] grid-cols-5 gap-1.5 overflow-y-auto pr-1">
                {activeSectionQuestions.map((item, i) => {
                  const res = entries[item.id]?.result;
                  const num = item.number ?? i + 1;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => scrollToQuestion(item.id)}
                      className={cn(
                        "grid aspect-square place-items-center rounded-lg border text-xs font-semibold tabular transition-colors",
                        res === "correct"
                          ? "border-success bg-success-tint text-success"
                          : res === "wrong"
                            ? "border-error bg-error-tint text-error"
                            : res === "revealed" || res === "done"
                              ? "border-secondary bg-secondary-tint text-secondary"
                              : "border-border bg-surface text-muted hover:bg-surface-2 hover:text-foreground",
                      )}
                    >
                      {num}
                    </button>
                  );
                })}
              </div>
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
          {sections.length > 1 && (
            <div className="space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wide text-muted">Sections</p>
              {partGroups.map((grp) => (
                <div key={grp.partNo} className="space-y-1">
                  {hasMultipleParts && (
                    <p className="px-1 text-[11px] font-bold uppercase tracking-wide text-muted">
                      {grp.sidebarHeading}
                    </p>
                  )}
                  <div className="grid gap-1">
                    {grp.items.map(({ sec, index: i }) => {
                      const active = i === sectionIdx;
                      const secQs = questionsBySectionId.get(sec.id) ?? [];
                      const secDone = secQs.filter((q) => entries[q.id]?.result != null).length;
                      const fullTitle = fullSectionTitle(sec, hasMultipleParts);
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
                            active ? "bg-primary-tint text-primary" : "bg-surface-2 text-foreground",
                          )}
                        >
                          <span className="truncate">{truncateLabel(fullTitle)}</span>
                          <span className="tabular">
                            {secDone}/{secQs.length}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">
              Current section questions
            </p>
            <div className="grid max-h-60 grid-cols-6 gap-2 overflow-y-auto">
              {activeSectionQuestions.map((item, i) => {
                const res = entries[item.id]?.result;
                const num = item.number ?? i + 1;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setPaletteOpen(false);
                      window.setTimeout(() => scrollToQuestion(item.id), 50);
                    }}
                    className={cn(
                      "grid aspect-square place-items-center rounded-lg border text-xs font-semibold tabular",
                      res === "correct"
                        ? "border-success bg-success-tint text-success"
                        : res === "wrong"
                          ? "border-error bg-error-tint text-error"
                          : res === "revealed" || res === "done"
                            ? "border-secondary bg-secondary-tint text-secondary"
                            : "border-border bg-surface text-muted",
                    )}
                  >
                    {num}
                  </button>
                );
              })}
            </div>
          </div>

          {totalDone > 0 && (
            <div className="border-t border-border pt-3">
              <Button
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => {
                  setPaletteOpen(false);
                  setResetOpen(true);
                }}
              >
                <RotateCcw className="size-4" aria-hidden="true" /> Reset session
              </Button>
            </div>
          )}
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
