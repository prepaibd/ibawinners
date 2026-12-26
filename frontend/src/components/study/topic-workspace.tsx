"use client";

import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  BookOpenCheck,
  Clock,
  FileText,
  FilterX,
  History,
  Layers,
  Loader2,
  Sparkles,
  Target,
  Timer,
} from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { StartAttemptButton } from "@/components/exam/start-attempt-button";
import { BookmarkButton } from "@/components/shared/bookmark-button";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { getQuestionGroups, searchQuestions } from "@/lib/api/questions";
import { getTopicDetail } from "@/lib/api/taxonomy";
import { distributePercentages } from "@/lib/paper-sections";
import { cn } from "@/lib/utils";
import type {
  Difficulty,
  PaginatedResponse,
  Program,
  Question,
  QuestionGroup,
  StartAttemptRequest,
  TopicDetailOut,
} from "@/types/api";
import { subjectMeta } from "./subject";
import { TopicQuestionsList, type TopicExamMeta } from "./topic-questions-list";

export type TopicTabKey = "concepts" | "practice" | "questions";

const PAGE_SIZE = 15;

const TABS: {
  key: TopicTabKey;
  label: string;
  shortLabel: string;
  comingSoon?: boolean;
}[] = [
  { key: "concepts", label: "Concepts", shortLabel: "Concepts", comingSoon: true },
  { key: "practice", label: "Practice", shortLabel: "Practice", comingSoon: true },
  {
    key: "questions",
    label: "Previous Years Questions",
    shortLabel: "Previous Years Questions",
  },
];

const DIFF_META = [
  { key: "easy" as const, label: "Easy", color: "var(--diff-easy)" },
  { key: "medium" as const, label: "Medium", color: "var(--diff-medium)" },
  { key: "hard" as const, label: "Hard", color: "var(--diff-hard)" },
];

function buildStudyUrl(
  topicSlug: string,
  opts: {
    program: Program | "all";
    tab: TopicTabKey;
    subtopicSlug?: string | null;
    fromPaper?: string | null;
  },
): string {
  const params = new URLSearchParams();
  if (opts.program !== "all") params.set("program", opts.program);
  params.set("tab", opts.tab);
  if (opts.subtopicSlug) params.set("subtopic", opts.subtopicSlug);
  if (opts.fromPaper) params.set("from", opts.fromPaper);
  const qs = params.toString();
  return `/study/${topicSlug}${qs ? `?${qs}` : ""}`;
}

export function TopicWorkspace({
  initialTopic,
  initialProgram,
  initialTab,
  initialSubtopicId,
  initialQuestionsPage,
  initialGroups,
  examMetaById,
  subject,
  fromPaper,
  prevTopic,
  nextTopic,
  relatedLabel,
}: {
  initialTopic: TopicDetailOut;
  initialProgram: Program | "all";
  initialTab: TopicTabKey;
  initialSubtopicId: string | null;
  initialQuestionsPage: PaginatedResponse<Question>;
  initialGroups: QuestionGroup[];
  examMetaById: Record<string, TopicExamMeta>;
  subject: { id: string; slug: string; name: string } | null;
  fromPaper: string | null;
  prevTopic: { slug: string; name: string } | null;
  nextTopic: { slug: string; name: string } | null;
  relatedLabel: string;
}) {
  const uid = useId();

  const [topic, setTopic] = useState<TopicDetailOut>(initialTopic);
  const [program, setProgram] = useState<Program | "all">(initialProgram);
  const [activeTab, setActiveTab] = useState<TopicTabKey>(initialTab);
  const [selectedSubtopicId, setSelectedSubtopicId] = useState<string | null>(initialSubtopicId);
  const [selectedDifficulty, setSelectedDifficulty] = useState<Difficulty | null>(null);

  const [questions, setQuestions] = useState<Question[]>(initialQuestionsPage.items);
  const [totalQuestions, setTotalQuestions] = useState<number>(initialQuestionsPage.total);
  const [hasMore, setHasMore] = useState<boolean>(initialQuestionsPage.hasMore);
  const [groupsById, setGroupsById] = useState<Record<string, QuestionGroup>>(() => {
    const map: Record<string, QuestionGroup> = {};
    for (const g of initialGroups) map[g.id] = g;
    return map;
  });

  const [loadingProgram, setLoadingProgram] = useState(false);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [attemptError, setAttemptError] = useState<string | null>(null);

  const reqSeqRef = useRef(0);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tabScrollerRef = useRef<HTMLDivElement | null>(null);
  const [tabOverflow, setTabOverflow] = useState({ moreStart: false, moreEnd: false });

  // Reset local state when navigating to a different topic or server props refresh
  useEffect(() => {
    setTopic(initialTopic);
    setProgram(initialProgram);
    setActiveTab(initialTab);
    setSelectedSubtopicId(initialSubtopicId);
    setSelectedDifficulty(null);
    setQuestions(initialQuestionsPage.items);
    setTotalQuestions(initialQuestionsPage.total);
    setHasMore(initialQuestionsPage.hasMore);
    const map: Record<string, QuestionGroup> = {};
    for (const g of initialGroups) map[g.id] = g;
    setGroupsById(map);
    setAttemptError(null);
  }, [
    initialTopic,
    initialProgram,
    initialTab,
    initialSubtopicId,
    initialQuestionsPage,
    initialGroups,
  ]);

  // Fallback scroll-edge detection for horizontal tablist fade masks
  useEffect(() => {
    const el = tabScrollerRef.current;
    if (!el) return;
    const update = () => {
      const moreStart = el.scrollLeft > 4;
      const moreEnd = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setTabOverflow((prev) =>
        prev.moreStart === moreStart && prev.moreEnd === moreEnd
          ? prev
          : { moreStart, moreEnd },
      );
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      el.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  const subtopicById = useMemo(() => {
    const map: Record<string, TopicDetailOut["subtopics"][number]> = {};
    for (const st of topic.subtopics) map[st.id] = st;
    return map;
  }, [topic.subtopics]);

  const subtopicNameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const st of topic.subtopics) map[st.id] = st.name;
    return map;
  }, [topic.subtopics]);

  const selectedSubtopic = selectedSubtopicId ? subtopicById[selectedSubtopicId] ?? null : null;

  const syncUrl = useCallback(
    (next: { program: Program | "all"; tab: TopicTabKey; subtopicSlug?: string | null }) => {
      if (typeof window === "undefined") return;
      const url = new URL(window.location.href);
      if (next.program === "all") url.searchParams.delete("program");
      else url.searchParams.set("program", next.program);

      url.searchParams.set("tab", next.tab);

      if (next.subtopicSlug) url.searchParams.set("subtopic", next.subtopicSlug);
      else url.searchParams.delete("subtopic");

      window.history.replaceState(null, "", url.pathname + url.search);
    },
    [],
  );

  const hydrateMissingGroups = useCallback(
    async (items: Question[], existing: Record<string, QuestionGroup>) => {
      const missingIds = [...new Set(items.map((q) => q.groupId))].filter((id) => !existing[id]);
      if (missingIds.length === 0) return;
      try {
        const fetched = await getQuestionGroups(missingIds);
        if (fetched.length === 0) return;
        setGroupsById((prev) => {
          const next = { ...prev };
          for (const g of fetched) next[g.id] = g;
          return next;
        });
      } catch {
        /* non-fatal; questions still render their stems */
      }
    },
    [],
  );

  const fetchFilteredQuestions = useCallback(
    async (opts: {
      program: Program | "all";
      subtopicId: string | null;
      difficulty: Difficulty | null;
      offset?: number;
      append?: boolean;
      refreshTopic?: boolean;
    }) => {
      const seq = ++reqSeqRef.current;
      const isAppend = Boolean(opts.append);
      if (opts.refreshTopic) setLoadingProgram(true);
      if (isAppend) setLoadingMore(true);
      else setLoadingQuestions(true);

      const apiProgram = opts.program === "all" ? undefined : opts.program;

      try {
        const [updatedTopic, qPage] = await Promise.all([
          opts.refreshTopic ? getTopicDetail(topic.slug, apiProgram) : Promise.resolve(null),
          topic.studyOnly
            ? Promise.resolve<PaginatedResponse<Question>>({
                items: [],
                total: 0,
                limit: PAGE_SIZE,
                offset: 0,
                hasMore: false,
              })
            : searchQuestions({
                topic: topic.id,
                includeSecondary: false,
                program: apiProgram,
                subtopic: opts.subtopicId ?? undefined,
                difficulty: opts.difficulty ?? undefined,
                limit: PAGE_SIZE,
                offset: opts.offset ?? 0,
              }),
        ]);

        if (seq !== reqSeqRef.current) return;

        if (updatedTopic) setTopic(updatedTopic);
        setQuestions((prev) => (isAppend ? [...prev, ...qPage.items] : qPage.items));
        setTotalQuestions(qPage.total);
        setHasMore(qPage.hasMore);

        await hydrateMissingGroups(qPage.items, groupsById);
      } catch {
        /* keep current view on transient errors */
      } finally {
        if (seq === reqSeqRef.current) {
          setLoadingProgram(false);
          setLoadingQuestions(false);
          setLoadingMore(false);
        }
      }
    },
    [topic.id, topic.slug, topic.studyOnly, groupsById, hydrateMissingGroups],
  );

  const handleProgramChange = (nextProgram: Program | "all") => {
    if (nextProgram === program) return;
    setProgram(nextProgram);
    setAttemptError(null);
    syncUrl({
      program: nextProgram,
      tab: activeTab,
      subtopicSlug: selectedSubtopic?.slug ?? null,
    });
    void fetchFilteredQuestions({
      program: nextProgram,
      subtopicId: selectedSubtopicId,
      difficulty: selectedDifficulty,
      offset: 0,
      append: false,
      refreshTopic: true,
    });
  };

  const handleSubtopicChange = (nextSubtopicId: string | null) => {
    const resolved = nextSubtopicId === selectedSubtopicId ? null : nextSubtopicId;
    setSelectedSubtopicId(resolved);
    const slug = resolved ? subtopicById[resolved]?.slug ?? null : null;
    syncUrl({ program, tab: activeTab, subtopicSlug: slug });
    void fetchFilteredQuestions({
      program,
      subtopicId: resolved,
      difficulty: selectedDifficulty,
      offset: 0,
      append: false,
    });
  };

  const handleDifficultyChange = (nextDiff: Difficulty | null) => {
    const resolved = nextDiff === selectedDifficulty ? null : nextDiff;
    setSelectedDifficulty(resolved);
    void fetchFilteredQuestions({
      program,
      subtopicId: selectedSubtopicId,
      difficulty: resolved,
      offset: 0,
      append: false,
    });
  };

  const clearQuestionFilters = () => {
    setSelectedSubtopicId(null);
    setSelectedDifficulty(null);
    syncUrl({ program, tab: activeTab, subtopicSlug: null });
    void fetchFilteredQuestions({
      program,
      subtopicId: null,
      difficulty: null,
      offset: 0,
      append: false,
    });
  };

  const handleLoadMore = () => {
    if (loadingMore || !hasMore) return;
    void fetchFilteredQuestions({
      program,
      subtopicId: selectedSubtopicId,
      difficulty: selectedDifficulty,
      offset: questions.length,
      append: true,
    });
  };

  const selectTab = (nextKey: TopicTabKey) => {
    setActiveTab(nextKey);
    syncUrl({ program, tab: nextKey, subtopicSlug: selectedSubtopic?.slug ?? null });
    const idx = TABS.findIndex((item) => item.key === nextKey);
    if (idx >= 0) {
      tabRefs.current[idx]?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % TABS.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = TABS.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      const nextKey = TABS[nextIdx].key;
      selectTab(nextKey);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  const easy = topic.difficultyCounts.easy ?? 0;
  const medium = topic.difficultyCounts.medium ?? 0;
  const hard = topic.difficultyCounts.hard ?? 0;
  const diffCounts = [easy, medium, hard];
  const diffTotal = Math.max(easy + medium + hard, 1);
  const diffPcts = distributePercentages(diffCounts);

  const hasSubFilters = Boolean(selectedSubtopicId || selectedDifficulty);
  const programSuffix = program === "all" ? "" : `/${program}`;
  const programQuery = program === "all" ? "" : `?program=${program}`;
  const currentReturnHref = buildStudyUrl(topic.slug, {
    program,
    tab: "questions",
    subtopicSlug: selectedSubtopic?.slug ?? null,
    fromPaper,
  });

  const topicSolveHref = `/solve/topic/${topic.slug}${programSuffix}`;
  const subtopicSolveHref = selectedSubtopic
    ? `/solve/subtopic/${selectedSubtopic.slug}${programSuffix}`
    : null;

  const timedAttemptRequest: StartAttemptRequest =
    program === "all" && !selectedSubtopicId && !selectedDifficulty
      ? { kind: "topic", topic: topic.id, limit: 20, resume: true }
      : {
          kind: "custom",
          filters: {
            program: program === "all" ? undefined : program,
            topic: topic.id,
            subtopic: selectedSubtopicId ?? undefined,
            difficulty: selectedDifficulty ?? undefined,
            includeSecondary: false,
          },
          limit: 20,
          shuffle: false,
          durationSec: Math.min(Math.max(totalQuestions, 1), 20) * 60,
          title: [
            selectedSubtopic ? `${topic.name}: ${selectedSubtopic.name}` : topic.name,
            program === "all" ? null : program.toUpperCase(),
          ]
            .filter(Boolean)
            .join(" · "),
          subtitle: `${program === "all" ? "BBA + MBA" : program.toUpperCase()} Topic Drill`,
        };

  const subjStyle = subject ? subjectMeta(subject.slug) : null;
  const SubjectIcon = subjStyle?.Icon;

  return (
    <div className="space-y-6">
      {/* Chapter Header Card */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {subject && SubjectIcon && subjStyle && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold",
                    subjStyle.tone,
                  )}
                >
                  <SubjectIcon className="size-3.5" aria-hidden="true" />
                  <span>{subject.name}</span>
                </span>
              )}
              <Badge tone={program === "all" ? "neutral" : program === "mba" ? "primary" : "secondary"}>
                {program === "all" ? "BBA + MBA" : `${program.toUpperCase()} only`}
              </Badge>
              {topic.studyOnly && (
                <Badge tone="accent">
                  <Sparkles className="size-3" aria-hidden="true" /> Study only
                </Badge>
              )}
            </div>

            <h1 className="mt-2.5 text-2xl font-bold sm:text-3xl">{topic.name}</h1>

            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted telemetry">
              <span>
                {topic.subtopics.length} {topic.subtopics.length === 1 ? "subtopic" : "subtopics"}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {topic.questionCount.toLocaleString()} previous years{" "}
                {topic.questionCount === 1 ? "question" : "questions"}
              </span>
              {topic.secondaryCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{topic.secondaryCount.toLocaleString()} related</span>
                </>
              )}
              {loadingProgram && (
                <span className="inline-flex items-center gap-1 text-primary">
                  <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                  Updating…
                </span>
              )}
            </p>
          </div>

          {/* Program Filter (All / MBA / BBA) + Bookmark */}
          <div className="flex flex-wrap items-center gap-2 md:shrink-0">
            <div
              role="group"
              aria-label="Filter topic by program"
              className="inline-flex h-10 rounded-xl border border-border bg-surface-2/60 p-1 text-xs font-semibold"
            >
              {(["all", "mba", "bba"] as const).map((p) => {
                const active = program === p;
                return (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={active}
                    disabled={loadingProgram}
                    onClick={() => handleProgramChange(p)}
                    className={cn(
                      "rounded-lg px-3 transition-colors",
                      active
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted hover:text-foreground",
                    )}
                  >
                    {p === "all" ? "All" : p.toUpperCase()}
                  </button>
                );
              })}
            </div>

            <BookmarkButton itemType="topic" itemId={topic.id} />
          </div>
        </div>
      </Card>

      {/* Chapter Tabs: Concepts | Practice | Previous Years Questions */}
      <div>
        <div className="border-b border-border">
          <div
            ref={tabScrollerRef}
            role="tablist"
            aria-label={`${topic.name} chapter sections`}
            data-more-start={tabOverflow.moreStart}
            data-more-end={tabOverflow.moreEnd}
            className="tab-scroll-fade flex snap-x snap-proximity items-stretch overflow-x-auto"
          >
            {TABS.map((tab, idx) => {
              const selected = activeTab === tab.key;
              const TabIcon =
                tab.key === "concepts"
                  ? BookOpen
                  : tab.key === "practice"
                    ? Target
                    : History;

              return (
                <button
                  key={tab.key}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  id={`${uid}-tab-${tab.key}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => selectTab(tab.key)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={cn(
                    "relative flex shrink-0 snap-start items-center gap-2 px-4 py-3 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    selected ? "text-primary" : "text-muted hover:text-foreground",
                  )}
                >
                  <TabIcon className="size-4 shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>

                  {tab.comingSoon ? (
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
                        selected
                          ? "bg-primary-tint text-primary"
                          : "bg-surface-2 text-muted",
                      )}
                    >
                      Soon
                    </span>
                  ) : (
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-semibold telemetry",
                        selected
                          ? "bg-primary-tint text-primary"
                          : "bg-surface-2 text-muted",
                      )}
                    >
                      {topic.studyOnly ? "—" : topic.questionCount.toLocaleString()}
                    </span>
                  )}

                  {/* Non-color active indicator (border, preserved in forced-colors mode) */}
                  {selected && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 border-b-[3px] border-primary"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Tab Panel 1: Concepts (Coming Soon) */}
        <div
          role="tabpanel"
          aria-labelledby={`${uid}-tab-concepts`}
          hidden={activeTab !== "concepts"}
          tabIndex={
            activeTab === "concepts" && (topic.studyOnly || topic.questionCount === 0)
              ? 0
              : undefined
          }
        >
          <div className="pt-6">
            <Card className="p-6 sm:p-8">
              <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-start">
                <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary-tint text-primary">
                  <BookOpen className="size-6" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="accent">
                      <Clock className="size-3" aria-hidden="true" />
                      Coming soon
                    </Badge>
                    <span className="text-xs font-medium text-muted">Chapter concepts</span>
                  </div>

                  <div>
                    <h2 className="text-xl font-bold">
                      Concepts for {topic.name} are on the way
                    </h2>
                    <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
                      We are preparing structured concept notes, key formulas and rules, English &amp;
                      বাংলা math/exam terminology, worked shortcuts, and common IBA traps for this
                      chapter.
                    </p>
                  </div>

                  {topic.subtopics.length > 0 && (
                    <div className="pt-2">
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                        Subtopics planned in this chapter ({topic.subtopics.length})
                      </p>
                      <ul className="mt-2.5 flex flex-wrap gap-2">
                        {topic.subtopics.map((st) => (
                          <li
                            key={st.id}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-2/50 px-3 py-1.5 text-xs font-medium text-foreground"
                          >
                            <span>{st.name}</span>
                            {!topic.studyOnly && (
                              <span className="text-[11px] text-muted telemetry">
                                ({st.questionCount})
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {!topic.studyOnly && topic.questionCount > 0 && (
                    <div className="pt-3">
                      <Button onClick={() => selectTab("questions")}>
                        <History className="size-4" aria-hidden="true" />
                        Browse {topic.questionCount.toLocaleString()} Previous Years Questions
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            </Card>
          </div>
        </div>

        {/* Tab Panel 2: Practice (Coming Soon) */}
        <div
          role="tabpanel"
          aria-labelledby={`${uid}-tab-practice`}
          hidden={activeTab !== "practice"}
          tabIndex={
            activeTab === "practice" && (topic.studyOnly || topic.questionCount === 0)
              ? 0
              : undefined
          }
        >
          <div className="pt-6">
            <Card className="p-6 sm:p-8">
              <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-start">
                <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-secondary-tint text-secondary">
                  <Target className="size-6" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="accent">
                      <Clock className="size-3" aria-hidden="true" />
                      Coming soon
                    </Badge>
                    <span className="text-xs font-medium text-muted">Guided topic practice</span>
                  </div>

                  <div>
                    <h2 className="text-xl font-bold">
                      Guided Practice for {topic.name} is coming soon
                    </h2>
                    <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted">
                      Concept-by-concept drills, progressive difficulty ladders, pattern recognition
                      exercises, and smart mistake-tagged hints are being built for this chapter.
                    </p>
                  </div>

                  <ul className="grid gap-2.5 pt-2 sm:grid-cols-3">
                    {[
                      {
                        title: "Concept drills",
                        desc: "Targeted practice sets aligned to each atomic skill.",
                      },
                      {
                        title: "Pattern cues",
                        desc: "Spot recurring IBA question shapes in seconds.",
                      },
                      {
                        title: "Smart review",
                        desc: "Track speed, accuracy, and mistake types per subtopic.",
                      },
                    ].map((item) => (
                      <li
                        key={item.title}
                        className="rounded-xl border border-border bg-surface-2/40 p-3.5"
                      >
                        <p className="text-xs font-bold text-foreground">{item.title}</p>
                        <p className="mt-1 text-xs leading-relaxed text-muted">{item.desc}</p>
                      </li>
                    ))}
                  </ul>

                  {!topic.studyOnly && topic.questionCount > 0 && (
                    <div className="pt-3">
                      <Button onClick={() => selectTab("questions")}>
                        <History className="size-4" aria-hidden="true" />
                        Practise Previous Years Questions ({topic.questionCount.toLocaleString()})
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            </Card>
          </div>
        </div>

        {/* Tab Panel 3: Previous Years Questions */}
        <div
          role="tabpanel"
          aria-labelledby={`${uid}-tab-questions`}
          hidden={activeTab !== "questions"}
          tabIndex={
            activeTab === "questions" &&
            !topic.studyOnly &&
            topic.questionCount === 0 &&
            program === "all"
              ? 0
              : undefined
          }
        >
          <div className="space-y-5 pt-6">
            {topic.studyOnly ? (
              <Card className="border-dashed p-6 sm:p-8 text-center">
                <FileText className="mx-auto size-8 text-muted" aria-hidden="true" />
                <h2 className="mt-3 text-base font-bold">Study-only chapter</h2>
                <p className="mx-auto mt-1 max-w-md text-sm text-muted">
                  This foundational chapter is dedicated to study frameworks and exam craft rather
                  than tagged past exam questions.
                </p>
                <div className="mt-4">
                  <Button variant="outline" size="sm" onClick={() => selectTab("concepts")}>
                    View Concepts status
                  </Button>
                </div>
              </Card>
            ) : topic.questionCount === 0 ? (
              <Card className="border-dashed p-6 sm:p-8 text-center">
                <History className="mx-auto size-8 text-muted" aria-hidden="true" />
                <h2 className="mt-3 text-base font-bold">
                  No {program === "all" ? "" : `${program.toUpperCase()} `}previous years questions
                  for {topic.name}
                </h2>
                <p className="mx-auto mt-1 max-w-md text-sm text-muted">
                  {program !== "all"
                    ? `No tagged past ${program.toUpperCase()} admission questions were found for this topic. Try viewing all programs or switching tracks.`
                    : "There are no published past questions tagged to this topic yet."}
                </p>
                {program !== "all" && (
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    <Button size="sm" onClick={() => handleProgramChange("all")}>
                      Show All (BBA + MBA)
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleProgramChange(program === "mba" ? "bba" : "mba")}
                    >
                      Switch to {program === "mba" ? "BBA" : "MBA"}
                    </Button>
                  </div>
                )}
              </Card>
            ) : (
              <>
                {/* Solve & Timed Drill Action Strip + Difficulty Breakdown */}
                <Card className="p-4 sm:p-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="min-w-0">
                      <p className="text-xs font-bold uppercase tracking-wide text-primary">
                        {program === "all"
                          ? "All Past Papers (BBA + MBA)"
                          : `${program.toUpperCase()} Past Papers`}
                      </p>
                      <h2 className="mt-0.5 text-lg font-bold">
                        {topic.questionCount.toLocaleString()} Previous Years{" "}
                        {topic.questionCount === 1 ? "Question" : "Questions"}
                      </h2>
                      <p className="mt-0.5 text-xs text-muted">
                        Ordered newest sitting first. Solve interactively with instant checking,
                        English &amp; বাংলা solutions, and AI help.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={subtopicSolveHref ?? topicSolveHref}
                        className={buttonVariants({ variant: "primary", size: "sm" })}
                      >
                        <BookOpenCheck className="size-4" aria-hidden="true" />
                        {selectedSubtopic
                          ? `Solve ${selectedSubtopic.name}`
                          : program === "all"
                            ? "Solve all questions"
                            : `Solve ${program.toUpperCase()} questions`}
                      </Link>
                      <StartAttemptButton
                        variant="outline"
                        size="sm"
                        disabled={totalQuestions === 0}
                        onError={setAttemptError}
                        request={timedAttemptRequest}
                      >
                        <Timer className="size-4" aria-hidden="true" />
                        Timed drill
                      </StartAttemptButton>
                    </div>
                  </div>

                  {attemptError && (
                    <p role="alert" className="mt-3 text-xs font-medium text-error">
                      {attemptError}
                    </p>
                  )}

                  {/* Interactive Difficulty Distribution Bar */}
                  <div className="mt-4 border-t border-border/70 pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div
                        role="group"
                        aria-label="Filter questions by difficulty"
                        className="flex flex-wrap items-center gap-1.5"
                      >
                        <button
                          type="button"
                          aria-pressed={selectedDifficulty === null}
                          onClick={() => handleDifficultyChange(null)}
                          className={cn(
                            "rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors",
                            selectedDifficulty === null
                              ? "border-primary bg-primary-tint text-primary"
                              : "border-border bg-surface text-muted hover:text-foreground",
                          )}
                        >
                          All ({topic.questionCount})
                        </button>
                        {DIFF_META.map((d, i) => {
                          const count = diffCounts[i];
                          const active = selectedDifficulty === d.key;
                          return (
                            <button
                              key={d.key}
                              type="button"
                              aria-pressed={active}
                              disabled={count === 0}
                              onClick={() => handleDifficultyChange(d.key)}
                              className={cn(
                                "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-40",
                                active
                                  ? "border-primary bg-primary-tint text-primary"
                                  : "border-border bg-surface text-muted hover:text-foreground",
                              )}
                            >
                              <span
                                className="size-2 rounded-full"
                                style={{ backgroundColor: d.color }}
                                aria-hidden="true"
                              />
                              <span>{d.label}</span>
                              <span className="telemetry">
                                {count} ({diffPcts[i]}%)
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div
                      aria-label={`Difficulty distribution: ${easy} easy, ${medium} medium, ${hard} hard`}
                      className="mt-2.5 flex h-2 overflow-hidden rounded-full bg-surface-2"
                    >
                      {easy > 0 && (
                        <div
                          style={{
                            width: `${(easy / diffTotal) * 100}%`,
                            backgroundColor: "var(--diff-easy)",
                          }}
                        />
                      )}
                      {medium > 0 && (
                        <div
                          style={{
                            width: `${(medium / diffTotal) * 100}%`,
                            backgroundColor: "var(--diff-medium)",
                          }}
                        />
                      )}
                      {hard > 0 && (
                        <div
                          style={{
                            width: `${(hard / diffTotal) * 100}%`,
                            backgroundColor: "var(--diff-hard)",
                          }}
                        />
                      )}
                    </div>
                  </div>
                </Card>

                {/* Subtopics Filter Strip */}
                {topic.subtopics.length > 0 && (
                  <section aria-labelledby={`${uid}-subtopics-h`} className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3
                        id={`${uid}-subtopics-h`}
                        className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted"
                      >
                        <Layers className="size-3.5" aria-hidden="true" />
                        <span>Filter by subtopic</span>
                      </h3>
                      {selectedSubtopic && subtopicSolveHref && (
                        <Link
                          href={subtopicSolveHref}
                          className="text-xs font-semibold text-primary hover:underline"
                        >
                          Open {selectedSubtopic.name} in Solve Mode →
                        </Link>
                      )}
                    </div>

                    <div
                      role="group"
                      aria-label="Filter questions by subtopic"
                      className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible"
                    >
                      <button
                        type="button"
                        aria-pressed={selectedSubtopicId === null}
                        onClick={() => handleSubtopicChange(null)}
                        className={cn(
                          "h-8 shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors",
                          selectedSubtopicId === null
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-surface text-foreground hover:bg-surface-2",
                        )}
                      >
                        All subtopics{" "}
                        <span className="telemetry opacity-80">({topic.questionCount})</span>
                      </button>

                      {topic.subtopics.map((st) => {
                        const active = selectedSubtopicId === st.id;
                        return (
                          <button
                            key={st.id}
                            type="button"
                            aria-pressed={active}
                            disabled={st.questionCount === 0 && !active}
                            onClick={() => handleSubtopicChange(st.id)}
                            className={cn(
                              "h-8 shrink-0 rounded-full border px-3 text-xs font-semibold transition-colors disabled:opacity-45",
                              active
                                ? "border-primary bg-primary text-primary-foreground"
                                : "border-border bg-surface text-foreground hover:bg-surface-2",
                            )}
                          >
                            <span>{st.name}</span>{" "}
                            <span className="telemetry opacity-80">({st.questionCount})</span>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Active Filter Status Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                  <p aria-live="polite" className="telemetry">
                    {loadingQuestions ? (
                      <span className="inline-flex items-center gap-1.5 text-primary">
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                        Loading questions…
                      </span>
                    ) : (
                      <>
                        {totalQuestions.toLocaleString()} matching{" "}
                        {totalQuestions === 1 ? "question" : "questions"}
                        {selectedSubtopic ? ` in ${selectedSubtopic.name}` : ""}
                        {selectedDifficulty ? ` · ${selectedDifficulty}` : ""}
                      </>
                    )}
                  </p>

                  {hasSubFilters && (
                    <button
                      type="button"
                      onClick={clearQuestionFilters}
                      className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                    >
                      <FilterX className="size-3.5" aria-hidden="true" />
                      Clear filters
                    </button>
                  )}
                </div>

                {/* Linked Previous Years Questions List */}
                {questions.length === 0 && !loadingQuestions ? (
                  <Card className="border-dashed p-6 text-center">
                    <p className="text-sm font-semibold">
                      No questions match the current filter.
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      Try clearing the subtopic or difficulty filter, or switch between All, MBA, and
                      BBA.
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      {hasSubFilters && (
                        <Button variant="outline" size="sm" onClick={clearQuestionFilters}>
                          Clear filters
                        </Button>
                      )}
                      {program !== "all" && (
                        <Button size="sm" onClick={() => handleProgramChange("all")}>
                          Show All programs
                        </Button>
                      )}
                    </div>
                  </Card>
                ) : (
                  <TopicQuestionsList
                    questions={questions}
                    total={totalQuestions}
                    hasMore={hasMore}
                    loading={loadingQuestions}
                    loadingMore={loadingMore}
                    onLoadMore={handleLoadMore}
                    examMetaById={examMetaById}
                    groupsById={groupsById}
                    subtopicNameById={subtopicNameById}
                    activeSubtopicId={selectedSubtopicId}
                    onSelectSubtopic={(id) => handleSubtopicChange(id)}
                    returnHref={currentReturnHref}
                  />
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Prev / Next Chapter Navigation (preserves active MBA/BBA program filter) */}
      {(prevTopic || nextTopic) && (
        <nav
          aria-label={relatedLabel}
          className="grid gap-3 border-t border-border pt-5 sm:grid-cols-2"
        >
          <div>
            {prevTopic ? (
              <Link
                href={`/study/${prevTopic.slug}${programQuery}`}
                className="group flex items-center gap-2.5 rounded-xl border border-border bg-surface px-4 py-3 text-left transition-colors hover:border-primary/40 hover:bg-surface-2/40"
              >
                <ArrowLeft
                  className="size-4 shrink-0 text-muted transition-transform group-hover:-translate-x-0.5 group-hover:text-primary"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-muted">Previous chapter</p>
                  <p className="truncate text-sm font-semibold text-foreground group-hover:text-primary">
                    {prevTopic.name}
                  </p>
                </div>
              </Link>
            ) : (
              <span />
            )}
          </div>

          <div>
            {nextTopic ? (
              <Link
                href={`/study/${nextTopic.slug}${programQuery}`}
                className="group flex items-center justify-end gap-2.5 rounded-xl border border-border bg-surface px-4 py-3 text-right transition-colors hover:border-primary/40 hover:bg-surface-2/40"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-muted">Next chapter</p>
                  <p className="truncate text-sm font-semibold text-foreground group-hover:text-primary">
                    {nextTopic.name}
                  </p>
                </div>
                <ArrowRight
                  className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                  aria-hidden="true"
                />
              </Link>
            ) : (
              <span />
            )}
          </div>
        </nav>
      )}
    </div>
  );
}
