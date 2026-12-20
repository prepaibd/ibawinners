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
  Flag,
  Grid2x2,
  Loader2,
  Scale,
  Send,
  X,
} from "lucide-react";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import {
  DataTable,
  GroupStimulus,
  isAeChoiceFreeResponse,
  QuestionImages,
} from "@/components/shared/question-stimulus";
import { RichMathText } from "@/components/shared/rich-math-text";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { abandonAttempt, getAttempt, saveAttemptAnswers, submitAttempt } from "@/lib/api/attempts";
import { googleLoginUrl } from "@/lib/api/auth";
import { getExamDetail } from "@/lib/api/exams";
import { ApiError } from "@/lib/api/http";
import { fmtScore } from "@/lib/format";
import {
  areOptionsCompact,
  formatPartHeading,
  fullSectionTitle,
  groupSectionsByPart,
  romanPart,
  truncateLabel,
} from "@/lib/paper-sections";
import { cn } from "@/lib/utils";
import type {
  AttemptActive,
  AttemptAnswerUpsert,
  ExamDetail,
  Question,
  QuestionGroup,
  SectionDetail,
} from "@/types/api";

interface LocalAnswer {
  selectedOptions: string[];
  answerText: string;
  isFlagged: boolean;
  timeSpentSec: number;
}

const AE_LABELS = ["A", "B", "C", "D", "E"] as const;

function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
}

function isAnswered(ans?: LocalAnswer): boolean {
  if (!ans) return false;
  return ans.selectedOptions.length > 0 || ans.answerText.trim().length > 0;
}

function buildResolvedSections(attempt: AttemptActive, examDetail: ExamDetail | null): SectionDetail[] {
  const attemptGroupIds = new Set(attempt.groups.map((g) => g.id));
  const attemptQuestionIds = new Set(attempt.questions.map((q) => q.id));

  if (examDetail && examDetail.sectionsDetail.length > 0) {
    const matched: SectionDetail[] = [];
    const coveredQIds = new Set<string>();

    for (const sec of examDetail.sectionsDetail) {
      const secGroupIds = sec.groupIds.filter((gid) => attemptGroupIds.has(gid));
      if (secGroupIds.length === 0) continue;

      let count = 0;
      for (const g of attempt.groups) {
        if (!secGroupIds.includes(g.id)) continue;
        for (const qid of g.questionIds) {
          if (attemptQuestionIds.has(qid)) {
            coveredQIds.add(qid);
            count++;
          }
        }
      }
      if (count > 0) {
        matched.push({
          ...sec,
          groupIds: secGroupIds,
          questionCount: count,
        });
      }
    }

    if (matched.length > 0 && coveredQIds.size === attemptQuestionIds.size) {
      return matched;
    }
  }

  // Fallback for non-exam attempts (topic, subtopic, custom, mistake_retry) or if exam detail is unavailable
  return [
    {
      id: "all",
      slug: "all",
      partNo: 1,
      partLabel: null,
      partMarksDisplay: null,
      partInstruction: null,
      sectionNo: 1,
      label: attempt.subtitle || attempt.title,
      marksDisplay: null,
      subjectId: attempt.questions[0]?.subjectId ?? "",
      subjectSlug: "",
      order: 1,
      questionCount: attempt.questions.length,
      groupIds: attempt.groups.map((g) => g.id),
    },
  ];
}

export function ExamRunner({ attemptId }: { attemptId: string }) {
  const router = useRouter();
  const [attempt, setAttempt] = useState<AttemptActive | null>(null);
  const [examDetail, setExamDetail] = useState<ExamDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState<{ code: string; message: string } | null>(null);

  const [sectionIdx, setSectionIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, LocalAnswer>>({});
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [submitting, setSubmitting] = useState(false);
  const [submitModal, setSubmitModal] = useState(false);
  const [exitModal, setExitModal] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [highlightedQId, setHighlightedQId] = useState<string | null>(null);

  const dirtyRef = useRef<Set<string>>(new Set());
  // Per-question edit counter. A save only marks a question clean if it wasn't edited again while
  // the request was in flight; otherwise the newer answer would never be sent.
  const revRef = useRef<Map<string, number>>(new Map());
  const inFlightRef = useRef<Promise<void> | null>(null);
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const indexRef = useRef(0);
  const activeQIdRef = useRef<string | null>(null);
  const activeStartRef = useRef<number>(Date.now());
  const autoSubmittedRef = useRef(false);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Load attempt (and parent exam metadata for part/section structure when available)
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadErr(null);

    getAttempt(attemptId)
      .then(async (data) => {
        if (cancelled) return;
        if (data.status === "submitted") {
          router.replace(`/results/${data.id}`);
          return;
        }

        const exam = data.examId ? await getExamDetail(data.examId).catch(() => null) : null;
        if (cancelled) return;

        setAttempt(data);
        setExamDetail(exam);

        const initial: Record<string, LocalAnswer> = {};
        for (const q of data.questions) {
          const saved = data.answers[q.id];
          initial[q.id] = {
            selectedOptions: saved?.selectedOptions ?? [],
            answerText: saved?.answerText ?? "",
            isFlagged: saved?.isFlagged ?? false,
            timeSpentSec: saved?.timeSpentSec ?? 0,
          };
        }
        setAnswers(initial);
        answersRef.current = initial;

        const startIdx = Math.min(data.currentIndex || 0, Math.max(0, data.questions.length - 1));
        indexRef.current = startIdx;
        const startQ = data.questions[startIdx];
        activeQIdRef.current = startQ?.id ?? null;
        activeStartRef.current = Date.now();

        const resolved = buildResolvedSections(data, exam);
        if (startQ && resolved.length > 1) {
          const targetSecIdx = resolved.findIndex((sec) => sec.id === startQ.sectionId);
          setSectionIdx(targetSecIdx >= 0 ? targetSecIdx : 0);
        } else {
          setSectionIdx(0);
        }

        if (data.expiresAt) {
          setRemainingSec(
            Math.max(0, Math.floor((new Date(data.expiresAt).getTime() - Date.now()) / 1000)),
          );
        }
      })
      .catch((err) => {
        if (cancelled) return;
        if (err instanceof ApiError) {
          setLoadErr({ code: err.code, message: err.message });
        } else {
          setLoadErr({ code: "network", message: "Could not load this attempt." });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [attemptId, router]);

  const groupById = useMemo(() => {
    const map = new Map<string, QuestionGroup>();
    for (const g of attempt?.groups ?? []) map.set(g.id, g);
    return map;
  }, [attempt]);

  const questionById = useMemo(() => {
    const map = new Map<string, Question>();
    for (const q of attempt?.questions ?? []) map.set(q.id, q);
    return map;
  }, [attempt]);

  const questionGlobalIndex = useMemo(() => {
    const map = new Map<string, number>();
    (attempt?.questions ?? []).forEach((q, idx) => map.set(q.id, idx));
    return map;
  }, [attempt]);

  const resolvedSections = useMemo(() => {
    if (!attempt) return [];
    return buildResolvedSections(attempt, examDetail);
  }, [attempt, examDetail]);

  const partGroups = useMemo(() => groupSectionsByPart(resolvedSections), [resolvedSections]);
  const hasMultipleParts = partGroups.length > 1;

  const questionsBySectionId = useMemo(() => {
    const map = new Map<string, Question[]>();
    for (const sec of resolvedSections) {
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
  }, [resolvedSections, groupById, questionById]);

  // Keep active section tab scrolled into view inside the horizontal tablist
  useEffect(() => {
    const el = tabRefs.current[sectionIdx];
    if (el) {
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, [sectionIdx]);

  const markDirty = useCallback((qid: string) => {
    dirtyRef.current.add(qid);
    revRef.current.set(qid, (revRef.current.get(qid) ?? 0) + 1);
  }, []);

  const recordTimeForActive = useCallback(() => {
    const qid = activeQIdRef.current;
    if (!qid) return;
    const elapsed = Math.floor((Date.now() - activeStartRef.current) / 1000);
    activeStartRef.current = Date.now();
    if (elapsed <= 0) return;
    const prev = answersRef.current[qid] ?? {
      selectedOptions: [],
      answerText: "",
      isFlagged: false,
      timeSpentSec: 0,
    };
    const next = { ...prev, timeSpentSec: prev.timeSpentSec + elapsed };
    answersRef.current = { ...answersRef.current, [qid]: next };
    setAnswers((curr) => ({ ...curr, [qid]: next }));
    markDirty(qid);
  }, [markDirty]);

  const focusQuestionForTracking = useCallback(
    (qid: string) => {
      if (activeQIdRef.current && activeQIdRef.current !== qid) {
        recordTimeForActive();
      }
      activeQIdRef.current = qid;
      activeStartRef.current = Date.now();
      const gIdx = questionGlobalIndex.get(qid);
      if (gIdx !== undefined) {
        indexRef.current = gIdx;
      }
    },
    [recordTimeForActive, questionGlobalIndex],
  );

  const buildDirtyPayload = useCallback((): AttemptAnswerUpsert[] => {
    const list: AttemptAnswerUpsert[] = [];
    for (const qid of dirtyRef.current) {
      const ans = answersRef.current[qid];
      if (!ans) continue;
      list.push({
        questionId: qid,
        selectedOptions: ans.selectedOptions,
        answerText: ans.answerText.trim() ? ans.answerText : null,
        isFlagged: ans.isFlagged,
        timeSpentSec: ans.timeSpentSec,
      });
    }
    return list;
  }, []);

  /** Clear only the questions not edited since this payload was built. */
  const markSaved = useCallback((sentRevs: Map<string, number>) => {
    for (const [qid, rev] of sentRevs) {
      if (revRef.current.get(qid) === rev) dirtyRef.current.delete(qid);
    }
  }, []);

  const flushSave = useCallback(
    async (opts?: { force?: boolean; keepalive?: boolean }): Promise<void> => {
      if (!attempt || attempt.status !== "in_progress") return;
      // One save at a time, so responses can't land out of order: wait for the one in flight
      // (except when the page is closing, where there's no time to wait).
      while (inFlightRef.current && !opts?.keepalive) {
        await inFlightRef.current;
      }
      const payload = buildDirtyPayload();
      if (payload.length === 0 && !opts?.force) return;
      const sentRevs = new Map(
        payload.map((p) => [p.questionId, revRef.current.get(p.questionId) ?? 0]),
      );
      setSaveState("saving");
      const run = (async () => {
        try {
          await saveAttemptAnswers(
            attempt.id,
            { currentIndex: indexRef.current, answers: payload },
            { keepalive: opts?.keepalive },
          );
          markSaved(sentRevs);
          setSaveState("saved");
        } catch (err) {
          if (err instanceof ApiError && err.code === "attempt_expired") {
            // The server graded the attempt when time ran out.
            router.replace(`/results/${attempt.id}`);
            return;
          }
          setSaveState("error");
        }
      })();
      inFlightRef.current = run;
      try {
        await run;
      } finally {
        if (inFlightRef.current === run) inFlightRef.current = null;
      }
    },
    [attempt, buildDirtyPayload, markSaved, router],
  );

  // Save anything pending when the tab is hidden or closed.
  useEffect(() => {
    if (!attempt || attempt.status !== "in_progress") return;
    const onHide = () => {
      if (document.visibilityState === "hidden" && dirtyRef.current.size > 0) {
        void flushSave({ keepalive: true });
      }
    };
    const onPageHide = () => {
      if (dirtyRef.current.size > 0) void flushSave({ keepalive: true });
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [attempt, flushSave]);

  // Debounced autosave every 1.2s when dirty
  useEffect(() => {
    if (!attempt || attempt.status !== "in_progress") return;
    const timer = setInterval(() => {
      if (dirtyRef.current.size > 0 && !inFlightRef.current) void flushSave();
    }, 1200);
    return () => clearInterval(timer);
  }, [attempt, flushSave]);

  const handleSubmit = useCallback(async (): Promise<boolean> => {
    if (!attempt || submitting) return false;
    setSubmitting(true);
    recordTimeForActive();
    const pendingAnswers = buildDirtyPayload();
    try {
      await submitAttempt(
        attempt.id,
        pendingAnswers.length ? { answers: pendingAnswers } : undefined,
      );
      dirtyRef.current.clear();
      router.replace(`/results/${attempt.id}`);
      return true;
    } catch {
      setSubmitting(false);
      setSaveState("error");
      return false;
    }
  }, [attempt, submitting, recordTimeForActive, buildDirtyPayload, router]);

  const handleSubmitRef = useRef(handleSubmit);
  handleSubmitRef.current = handleSubmit;

  // Live countdown synced to server expiresAt. At 00:00 submit automatically, retrying every
  // 5 s if the request fails (the server also grades the attempt itself once time is up).
  useEffect(() => {
    if (!attempt?.expiresAt || attempt.status !== "in_progress") return;
    const expiresMs = new Date(attempt.expiresAt).getTime();
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const autoSubmit = async () => {
      const ok = await handleSubmitRef.current();
      if (!ok) retryTimer = setTimeout(() => void autoSubmit(), 5000);
    };
    const tick = () => {
      const left = Math.max(0, Math.floor((expiresMs - Date.now()) / 1000));
      setRemainingSec(left);
      if (left === 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true;
        void autoSubmit();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => {
      clearInterval(id);
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [attempt]);

  const selectSection = (nextIdx: number, scrollTop = true) => {
    if (!attempt || resolvedSections.length === 0) return;
    const bounded = Math.max(0, Math.min(nextIdx, resolvedSections.length - 1));
    recordTimeForActive();
    setSectionIdx(bounded);
    if (scrollTop) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    const firstQ = (questionsBySectionId.get(resolvedSections[bounded].id) ?? [])[0];
    if (firstQ) {
      activeQIdRef.current = firstQ.id;
      activeStartRef.current = Date.now();
      indexRef.current = questionGlobalIndex.get(firstQ.id) ?? 0;
      // Persist the new position (and any pending answers) through the single save queue.
      void flushSave({ force: true });
    }
  };

  const scrollToQuestion = (qid: string) => {
    focusQuestionForTracking(qid);
    const el = document.getElementById(`q-${qid}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      setHighlightedQId(qid);
      window.setTimeout(() => {
        setHighlightedQId((curr) => (curr === qid ? null : curr));
      }, 1500);
    }
  };

  const timeUp = remainingSec === 0;

  const updateAnswer = (qid: string, updater: (prev: LocalAnswer) => LocalAnswer) => {
    if (timeUp) return; // time is over: answers are locked while the attempt is submitted
    focusQuestionForTracking(qid);
    setAnswers((curr) => {
      const prev = curr[qid] ?? {
        selectedOptions: [],
        answerText: "",
        isFlagged: false,
        timeSpentSec: 0,
      };
      const next = updater(prev);
      const updated = { ...curr, [qid]: next };
      answersRef.current = updated;
      return updated;
    });
    markDirty(qid);
    setSaveState("idle");
  };

  const handleAbandon = async () => {
    if (!attempt) return;
    setSubmitting(true);
    try {
      await abandonAttempt(attempt.id);
      router.replace(
        examDetail?.slug ? `/papers/${examDetail.slug}` : attempt.examId ? "/papers" : "/practice",
      );
    } catch {
      setSubmitting(false);
    }
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % resolvedSections.length;
    else if (e.key === "ArrowLeft")
      nextIdx = (idx - 1 + resolvedSections.length) % resolvedSections.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = resolvedSections.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      selectSection(nextIdx);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <div className="flex items-center gap-3 text-muted">
          <Loader2 className="size-5 animate-spin text-primary" />
          <span>Loading exam…</span>
        </div>
      </div>
    );
  }

  if (loadErr) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center p-6 text-center">
        <Card className="w-full p-8">
          <h1 className="text-xl font-bold">
            {loadErr.code === "not_authenticated" ? "Sign in required" : "Could not open attempt"}
          </h1>
          <p className="mt-2 text-sm text-muted">{loadErr.message}</p>
          <div className="mt-6 flex justify-center gap-3">
            {loadErr.code === "not_authenticated" ? (
              <a href={googleLoginUrl(`/test/${attemptId}`)} className={buttonVariants()}>
                Continue with Google
              </a>
            ) : (
              <Link href="/papers" className={buttonVariants()}>
                Back to papers
              </Link>
            )}
          </div>
        </Card>
      </div>
    );
  }

  if (!attempt || attempt.questions.length === 0 || resolvedSections.length === 0) return null;

  if (attempt.status === "abandoned") {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center p-6 text-center">
        <Card className="w-full p-8">
          <h1 className="text-xl font-bold">Attempt abandoned</h1>
          <p className="mt-2 text-sm text-muted">
            This attempt was discarded and can no longer be resumed.
          </p>
          <Link href="/papers" className={buttonVariants({ className: "mt-6" })}>
            Browse papers
          </Link>
        </Card>
      </div>
    );
  }

  const activeSection = resolvedSections[Math.min(sectionIdx, resolvedSections.length - 1)];
  const activeGroups = activeSection.groupIds
    .map((gid) => groupById.get(gid))
    .filter((g): g is QuestionGroup => Boolean(g));
  const activeSectionQuestions = questionsBySectionId.get(activeSection.id) ?? [];

  const answeredCount = attempt.questions.filter((item) => isAnswered(answers[item.id])).length;
  const flaggedCount = attempt.questions.filter((item) => answers[item.id]?.isFlagged).length;
  const blankCount = attempt.questions.length - answeredCount;
  const lowTime = remainingSec !== null && remainingSec <= 300;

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
    examDetail?.generalInstructions && examDetail.generalInstructions.length > 0,
  );
  const showSectionHeader =
    resolvedSections.length > 1 || showPartEyebrow || Boolean(activeSection.marksDisplay);

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      {/* Sticky Top Header + Section Tabs */}
      <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
          <div className="flex min-w-0 items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Exit exam"
              onClick={() => setExitModal(true)}
            >
              <X />
            </Button>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-bold leading-tight sm:text-base">
                {attempt.title}
              </h1>
              <p className="flex flex-wrap items-center gap-x-2 truncate text-xs text-muted tabular">
                <span>
                  {answeredCount}/{attempt.questions.length} answered
                  {flaggedCount > 0 ? ` · ${flaggedCount} flagged` : ""}
                  {saveState === "saving"
                    ? " · Saving…"
                    : saveState === "saved"
                      ? " · Saved"
                      : saveState === "error"
                        ? " · Retry save"
                        : ""}
                </span>
                <span className="hidden items-center gap-1.5 sm:inline-flex">
                  <span aria-hidden="true">·</span>
                  <Scale className="size-3" aria-hidden="true" />
                  +{fmtScore(attempt.markingScheme.correct)} /{" "}
                  {fmtScore(attempt.markingScheme.wrong)}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {remainingSec !== null && (
              <div
                aria-live="off"
                className={cn(
                  "flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm font-bold tabular",
                  lowTime
                    ? "border-error/40 bg-error-tint text-error"
                    : "border-border bg-surface-2 text-foreground",
                )}
              >
                <Clock className="size-4" aria-hidden="true" />
                {formatCountdown(remainingSec)}
              </div>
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
            <Button size="sm" onClick={() => setSubmitModal(true)} disabled={submitting}>
              <Send className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">Submit</span>
            </Button>
          </div>
        </div>

        {/* Single-Row Scrollable Section Tablist (grouped by Part I / Part II) */}
        {resolvedSections.length > 1 && (
          <div className="border-t border-border/70 bg-surface">
            <div
              role="tablist"
              aria-label="Exam sections"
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
                    const secAnswered = secQs.filter((q) => isAnswered(answers[q.id])).length;
                    const fullTitle = fullSectionTitle(sec, hasMultipleParts);
                    return (
                      <button
                        key={sec.id}
                        ref={(el) => {
                          tabRefs.current[i] = el;
                        }}
                        id={`exam-sec-tab-${sec.id}`}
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
                          {secAnswered}/{secQs.length}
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

      {timeUp && (
        <div
          role="alert"
          className="border-b border-error/30 bg-error-tint px-4 py-2.5 text-center text-sm font-semibold text-error"
        >
          Time is up. Your saved answers are being submitted…
          {!submitting && " Retrying in a moment."}
        </div>
      )}

      <div className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-4 py-6 lg:grid-cols-[1fr_280px]">
        <main
          role={resolvedSections.length > 1 ? "tabpanel" : undefined}
          aria-labelledby={
            resolvedSections.length > 1 ? `exam-sec-tab-${activeSection.id}` : undefined
          }
          className="min-w-0 space-y-6"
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
                {examDetail!.generalInstructions!.map((line, i) => (
                  <li key={i}>
                    <RichMathText text={line} />
                  </li>
                ))}
              </ul>
            </details>
          )}

          {/* Unified Part & Section Header Banner */}
          {showSectionHeader && (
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
          )}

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

                  <div className="space-y-4">
                    {groupQuestions.map((q) => {
                      const gIdx = questionGlobalIndex.get(q.id) ?? 0;
                      const ans = answers[q.id] ?? {
                        selectedOptions: [],
                        answerText: "",
                        isFlagged: false,
                        timeSpentSec: 0,
                      };
                      const emptyStem = !q.stem.trim();
                      const isAeFree = isAeChoiceFreeResponse(q, group);
                      const displayNum = q.number ?? gIdx + 1;
                      const qLabel = `Question ${displayNum}`;
                      const showSeparateLabel = Boolean(
                        q.label?.trim() && !q.stem.trim().startsWith(q.label.trim()),
                      );
                      const compactOptions =
                        q.answerType === "single_choice" && areOptionsCompact(q.options);
                      const hasSelection =
                        ans.selectedOptions.length > 0 &&
                        (q.answerType === "single_choice" ||
                          q.answerType === "multi_choice" ||
                          isAeFree);

                      return (
                        <Card
                          key={q.id}
                          id={`q-${q.id}`}
                          className={cn(
                            "scroll-mt-32 p-4 transition-shadow sm:p-6",
                            highlightedQId === q.id &&
                              "ring-2 ring-primary ring-offset-2 ring-offset-background",
                          )}
                        >
                          {/* Exam-Safe Question Header Row */}
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex min-w-8 items-center justify-center rounded-lg bg-surface-2 px-2 py-0.5 text-sm font-bold text-foreground tabular">
                                {displayNum}.
                              </span>
                              {q.marksDisplay && (
                                <span className="text-xs font-semibold text-muted telemetry">
                                  {q.marksDisplay}
                                </span>
                              )}
                              {q.answerType === "multi_choice" && (
                                <Badge tone="secondary">Select all that apply</Badge>
                              )}
                              {q.answerType === "open_ended" && (
                                <Badge tone="neutral">Unscored essay</Badge>
                              )}
                              {q.status === "question_error" && (
                                <Badge tone="accent">
                                  <AlertTriangle className="size-3" aria-hidden="true" /> Question
                                  error · Unscored
                                </Badge>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5">
                              {hasSelection && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() =>
                                    updateAnswer(q.id, (prev) => ({
                                      ...prev,
                                      selectedOptions: [],
                                      answerText: isAeFree ? "" : prev.answerText,
                                    }))
                                  }
                                >
                                  Clear
                                </Button>
                              )}
                              <Button
                                variant={ans.isFlagged ? "accent" : "outline"}
                                size="sm"
                                aria-pressed={ans.isFlagged}
                                onClick={() =>
                                  updateAnswer(q.id, (prev) => ({
                                    ...prev,
                                    isFlagged: !prev.isFlagged,
                                  }))
                                }
                              >
                                <Flag className="size-3.5" aria-hidden="true" />
                                {ans.isFlagged ? "Flagged" : "Flag"}
                              </Button>
                            </div>
                          </div>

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
                                  const selected = ans.selectedOptions.includes(opt.label);
                                  return (
                                    <button
                                      key={opt.label}
                                      type="button"
                                      role="radio"
                                      aria-checked={selected}
                                      onClick={() =>
                                        updateAnswer(q.id, (prev) => ({
                                          ...prev,
                                          selectedOptions: selected ? [] : [opt.label],
                                        }))
                                      }
                                      className={cn(
                                        "flex w-full items-start gap-3 rounded-xl border px-3.5 py-2.5 text-left text-[15px] transition-colors",
                                        selected
                                          ? "border-primary bg-primary-tint font-medium"
                                          : "border-border bg-surface hover:border-primary/40 hover:bg-surface-2/50",
                                      )}
                                    >
                                      <span
                                        className={cn(
                                          "mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border text-xs font-bold",
                                          selected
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
                                {q.options.map((opt) => {
                                  const selected = ans.selectedOptions.includes(opt.label);
                                  return (
                                    <button
                                      key={opt.label}
                                      type="button"
                                      role="checkbox"
                                      aria-checked={selected}
                                      onClick={() =>
                                        updateAnswer(q.id, (prev) => ({
                                          ...prev,
                                          selectedOptions: selected
                                            ? prev.selectedOptions.filter((x) => x !== opt.label)
                                            : [...prev.selectedOptions, opt.label].sort(),
                                        }))
                                      }
                                      className={cn(
                                        "flex w-full items-start gap-3 rounded-xl border px-3.5 py-2.5 text-left text-[15px] transition-colors",
                                        selected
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
                                      <RichMathText
                                        text={opt.text || ""}
                                        className="leading-relaxed"
                                      />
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
                                    const selected = ans.selectedOptions.includes(label);
                                    return (
                                      <button
                                        key={label}
                                        type="button"
                                        aria-pressed={selected}
                                        onClick={() =>
                                          updateAnswer(q.id, (prev) => ({
                                            ...prev,
                                            selectedOptions: selected ? [] : [label],
                                            answerText: selected ? "" : label,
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
                                  htmlFor={`fr-${q.id}`}
                                  className="block text-xs font-semibold text-muted"
                                >
                                  Your answer
                                </label>
                                <input
                                  id={`fr-${q.id}`}
                                  type="text"
                                  value={ans.answerText}
                                  onChange={(e) =>
                                    updateAnswer(q.id, (prev) => ({
                                      ...prev,
                                      answerText: e.target.value,
                                    }))
                                  }
                                  placeholder="Type your exact short answer or number…"
                                  className="h-11 w-full max-w-md rounded-xl border border-border bg-surface px-3.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
                                />
                              </div>
                            )}

                            {q.answerType === "open_ended" && (
                              <div className="space-y-1.5">
                                <div className="flex items-center justify-between">
                                  <label
                                    htmlFor={`essay-${q.id}`}
                                    className="text-xs font-semibold text-muted"
                                  >
                                    Your written response
                                  </label>
                                  <span className="text-xs text-muted tabular">
                                    {ans.answerText.trim()
                                      ? ans.answerText.trim().split(/\s+/).length
                                      : 0}{" "}
                                    words
                                  </span>
                                </div>
                                <textarea
                                  id={`essay-${q.id}`}
                                  rows={6}
                                  value={ans.answerText}
                                  onChange={(e) =>
                                    updateAnswer(q.id, (prev) => ({
                                      ...prev,
                                      answerText: e.target.value,
                                    }))
                                  }
                                  placeholder="Write your essay or structured response here…"
                                  className="w-full rounded-xl border border-border bg-surface p-3.5 text-sm leading-relaxed outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
                                />
                              </div>
                            )}
                          </div>
                        </Card>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>

          {/* Bottom Section-to-Section Navigation & Submit */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
            {resolvedSections.length > 1 && sectionIdx > 0 ? (
              <Button variant="outline" onClick={() => selectSection(sectionIdx - 1)}>
                <ChevronLeft className="size-4" aria-hidden="true" />
                <span className="max-w-[200px] truncate">
                  {truncateLabel(fullSectionTitle(resolvedSections[sectionIdx - 1], false))}
                </span>
              </Button>
            ) : (
              <div />
            )}

            {resolvedSections.length > 1 && sectionIdx < resolvedSections.length - 1 ? (
              <Button onClick={() => selectSection(sectionIdx + 1)}>
                <span className="max-w-[200px] truncate">
                  Next: {truncateLabel(fullSectionTitle(resolvedSections[sectionIdx + 1], false))}
                </span>
                <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
            ) : (
              <Button onClick={() => setSubmitModal(true)} disabled={submitting}>
                <CheckCircle2 className="size-4" aria-hidden="true" /> Review &amp; Submit
              </Button>
            )}
          </div>
        </main>

        {/* Desktop Sticky Navigator Sidebar */}
        <aside className="hidden lg:block">
          <div className="sticky top-28 space-y-4">
            {resolvedSections.length > 1 && (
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
                          const secAnswered = secQs.filter((q) =>
                            isAnswered(answers[q.id]),
                          ).length;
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
                                  {secAnswered}/{secQs.length}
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
                  {resolvedSections.length > 1 ? "Section questions" : "Questions"}
                </h2>
                <span className="text-xs text-muted tabular">
                  {activeSectionQuestions.filter((q) => isAnswered(answers[q.id])).length}/
                  {activeSectionQuestions.length}
                </span>
              </div>
              <div className="mt-3 grid max-h-[42dvh] grid-cols-5 gap-1.5 overflow-y-auto pr-1">
                {activeSectionQuestions.map((item, i) => {
                  const a = answers[item.id];
                  const done = isAnswered(a);
                  const flagged = a?.isFlagged;
                  const num = item.number ?? i + 1;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => scrollToQuestion(item.id)}
                      aria-label={`Jump to question ${num}`}
                      className={cn(
                        "grid aspect-square place-items-center rounded-lg border text-xs font-semibold tabular transition-colors",
                        flagged
                          ? "border-accent bg-accent-tint text-warning"
                          : done
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-surface text-muted hover:bg-surface-2 hover:text-foreground",
                      )}
                    >
                      {num}
                    </button>
                  );
                })}
              </div>
              <div className="mt-4 space-y-1.5 border-t border-border pt-3 text-xs text-muted">
                <div className="flex justify-between">
                  <span>Answered</span>
                  <span className="font-semibold text-foreground tabular">{answeredCount}</span>
                </div>
                <div className="flex justify-between">
                  <span>Unanswered</span>
                  <span className="font-semibold text-foreground tabular">{blankCount}</span>
                </div>
                <div className="flex justify-between">
                  <span>Flagged</span>
                  <span className="font-semibold text-warning tabular">{flaggedCount}</span>
                </div>
              </div>
              <Button
                size="sm"
                className="mt-3 w-full"
                onClick={() => setSubmitModal(true)}
                disabled={submitting}
              >
                <Send className="size-3.5" aria-hidden="true" /> Review &amp; Submit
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
          {resolvedSections.length > 1 && (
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
                      const secAnswered = secQs.filter((q) => isAnswered(answers[q.id])).length;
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
                            {secAnswered}/{secQs.length}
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
              {resolvedSections.length > 1 ? "Current section questions" : "Questions"}
            </p>
            <div className="grid max-h-60 grid-cols-6 gap-2 overflow-y-auto">
              {activeSectionQuestions.map((item, i) => {
                const a = answers[item.id];
                const done = isAnswered(a);
                const flagged = a?.isFlagged;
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
                      flagged
                        ? "border-accent bg-accent-tint text-warning"
                        : done
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-surface text-muted",
                    )}
                  >
                    {num}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </Dialog>

      {/* Submit Dialog */}
      <Dialog
        open={submitModal}
        onClose={() => !submitting && setSubmitModal(false)}
        title="Submit your exam?"
        description="Once submitted, your answers will be graded and solutions unlocked."
      >
        <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-surface-2 p-3">
            <dt className="text-xs text-muted">Answered</dt>
            <dd className="mt-1 text-lg font-bold text-primary tabular">{answeredCount}</dd>
          </div>
          <div className="rounded-xl bg-surface-2 p-3">
            <dt className="text-xs text-muted">Blank</dt>
            <dd className="mt-1 text-lg font-bold tabular">{blankCount}</dd>
          </div>
          <div className="rounded-xl bg-surface-2 p-3">
            <dt className="text-xs text-muted">Flagged</dt>
            <dd className="mt-1 text-lg font-bold text-warning tabular">{flaggedCount}</dd>
          </div>
        </dl>
        {resolvedSections.length > 1 && (
          <div className="mt-3 max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-border bg-surface-2/40 p-3 text-xs">
            {resolvedSections.map((sec) => {
              const secQs = questionsBySectionId.get(sec.id) ?? [];
              const secAnswered = secQs.filter((q) => isAnswered(answers[q.id])).length;
              const secFlagged = secQs.filter((q) => answers[q.id]?.isFlagged).length;
              return (
                <div key={sec.id} className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-foreground">
                    {fullSectionTitle(sec, false)}
                  </span>
                  <span className="shrink-0 text-muted tabular">
                    {secAnswered}/{secQs.length}
                    {secFlagged > 0 ? ` · ${secFlagged} flagged` : ""}
                  </span>
                </div>
              );
            })}
          </div>
        )}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => setSubmitModal(false)} disabled={submitting}>
            Keep working
          </Button>
          <Button onClick={() => void handleSubmit()} disabled={submitting}>
            {submitting && <Loader2 className="animate-spin" aria-hidden="true" />}
            Submit exam
          </Button>
        </div>
      </Dialog>

      {/* Exit / Abandon Dialog */}
      <Dialog
        open={exitModal}
        onClose={() => !submitting && setExitModal(false)}
        title="Leave exam?"
        description="Your answers are saved automatically. The exam timer keeps running while you're away: if time runs out, the attempt is submitted with your saved answers. You can also abandon this attempt."
      >
        <div className="mt-5 flex flex-col gap-2">
          <Button
            onClick={async () => {
              recordTimeForActive();
              await flushSave();
              router.push(
                examDetail?.slug
                  ? `/papers/${examDetail.slug}`
                  : attempt.examId
                    ? "/papers"
                    : "/practice",
              );
            }}
          >
            Save &amp; exit (timer keeps running)
          </Button>
          <Button variant="outline" onClick={() => void handleAbandon()} disabled={submitting}>
            Abandon attempt
          </Button>
          <Button variant="ghost" onClick={() => setExitModal(false)}>
            Stay in exam
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
