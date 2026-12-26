"use client";
import {
  AlertTriangle,
  Ban,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  EyeOff,
  Flag,
  Grid2x2,
  Loader2,
  Scale,
  Send,
  X,
} from "lucide-react";
import { MotionConfig } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import {
  DataTable,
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
  shortSectionTitle,
} from "@/lib/paper-sections";
import { cn } from "@/lib/utils";
import {
  countWords,
  getSectionAccentColor,
  HeaderProgressBar,
  isRedundantNumberLabel,
  SectionTabBar,
  SplitGroupLayout,
  stripDuplicateLeadingNumber,
} from "./runner-ui";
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
type ExamPaletteFilter = "all" | "blank" | "flagged";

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

function buildResolvedSections(
  attempt: AttemptActive,
  examDetail: ExamDetail | null,
): SectionDetail[] {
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
  const [eliminatedByQ, setEliminatedByQ] = useState<Record<string, string[]>>({});
  const [paletteFilter, setPaletteFilter] = useState<ExamPaletteFilter>("all");
  const [activeVisibleQId, setActiveVisibleQId] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState<number | null>(null);
  const [timerHidden, setTimerHidden] = useState(false);
  const [fiveMinBannerDismissed, setFiveMinBannerDismissed] = useState(false);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [submitting, setSubmitting] = useState(false);
  const [submitModal, setSubmitModal] = useState(false);
  const [exitModal, setExitModal] = useState(false);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [highlightedQId, setHighlightedQId] = useState<string | null>(null);

  const dirtyRef = useRef<Set<string>>(new Set());
  const revRef = useRef<Map<string, number>>(new Map());
  const inFlightRef = useRef<Promise<void> | null>(null);
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const indexRef = useRef(0);
  const activeQIdRef = useRef<string | null>(null);
  const activeStartRef = useRef<number>(Date.now());
  const autoSubmittedRef = useRef(false);

  // Load attempt & parent exam structure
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

  const safeSectionIdx = Math.min(sectionIdx, Math.max(0, resolvedSections.length - 1));
  const activeSection = resolvedSections[safeSectionIdx];
  const activeSectionQuestions = useMemo(
    () => (activeSection ? (questionsBySectionId.get(activeSection.id) ?? []) : []),
    [activeSection, questionsBySectionId],
  );

  // Scroll-spy active question highlight for the right palette
  useEffect(() => {
    if (activeSectionQuestions.length === 0 || typeof IntersectionObserver === "undefined") return;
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
          setActiveVisibleQId(visible[0].target.id.replace(/^q-/, ""));
        }
      },
      { rootMargin: "-120px 0px -55% 0px", threshold: 0.05 },
    );
    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [activeSectionQuestions]);

  // Auto-unmask countdown when entering the final 5 minutes so students are never caught off-guard
  useEffect(() => {
    if (remainingSec !== null && remainingSec <= 300 && timerHidden) {
      setTimerHidden(false);
    }
  }, [remainingSec, timerHidden]);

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

  const markSaved = useCallback((sentRevs: Map<string, number>) => {
    for (const [qid, rev] of sentRevs) {
      if (revRef.current.get(qid) === rev) dirtyRef.current.delete(qid);
    }
  }, []);

  const flushSave = useCallback(
    async (opts?: { force?: boolean; keepalive?: boolean }): Promise<void> => {
      if (!attempt || attempt.status !== "in_progress") return;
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

  // Save on tab hide / close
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

  // Server-synced countdown + auto-submit at 00:00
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

  const timeUp = remainingSec === 0;

  const updateAnswer = useCallback(
    (qid: string, updater: (prev: LocalAnswer) => LocalAnswer) => {
      if (timeUp) return;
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
    },
    [timeUp, focusQuestionForTracking, markDirty],
  );

  // Keyboard shortcut: press `F` to flag/unflag the currently visible question
  useEffect(() => {
    if (!activeVisibleQId || submitModal || exitModal || paletteOpen || timeUp) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
        return;
      }
      if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        updateAnswer(activeVisibleQId, (prev) => ({ ...prev, isFlagged: !prev.isFlagged }));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeVisibleQId, submitModal, exitModal, paletteOpen, timeUp, updateAnswer]);

  const toggleEliminate = (qid: string, label: string) => {
    if (timeUp) return;
    setEliminatedByQ((curr) => {
      const list = curr[qid] ?? [];
      const exists = list.includes(label);
      return {
        ...curr,
        [qid]: exists ? list.filter((x) => x !== label) : [...list, label],
      };
    });
  };

  const selectSection = (nextIdx: number, scrollTop = true) => {
    if (!attempt || resolvedSections.length === 0) return;
    const bounded = Math.max(0, Math.min(nextIdx, resolvedSections.length - 1));
    recordTimeForActive();
    setSectionIdx(bounded);
    setPaletteFilter("all");
    if (scrollTop) {
      window.scrollTo({ top: 0, behavior: "instant" });
      requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "instant" }));
    }
    const firstQ = (questionsBySectionId.get(resolvedSections[bounded].id) ?? [])[0];
    if (firstQ) {
      activeQIdRef.current = firstQ.id;
      activeStartRef.current = Date.now();
      indexRef.current = questionGlobalIndex.get(firstQ.id) ?? 0;
      void flushSave({ force: true });
    }
  };

  const scrollToQuestion = (qid: string) => {
    focusQuestionForTracking(qid);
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

  const jumpAcrossSectionsTo = (predicate: (q: Question) => boolean, filterToSet?: ExamPaletteFilter) => {
    for (let sIdx = 0; sIdx < resolvedSections.length; sIdx++) {
      const qs = questionsBySectionId.get(resolvedSections[sIdx].id) ?? [];
      const match = qs.find(predicate);
      if (match) {
        setSubmitModal(false);
        setPaletteOpen(false);
        if (sIdx !== safeSectionIdx) {
          selectSection(sIdx, false);
        }
        if (filterToSet) setPaletteFilter(filterToSet);
        window.setTimeout(() => scrollToQuestion(match.id), 90);
        return;
      }
    }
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
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {loadErr.code === "not_authenticated" ? (
              <>
                <Link
                  href={`/login?next=${encodeURIComponent(`/test/${attemptId}`)}`}
                  className={buttonVariants({ variant: "outline" })}
                >
                  Sign in with email
                </Link>
                <a href={googleLoginUrl(`/test/${attemptId}`)} className={buttonVariants()}>
                  Continue with Google
                </a>
              </>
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

  if (!attempt || attempt.questions.length === 0 || resolvedSections.length === 0 || !activeSection) {
    return null;
  }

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

  const activeGroups = activeSection.groupIds
    .map((gid) => groupById.get(gid))
    .filter((g): g is QuestionGroup => Boolean(g));
  const activeAccent = getSectionAccentColor(activeSection.subjectSlug, safeSectionIdx);

  const answeredCount = attempt.questions.filter((item) => isAnswered(answers[item.id])).length;
  const flaggedCount = attempt.questions.filter((item) => answers[item.id]?.isFlagged).length;
  const blankCount = attempt.questions.length - answeredCount;
  const urgentTime = remainingSec !== null && remainingSec <= 300;
  const cautionTime = remainingSec !== null && remainingSec > 300 && remainingSec <= 900;

  const secBlankCount = activeSectionQuestions.filter((q) => !isAnswered(answers[q.id])).length;
  const secFlaggedCount = activeSectionQuestions.filter((q) => answers[q.id]?.isFlagged).length;
  const filteredPaletteQuestions = activeSectionQuestions.filter((q) => {
    if (paletteFilter === "blank") return !isAnswered(answers[q.id]);
    if (paletteFilter === "flagged") return Boolean(answers[q.id]?.isFlagged);
    return true;
  });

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

  const wrongMarkingDisplay =
    attempt.markingScheme.wrong === 0
      ? "0"
      : `−${fmtScore(Math.abs(attempt.markingScheme.wrong))}`;

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-dvh flex-col bg-background">
        {/* Sticky Top Header + Section Tabs + 2px Progress Edge */}
        <header className="sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-4">
            <div className="flex min-w-0 items-center gap-2">
              <Button
                variant="ghost"
                size="icon"
                aria-label="Exit exam"
                onClick={() => {
                  setConfirmAbandon(false);
                  setExitModal(true);
                }}
              >
                <X />
              </Button>
              <div className="min-w-0">
                <h1 className="truncate font-display text-sm font-bold leading-tight sm:text-base">
                  {attempt.title}
                </h1>
                <p className="flex flex-wrap items-center gap-x-2 truncate text-[11px] text-muted tabular sm:text-xs">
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
                    +{fmtScore(attempt.markingScheme.correct)} / {wrongMarkingDisplay}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {remainingSec !== null && (
                <button
                  type="button"
                  onClick={() => !urgentTime && setTimerHidden((h) => !h)}
                  title={
                    urgentTime
                      ? "Less than 5 minutes left"
                      : timerHidden
                        ? "Show remaining time"
                        : "Click to hide timer"
                  }
                  aria-label={
                    timerHidden
                      ? "Timer hidden. Click to show remaining time"
                      : `Time remaining: ${formatCountdown(remainingSec)}`
                  }
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold tabular transition-colors sm:text-sm",
                    urgentTime
                      ? "border-error/45 bg-error-tint text-error"
                      : cautionTime
                        ? "border-warning/40 bg-accent-tint/70 text-warning"
                        : "border-border bg-surface-2 text-foreground hover:bg-surface-2/80",
                  )}
                >
                  {timerHidden ? (
                    <>
                      <EyeOff className="size-3.5 text-muted" aria-hidden="true" />
                      <span className="text-muted">Hidden</span>
                    </>
                  ) : (
                    <>
                      <Clock
                        className={cn("size-4", urgentTime && "animate-pulse")}
                        aria-hidden="true"
                      />
                      <span>{formatCountdown(remainingSec)}</span>
                    </>
                  )}
                </button>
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
              <Button size="sm" onClick={() => setSubmitModal(true)} disabled={submitting}>
                <Send className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">Submit</span>
              </Button>
            </div>
          </div>

          {resolvedSections.length > 1 && (
            <SectionTabBar
              partGroups={partGroups}
              sections={resolvedSections}
              activeIdx={safeSectionIdx}
              onSelect={(idx) => selectSection(idx)}
              getCountLabel={(sec) => {
                const secQs = questionsBySectionId.get(sec.id) ?? [];
                const secAnswered = secQs.filter((q) => isAnswered(answers[q.id])).length;
                return `${secAnswered}/${secQs.length}`;
              }}
              idPrefix="exam-sec-tab"
              ariaLabel="Exam sections"
              layoutId="exam-section-tab-indicator"
            />
          )}

          <HeaderProgressBar
            completed={answeredCount}
            total={attempt.questions.length}
            color={urgentTime ? "var(--error)" : activeAccent}
          />
        </header>

        {/* Urgent 5-Minute Notice (dismissible) or Time-Up Alert */}
        {timeUp ? (
          <div
            role="alert"
            className="border-b border-error/30 bg-error-tint px-4 py-2.5 text-center text-sm font-semibold text-error"
          >
            Time is up. Your saved answers are being submitted…
            {!submitting && " Retrying in a moment."}
          </div>
        ) : (
          urgentTime &&
          !fiveMinBannerDismissed && (
            <div
              role="status"
              className="flex items-center justify-center gap-3 border-b border-error/25 bg-error-tint/70 px-4 py-2 text-xs font-semibold text-error sm:text-sm"
            >
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              <span>
                Under 5 minutes left — {blankCount} blank
                {flaggedCount > 0 ? `, ${flaggedCount} flagged` : ""}.
              </span>
              <button
                type="button"
                onClick={() => setFiveMinBannerDismissed(true)}
                aria-label="Dismiss time warning"
                className="rounded p-0.5 hover:bg-error/15"
              >
                <X className="size-3.5" />
              </button>
            </div>
          )
        )}

        <div className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-4 py-5 sm:py-6 lg:grid-cols-[1fr_280px]">
          <main
            role={resolvedSections.length > 1 ? "tabpanel" : undefined}
            aria-labelledby={
              resolvedSections.length > 1 ? `exam-sec-tab-${activeSection.id}` : undefined
            }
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
            )}

            {/* Question Groups with Sticky Split-View for Passages & Analytical Puzzles */}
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
                    {groupQuestions.map((q) => {
                      const gIdx = questionGlobalIndex.get(q.id) ?? 0;
                      const ans = answers[q.id] ?? {
                        selectedOptions: [],
                        answerText: "",
                        isFlagged: false,
                        timeSpentSec: 0,
                      };
                      const eliminated = eliminatedByQ[q.id] ?? [];
                      const emptyStem = !q.stem.trim();
                      const isAeFree = isAeChoiceFreeResponse(q, group);
                      const displayNum = q.number ?? gIdx + 1;
                      const qLabel = `Question ${displayNum}`;
                      const showSeparateLabel = Boolean(
                        q.label?.trim() &&
                          !isRedundantNumberLabel(q.label, displayNum) &&
                          !q.stem.trim().startsWith(q.label.trim()),
                      );
                      const compactOptions =
                        q.answerType === "single_choice" && areOptionsCompact(q.options);
                      const hasSelection =
                        ans.selectedOptions.length > 0 &&
                        (q.answerType === "single_choice" ||
                          q.answerType === "multi_choice" ||
                          isAeFree);

                      const cleanedStem =
                        q.answerType === "open_ended"
                          ? stripDuplicateLeadingNumber(q.stem, displayNum)
                          : q.stem;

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
                                <span className="text-xs font-semibold text-muted tabular">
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
                                title="Flag for review (Shortcut: F)"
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
                              text={cleanedStem}
                              className="text-[15px] leading-relaxed text-foreground sm:text-base"
                            />
                          )}
                          {q.table && <DataTable data={q.table} className="mt-3" />}
                          <QuestionImages images={q.images} placement="below_stem" />

                          {/* Answer Controls (with Right-Click / Button Option Elimination on MCQs) */}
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
                                  const isCrossedOut = !selected && eliminated.includes(opt.label);
                                  return (
                                    <div key={opt.label} className="group/opt relative flex">
                                      <button
                                        type="button"
                                        role="radio"
                                        aria-checked={selected}
                                        onContextMenu={(e) => {
                                          e.preventDefault();
                                          if (!selected) toggleEliminate(q.id, opt.label);
                                        }}
                                        onClick={() => {
                                          if (isCrossedOut) {
                                            toggleEliminate(q.id, opt.label);
                                          }
                                          updateAnswer(q.id, (prev) => ({
                                            ...prev,
                                            selectedOptions: selected ? [] : [opt.label],
                                          }));
                                        }}
                                        className={cn(
                                          "flex w-full items-start gap-3 rounded-xl border px-3.5 py-2.5 pr-9 text-left text-[15px] transition-all",
                                          selected
                                            ? "border-primary bg-primary-tint font-medium shadow-xs"
                                            : isCrossedOut
                                              ? "border-border/70 bg-surface-2/40 text-muted line-through opacity-55"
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
                                      {!selected && (
                                        <button
                                          type="button"
                                          onClick={() => toggleEliminate(q.id, opt.label)}
                                          aria-label={
                                            isCrossedOut
                                              ? `Restore option ${opt.label}`
                                              : `Eliminate option ${opt.label}`
                                          }
                                          title={
                                            isCrossedOut
                                              ? "Restore option"
                                              : "Cross out option (or right-click)"
                                          }
                                          className={cn(
                                            "absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-md text-muted transition-opacity hover:bg-surface-2 hover:text-foreground",
                                            isCrossedOut
                                              ? "opacity-90"
                                              : "opacity-0 focus-visible:opacity-100 group-hover/opt:opacity-80",
                                          )}
                                        >
                                          <Ban className="size-3.5" aria-hidden="true" />
                                        </button>
                                      )}
                                    </div>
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
                                    {countWords(ans.answerText)} words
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
                  </SplitGroupLayout>
                );
              })}
            </div>

            {/* Bottom Section-to-Section Navigation & Submit */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
              {resolvedSections.length > 1 && safeSectionIdx > 0 ? (
                <Button variant="outline" onClick={() => selectSection(safeSectionIdx - 1)}>
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  <span className="max-w-[200px] truncate">
                    {shortSectionTitle(resolvedSections[safeSectionIdx - 1], hasMultipleParts)}
                  </span>
                </Button>
              ) : (
                <div />
              )}

              {resolvedSections.length > 1 && safeSectionIdx < resolvedSections.length - 1 ? (
                <Button onClick={() => selectSection(safeSectionIdx + 1)}>
                  <span className="max-w-[200px] truncate">
                    Next:{" "}
                    {shortSectionTitle(resolvedSections[safeSectionIdx + 1], hasMultipleParts)}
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

          {/* Streamlined Desktop Sticky Navigator Sidebar (no duplicate Sections card) */}
          <aside className="hidden lg:block">
            <div className="sticky top-28 space-y-4">
              <Card className="p-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xs font-bold uppercase tracking-wide text-muted">
                    {resolvedSections.length > 1
                      ? shortSectionTitle(activeSection, hasMultipleParts)
                      : "Questions"}
                  </h2>
                  <span className="text-xs font-semibold text-foreground tabular">
                    {activeSectionQuestions.filter((q) => isAnswered(answers[q.id])).length}/
                    {activeSectionQuestions.length}
                  </span>
                </div>

                {/* Quick Filter Pills: All / Blank / Flagged */}
                <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-lg bg-surface-2 p-0.5 text-[11px] font-semibold">
                  {(
                    [
                      { k: "all", label: "All" },
                      { k: "blank", label: `Blank (${secBlankCount})` },
                      { k: "flagged", label: `Flag (${secFlaggedCount})` },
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
                      const a = answers[item.id];
                      const done = isAnswered(a);
                      const flagged = Boolean(a?.isFlagged);
                      const isActive = activeVisibleQId === item.id;
                      const num = item.number ?? i + 1;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => scrollToQuestion(item.id)}
                          aria-label={`Jump to question ${num}${done ? ", answered" : ", blank"}${flagged ? ", flagged" : ""}`}
                          className={cn(
                            "relative grid aspect-square place-items-center rounded-lg border text-xs font-semibold tabular transition-all",
                            isActive && "ring-2 ring-primary ring-offset-1 ring-offset-surface",
                            done
                              ? "border-primary bg-primary text-primary-foreground"
                              : flagged
                                ? "border-accent bg-accent-tint/70 text-warning"
                                : "border-border bg-surface text-muted hover:bg-surface-2 hover:text-foreground",
                          )}
                        >
                          <span>{num}</span>
                          {/* Amber corner dot preserves "answered" blue fill while signaling Flagged */}
                          {flagged && (
                            <span
                              className="absolute -right-1 -top-1 size-2.5 rounded-full bg-accent ring-2 ring-surface"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                {blankCount > 0 && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-3 w-full"
                    onClick={() => jumpAcrossSectionsTo((q) => !isAnswered(answers[q.id]))}
                  >
                    Jump to next blank ({blankCount})
                  </Button>
                )}

                <div className="mt-3.5 space-y-1.5 border-t border-border pt-3 text-xs text-muted">
                  <div className="flex justify-between">
                    <span>Answered</span>
                    <span className="font-semibold text-foreground tabular">{answeredCount}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Blank</span>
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
                <p className="mt-2.5 text-center text-[11px] text-muted">
                  Tip: Right-click an option to cross out · Press <kbd className="font-semibold">F</kbd> to flag
                </p>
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
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wide text-muted">Sections</p>
                <div className="grid gap-1">
                  {resolvedSections.map((sec, i) => {
                    const active = i === safeSectionIdx;
                    const secQs = questionsBySectionId.get(sec.id) ?? [];
                    const secAnswered = secQs.filter((q) => isAnswered(answers[q.id])).length;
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
                          {secAnswered}/{secQs.length}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-muted">
                {resolvedSections.length > 1 ? "Current section questions" : "Questions"}
              </p>
              <div className="grid max-h-60 grid-cols-6 gap-2 overflow-y-auto p-1">
                {activeSectionQuestions.map((item, i) => {
                  const a = answers[item.id];
                  const done = isAnswered(a);
                  const flagged = Boolean(a?.isFlagged);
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
                        "relative grid aspect-square place-items-center rounded-lg border text-xs font-semibold tabular",
                        done
                          ? "border-primary bg-primary text-primary-foreground"
                          : flagged
                            ? "border-accent bg-accent-tint/70 text-warning"
                            : "border-border bg-surface text-muted",
                      )}
                    >
                      <span>{num}</span>
                      {flagged && (
                        <span
                          className="absolute -right-1 -top-1 size-2.5 rounded-full bg-accent ring-2 ring-surface"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </Dialog>

        {/* Submit Dialog with Review Guardrails */}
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

          {(flaggedCount > 0 || blankCount > 0) && (
            <div className="mt-3 flex flex-wrap gap-2">
              {flaggedCount > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    jumpAcrossSectionsTo((q) => Boolean(answers[q.id]?.isFlagged), "flagged")
                  }
                >
                  <Flag className="size-3.5 text-warning" aria-hidden="true" />
                  Review {flaggedCount} flagged
                </Button>
              )}
              {blankCount > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => jumpAcrossSectionsTo((q) => !isAnswered(answers[q.id]), "blank")}
                >
                  Jump to first blank
                </Button>
              )}
            </div>
          )}

          {resolvedSections.length > 1 && (
            <div className="mt-3 max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-border bg-surface-2/40 p-3 text-xs">
              {resolvedSections.map((sec, i) => {
                const secQs = questionsBySectionId.get(sec.id) ?? [];
                const secAnswered = secQs.filter((q) => isAnswered(answers[q.id])).length;
                const secFlagged = secQs.filter((q) => answers[q.id]?.isFlagged).length;
                const accent = getSectionAccentColor(sec.subjectSlug, i);
                return (
                  <div key={sec.id} className="flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2 font-medium text-foreground">
                      <span
                        className="size-2 shrink-0 rounded-full"
                        style={{ backgroundColor: accent }}
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        {shortSectionTitle(sec, hasMultipleParts)}
                      </span>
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

        {/* Exit / Abandon Dialog with 2-Step Destructive Safeguard */}
        <Dialog
          open={exitModal}
          onClose={() => {
            if (!submitting) {
              setConfirmAbandon(false);
              setExitModal(false);
            }
          }}
          title="Leave exam?"
          description="Your answers are saved automatically. The exam timer keeps running while you're away: if time runs out, the attempt is submitted with your saved answers."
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
            <Button variant="ghost" onClick={() => setExitModal(false)}>
              Stay in exam
            </Button>

            <div className="mt-2 border-t border-border pt-3">
              {confirmAbandon ? (
                <div className="space-y-2 rounded-xl border border-error/30 bg-error-tint/50 p-3">
                  <p className="text-xs font-medium text-error">
                    This permanently discards your active attempt and cannot be undone.
                  </p>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => setConfirmAbandon(false)}
                      disabled={submitting}
                    >
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      className="flex-1 bg-error text-white hover:bg-error/90"
                      onClick={() => void handleAbandon()}
                      disabled={submitting}
                    >
                      {submitting && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
                      Confirm abandon
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full text-error hover:bg-error-tint/60 hover:text-error"
                  onClick={() => setConfirmAbandon(true)}
                  disabled={submitting}
                >
                  Abandon attempt
                </Button>
              )}
            </div>
          </div>
        </Dialog>
      </div>
    </MotionConfig>
  );
}
