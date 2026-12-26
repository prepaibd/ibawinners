"use client";
import {
  ArrowUpRight,
  BarChart2,
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Layers,
  LayoutGrid,
} from "lucide-react";
import {
  AnimatePresence,
  animate,
  motion,
  MotionConfig,
  useInView,
  useReducedMotion,
} from "motion/react";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Link, useRouter } from "@/i18n/navigation";
import { RichMathText } from "@/components/shared/rich-math-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useEntitlements } from "@/lib/entitlements";
import {
  distributePercentages,
  formatPartHeading,
  fullSectionTitle,
  groupSectionsByPart,
  romanPart,
  shortSectionTitle,
} from "@/lib/paper-sections";
import { cn } from "@/lib/utils";
import type { AccessTier, Program, SectionDetail } from "@/types/api";

export interface SubtopicStat {
  id: string;
  slug: string;
  name: string;
  count: number;
}

export interface TopicStat {
  id: string;
  slug: string;
  name: string;
  count: number;
  sharePct: number;
  difficulties: { easy: number; medium: number; hard: number };
  subtopics: SubtopicStat[];
}

export interface QuestionTypeStat {
  type: string;
  label: string;
  count: number;
}

export interface SectionAnalyticsItem {
  section: SectionDetail;
  subjectName: string;
  questionCount: number;
  paperSharePct: number;
  difficulties: { easy: number; medium: number; hard: number };
  questionTypes: QuestionTypeStat[];
  topics: TopicStat[];
  subtopicCount: number;
}

export interface PaperAnalyticsSummary {
  totalQuestions: number;
  totalTopics: number;
  totalSubtopics: number;
  difficulties: { easy: number; medium: number; hard: number };
}

interface SubjectColorTheme {
  cssVar: string;
  dotStyle: React.CSSProperties;
  softBgStyle: React.CSSProperties;
}

function getSubjectColor(subjectSlug: string, fallbackIndex: number): SubjectColorTheme {
  const palette: Record<string, string> = {
    language: "var(--chart-lang)",
    mathematics: "var(--chart-math)",
    analytical: "var(--chart-analytical)",
    writing: "var(--chart-writing)",
  };
  const extras = [
    "var(--chart-lang)",
    "var(--chart-math)",
    "var(--chart-analytical)",
    "var(--chart-writing)",
    "var(--chart-extra-1)",
    "var(--chart-extra-2)",
  ];
  const cssVar = palette[subjectSlug] ?? extras[fallbackIndex % extras.length];
  return {
    cssVar,
    dotStyle: { backgroundColor: cssVar },
    softBgStyle: {
      backgroundColor: `color-mix(in srgb, ${cssVar} 12%, transparent)`,
      color: cssVar,
    },
  };
}

const DIFF_META = [
  { key: "easy" as const, label: "Easy", color: "var(--diff-easy)", tint: "var(--diff-easy-tint)" },
  {
    key: "medium" as const,
    label: "Medium",
    color: "var(--diff-medium)",
    tint: "var(--diff-medium-tint)",
  },
  { key: "hard" as const, label: "Hard", color: "var(--diff-hard)", tint: "var(--diff-hard-tint)" },
];

const SINGLE_TOPIC_COLLAPSE_LIMIT = 12;

function AnimatedNumber({
  value,
  active,
  suffix = "",
}: {
  value: number;
  active: boolean;
  suffix?: string;
}) {
  const reduced = useReducedMotion();
  const [display, setDisplay] = useState(value);
  const hasAnimated = useRef(false);

  useEffect(() => {
    if (reduced || !active || hasAnimated.current) {
      setDisplay(value);
      return;
    }
    hasAnimated.current = true;
    const startVal = value > 4 ? Math.max(1, Math.round(value * 0.4)) : 0;
    const controls = animate(startVal, value, {
      duration: 0.45,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => setDisplay(Math.round(latest)),
    });
    return () => controls.stop();
  }, [value, active, reduced]);

  return (
    <span className="tabular">
      {display}
      {suffix}
    </span>
  );
}

function difficultyInsight(
  diffs: { easy: number; medium: number; hard: number },
  pcts: number[],
): string {
  const total = diffs.easy + diffs.medium + diffs.hard;
  if (total === 0) return "No difficulty data recorded yet.";
  const [easyPct, medPct, hardPct] = pcts;
  if (hardPct >= 40) return `Challenging paper — ${hardPct}% Hard questions.`;
  if (easyPct >= 50) return `Approachable paper — ${easyPct}% Easy questions.`;
  if (easyPct + medPct >= 80) {
    return `Balanced profile — ${easyPct + medPct}% Easy & Medium, ${hardPct}% Hard.`;
  }
  return `${easyPct}% Easy, ${medPct}% Medium, and ${hardPct}% Hard across the paper.`;
}

function SectionDifficultyStrip({
  difficulties,
}: {
  difficulties: { easy: number; medium: number; hard: number };
}) {
  const counts = [difficulties.easy, difficulties.medium, difficulties.hard];
  const total = counts.reduce((a, b) => a + b, 0);
  const pcts = distributePercentages(counts);

  return (
    <div className="space-y-2.5">
      <div
        className="flex h-2.5 w-full gap-1 overflow-hidden rounded-full bg-surface p-0.5 ring-1 ring-border/70"
        role="img"
        aria-label={`Section difficulty: ${difficulties.easy} easy (${pcts[0]}%), ${difficulties.medium} medium (${pcts[1]}%), ${difficulties.hard} hard (${pcts[2]}%)`}
      >
        {DIFF_META.map((d, i) => {
          const count = counts[i];
          if (count <= 0) return null;
          return (
            <motion.div
              key={d.key}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.4, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] }}
              style={{
                width: `${(count / Math.max(total, 1)) * 100}%`,
                backgroundColor: d.color,
                transformOrigin: "left",
              }}
              className="h-full rounded-full"
            />
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        {DIFF_META.map((d, i) => (
          <span
            key={d.key}
            className="inline-flex items-center gap-1.5 rounded-full bg-surface px-2.5 py-0.5 text-muted ring-1 ring-border/70"
          >
            <span
              className="size-2 rounded-full"
              style={{ backgroundColor: d.color }}
              aria-hidden="true"
            />
            <span>{d.label}</span>
            <strong className="font-semibold text-foreground tabular">{counts[i]}</strong>
            <span className="text-[11px] tabular opacity-80">({pcts[i]}%)</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function TopicDifficultyPips({
  difficulties,
  total,
}: {
  difficulties: { easy: number; medium: number; hard: number };
  total: number;
}) {
  const pips: { key: string; label: string; color: string }[] = [];
  for (let i = 0; i < difficulties.easy; i++) {
    pips.push({ key: `e-${i}`, label: "Easy", color: "var(--diff-easy)" });
  }
  for (let i = 0; i < difficulties.medium; i++) {
    pips.push({ key: `m-${i}`, label: "Medium", color: "var(--diff-medium)" });
  }
  for (let i = 0; i < difficulties.hard; i++) {
    pips.push({ key: `h-${i}`, label: "Hard", color: "var(--diff-hard)" });
  }

  const summaryParts = [
    difficulties.easy > 0 ? `${difficulties.easy} Easy` : null,
    difficulties.medium > 0 ? `${difficulties.medium} Med` : null,
    difficulties.hard > 0 ? `${difficulties.hard} Hard` : null,
  ].filter(Boolean);

  if (total <= 12 && pips.length > 0) {
    return (
      <div
        className="flex flex-wrap items-center gap-2"
        title={summaryParts.join(" · ")}
        aria-label={`Difficulty breakdown: ${summaryParts.join(", ")}`}
      >
        <div className="flex items-center gap-1">
          {pips.map((pip) => (
            <span
              key={pip.key}
              className="h-2.5 w-3.5 rounded-full"
              style={{ backgroundColor: pip.color }}
              aria-hidden="true"
            />
          ))}
        </div>
        <span className="text-[11px] font-medium text-muted tabular">
          {summaryParts.join(" · ")}
        </span>
      </div>
    );
  }

  // Fallback for very large topics (>12 questions): honest stacked difficulty micro-bar
  const safeTotal = Math.max(total, 1);
  return (
    <div className="flex items-center gap-2.5" title={summaryParts.join(" · ")}>
      <div className="flex h-2 w-28 gap-0.5 overflow-hidden rounded-full bg-surface-2">
        {difficulties.easy > 0 && (
          <div
            style={{
              width: `${(difficulties.easy / safeTotal) * 100}%`,
              backgroundColor: "var(--diff-easy)",
            }}
            className="h-full rounded-full"
          />
        )}
        {difficulties.medium > 0 && (
          <div
            style={{
              width: `${(difficulties.medium / safeTotal) * 100}%`,
              backgroundColor: "var(--diff-medium)",
            }}
            className="h-full rounded-full"
          />
        )}
        {difficulties.hard > 0 && (
          <div
            style={{
              width: `${(difficulties.hard / safeTotal) * 100}%`,
              backgroundColor: "var(--diff-hard)",
            }}
            className="h-full rounded-full"
          />
        )}
      </div>
      <span className="text-[11px] font-medium text-muted tabular">{summaryParts.join(" · ")}</span>
    </div>
  );
}

function dominantDifficultyColor(d: { easy: number; medium: number; hard: number }): {
  color: string;
  label: string;
} {
  if (d.hard > 0 && d.hard >= d.medium && d.hard >= d.easy) {
    return { color: "var(--diff-hard)", label: "Hard" };
  }
  if (d.medium > 0 && d.medium >= d.easy) {
    return { color: "var(--diff-medium)", label: "Medium" };
  }
  return { color: "var(--diff-easy)", label: "Easy" };
}

interface CustomTooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
  payload?: Record<string, unknown>;
}

function ChartTooltipCard({
  active,
  payload,
  label,
  mode,
  locked = false,
}: {
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
  label?: string;
  mode: "donut" | "difficulty" | "topic";
  locked?: boolean;
}) {
  if (!active || !payload || payload.length === 0) return null;

  if (mode === "donut") {
    const item = payload[0];
    const data = item.payload as {
      name: string;
      count: number;
      pct: number;
      topicsCount: number;
      color: string;
    };
    return (
      <div className="rounded-xl border border-border bg-surface px-3 py-2 text-xs shadow-lg">
        <div className="flex items-center gap-2 font-semibold text-foreground">
          <span
            className="size-2.5 rounded-full"
            style={{ backgroundColor: data.color }}
            aria-hidden="true"
          />
          <span>{data.name}</span>
        </div>
        <p className="mt-1 text-muted tabular">
          <strong className="text-foreground">{data.count} Qs</strong> ({data.pct}% of paper) ·{" "}
          {data.topicsCount} {data.topicsCount === 1 ? "topic" : "topics"}
        </p>
        <p className="mt-0.5 text-[11px] text-primary">Click slice to inspect</p>
      </div>
    );
  }

  if (mode === "difficulty") {
    const item = payload[0];
    const data = item.payload as { label: string; count: number; pct: number; color: string };
    return (
      <div className="rounded-xl border border-border bg-surface px-3 py-2 text-xs shadow-lg">
        <div className="flex items-center gap-2 font-semibold text-foreground">
          <span
            className="size-2.5 rounded-full"
            style={{ backgroundColor: data.color }}
            aria-hidden="true"
          />
          <span>{data.label} difficulty</span>
        </div>
        <p className="mt-1 text-muted tabular">
          <strong className="text-foreground">{data.count} questions</strong> ({data.pct}% of paper)
        </p>
      </div>
    );
  }

  const firstPayload = payload[0]?.payload as {
    fullName?: string;
    count?: number;
    sharePct?: number;
    easy?: number;
    medium?: number;
    hard?: number;
  };
  return (
    <div className="max-w-[260px] rounded-xl border border-border bg-surface px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold text-foreground">{firstPayload?.fullName ?? label}</p>
      <p className="mt-1 text-muted tabular">
        <strong className="text-foreground">
          {firstPayload?.count} {firstPayload?.count === 1 ? "question" : "questions"}
        </strong>{" "}
        ({firstPayload?.sharePct}% of section)
      </p>
      <div className="mt-1.5 flex flex-wrap gap-2 text-[11px] tabular">
        {(firstPayload?.easy ?? 0) > 0 && (
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full" style={{ backgroundColor: "var(--diff-easy)" }} />
            {firstPayload?.easy} Easy
          </span>
        )}
        {(firstPayload?.medium ?? 0) > 0 && (
          <span className="inline-flex items-center gap-1">
            <span
              className="size-2 rounded-full"
              style={{ backgroundColor: "var(--diff-medium)" }}
            />
            {firstPayload?.medium} Med
          </span>
        )}
        {(firstPayload?.hard ?? 0) > 0 && (
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full" style={{ backgroundColor: "var(--diff-hard)" }} />
            {firstPayload?.hard} Hard
          </span>
        )}
      </div>
      <p className="mt-1 text-[11px] text-primary">
        {locked ? "Premium paper · click to see plans" : "Click bar to practise"}
      </p>
    </div>
  );
}

export function PaperSectionAnalytics({
  examSlug,
  program,
  access,
  sections,
  summary,
}: {
  /** Topic/subtopic links practise this paper's questions only, so counts match. */
  examSlug: string;
  /** Study links show this program's numbers and lead back to the paper. */
  program: Program;
  access: AccessTier;
  sections: SectionAnalyticsItem[];
  summary: PaperAnalyticsSummary;
}) {
  const router = useRouter();
  const ent = useEntitlements();
  const locked = ent.hydrated && !ent.canTakeTest(access);
  const [activeIdx, setActiveIdx] = useState(0);
  const [hoveredSectionIdx, setHoveredSectionIdx] = useState<number | null>(null);
  const [topicView, setTopicView] = useState<"cards" | "chart">("chart");
  const [expandedSingles, setExpandedSingles] = useState<Record<string, boolean>>({});
  const [mounted, setMounted] = useState(false);

  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tabScrollerRef = useRef<HTMLDivElement | null>(null);
  const overviewRef = useRef<HTMLDivElement | null>(null);
  const overviewInView = useInView(overviewRef, { once: true, amount: 0.05 });

  const [tabOverflow, setTabOverflow] = useState({ moreStart: false, moreEnd: false });

  useEffect(() => {
    setMounted(true);
  }, []);

  // Fallback scroll-edge detection for browsers without scroll-driven animations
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
  }, [sections.length]);

  const sectionDetails = useMemo(() => sections.map((s) => s.section), [sections]);
  const partGroups = useMemo(() => groupSectionsByPart(sectionDetails), [sectionDetails]);
  const hasMultipleParts = partGroups.length > 1;

  // Exact 100%-summing percentages via largest-remainder distribution
  const sectionSharePcts = useMemo(
    () => distributePercentages(sections.map((s) => s.questionCount)),
    [sections],
  );
  const overallDiffCounts = useMemo(
    () => [summary.difficulties.easy, summary.difficulties.medium, summary.difficulties.hard],
    [summary.difficulties],
  );
  const overallDiffPcts = useMemo(
    () => distributePercentages(overallDiffCounts),
    [overallDiffCounts],
  );

  if (sections.length === 0) return null;

  const safeIdx = Math.min(activeIdx, sections.length - 1);
  const active = sections[safeIdx];
  const activeSec = active.section;
  const activeTheme = getSubjectColor(activeSec.subjectSlug, safeIdx);
  const activeSharePct = sectionSharePcts[safeIdx] ?? active.paperSharePct;

  const activePartGroup = partGroups.find((g) => g.partNo === activeSec.partNo);
  const activePartEyebrow =
    !activeSec.label?.trim() && activeSec.partLabel?.trim()
      ? `Part ${romanPart(activeSec.partNo)}`
      : activePartGroup?.partHeading ??
        formatPartHeading(activeSec.partNo, activeSec.partLabel);

  const activeTopicSharePcts = distributePercentages(active.topics.map((t) => t.count));
  const topicsWithExactPct = active.topics.map((t, i) => ({
    ...t,
    exactSharePct: activeTopicSharePcts[i] ?? t.sharePct,
  }));

  const activeFormatPcts = distributePercentages(active.questionTypes.map((qt) => qt.count));

  // Separate high-weight topics from long-tail 1-Q topics on dense sections (like Math)
  const singleTopics = topicsWithExactPct.filter((t) => t.count === 1);
  const multiTopics = topicsWithExactPct.filter((t) => t.count > 1);
  const useGroupedTail = topicsWithExactPct.length > 6 && singleTopics.length >= 3 && multiTopics.length > 0;
  const primaryCards = useGroupedTail ? multiTopics : topicsWithExactPct;
  const tailSingles = useGroupedTail ? singleTopics : [];
  const singlesExpanded = Boolean(expandedSingles[activeSec.id]);
  const visibleSingles = singlesExpanded
    ? tailSingles
    : tailSingles.slice(0, SINGLE_TOPIC_COLLAPSE_LIMIT);

  const donutData = sections.map((item, idx) => {
    const theme = getSubjectColor(item.section.subjectSlug, idx);
    return {
      idx,
      id: item.section.id,
      name: shortSectionTitle(item.section, hasMultipleParts),
      fullName: fullSectionTitle(item.section, hasMultipleParts),
      count: item.questionCount,
      pct: sectionSharePcts[idx] ?? item.paperSharePct,
      topicsCount: item.topics.length,
      color: theme.cssVar,
    };
  });

  const difficultyBarData = DIFF_META.map((d, i) => ({
    key: d.key,
    label: d.label,
    count: overallDiffCounts[i],
    pct: overallDiffPcts[i],
    color: d.color,
    tint: d.tint,
  }));

  const topicChartData = topicsWithExactPct.map((t) => ({
    slug: t.slug,
    name: t.name.length > 33 ? `${t.name.slice(0, 31)}…` : t.name,
    fullName: t.name,
    count: t.count,
    sharePct: t.exactSharePct,
    easy: t.difficulties.easy,
    medium: t.difficulties.medium,
    hard: t.difficulties.hard,
  }));

  const highlightedDonut = hoveredSectionIdx !== null ? donutData[hoveredSectionIdx] : null;

  const selectTab = (nextIdx: number) => {
    const bounded = Math.max(0, Math.min(nextIdx, sections.length - 1));
    setActiveIdx(bounded);
    tabRefs.current[bounded]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % sections.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + sections.length) % sections.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = sections.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      selectTab(nextIdx);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <section aria-labelledby="analytics-h" className="space-y-4">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-wrap items-end justify-between gap-2"
        >
          <div>
            <h2 id="analytics-h" className="flex items-center gap-2 text-xl font-bold">
              <BarChart3 className="size-5 text-primary" aria-hidden="true" />
              Paper breakdown &amp; topic analytics
            </h2>
            <p className="mt-0.5 text-sm text-muted">
              Section weightage, difficulty profile, and interactive topic map across this paper.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <Badge tone="neutral" className="tabular">
              <Layers className="size-3" aria-hidden="true" />
              {summary.totalTopics} topics · {summary.totalSubtopics} subtopics
            </Badge>
          </div>
        </motion.div>

        {/* Paper-wide Multi-Chart Overview Strip */}
        <div ref={overviewRef} className="grid gap-4 lg:grid-cols-12">
          {/* Chart 1: Interactive Recharts Donut Chart — Section Weightage */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-7"
          >
            <Card className="flex h-full flex-col justify-between p-5">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wide text-muted">
                  Section weightage
                </p>
                <span className="text-xs text-muted tabular">
                  {sections.length} sections · click to inspect
                </span>
              </div>

              <div className="mt-4 flex flex-col items-center gap-5 sm:flex-row sm:items-center">
                {/* Fixed-size Donut wrapper avoids ResponsiveContainer SSR/resize jitter */}
                <div className="relative grid h-[176px] w-[176px] shrink-0 place-items-center">
                  {mounted ? (
                    <PieChart width={176} height={176}>
                      <Pie
                        data={donutData}
                        dataKey="count"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={54}
                        outerRadius={80}
                        paddingAngle={3}
                        cornerRadius={6}
                        stroke="none"
                        isAnimationActive={overviewInView}
                        animationDuration={650}
                        animationEasing="ease-out"
                        onClick={(_, index) => selectTab(index)}
                        onMouseEnter={(_, index) => setHoveredSectionIdx(index)}
                        onMouseLeave={() => setHoveredSectionIdx(null)}
                      >
                        {donutData.map((entry) => {
                          const isSelected = entry.idx === safeIdx;
                          const isDimmed =
                            hoveredSectionIdx !== null
                              ? hoveredSectionIdx !== entry.idx
                              : false;
                          return (
                            <Cell
                              key={entry.id}
                              fill={entry.color}
                              fillOpacity={isDimmed ? 0.35 : isSelected ? 1 : 0.85}
                              className="cursor-pointer outline-none transition-opacity duration-150"
                            />
                          );
                        })}
                      </Pie>
                      <Tooltip
                        content={<ChartTooltipCard mode="donut" />}
                        wrapperStyle={{ zIndex: 30, pointerEvents: "none" }}
                      />
                    </PieChart>
                  ) : (
                    <div className="size-[160px] rounded-full border-[22px] border-surface-2" />
                  )}

                  {/* Center KPI Readout */}
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="font-display text-2xl font-bold leading-none text-foreground tabular">
                      {highlightedDonut ? (
                        `${highlightedDonut.pct}%`
                      ) : (
                        <AnimatedNumber value={summary.totalQuestions} active={overviewInView} />
                      )}
                    </span>
                    <span className="mt-1 max-w-[92px] truncate text-[11px] font-medium text-muted">
                      {highlightedDonut ? `${highlightedDonut.count} Qs` : "Questions"}
                    </span>
                  </div>
                </div>

                {/* Interactive Legend List (syncs with Donut & Section Tabs) */}
                <ul className="w-full min-w-0 flex-1 space-y-1.5" aria-label="Paper sections">
                  {donutData.map((entry) => {
                    const selected = entry.idx === safeIdx;
                    const hovered = entry.idx === hoveredSectionIdx;
                    return (
                      <li key={entry.id}>
                        <button
                          type="button"
                          onClick={() => selectTab(entry.idx)}
                          onMouseEnter={() => setHoveredSectionIdx(entry.idx)}
                          onMouseLeave={() => setHoveredSectionIdx(null)}
                          className={cn(
                            "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-all",
                            selected
                              ? "bg-surface-2/90 font-semibold text-foreground ring-1 ring-border"
                              : hovered
                                ? "bg-surface-2/50 text-foreground"
                                : "text-muted hover:bg-surface-2/40 hover:text-foreground",
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span
                              className={cn(
                                "size-2.5 shrink-0 rounded-full transition-transform",
                                (selected || hovered) && "scale-125",
                              )}
                              style={{ backgroundColor: entry.color }}
                              aria-hidden="true"
                            />
                            <span className="truncate">{entry.name}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-2 tabular">
                            <span className="font-semibold text-foreground">{entry.count} Qs</span>
                            <span
                              className="min-w-[38px] rounded-full px-1.5 py-0.5 text-center text-[11px] font-semibold"
                              style={{
                                backgroundColor: `color-mix(in srgb, ${entry.color} 14%, transparent)`,
                                color: entry.color,
                              }}
                            >
                              {entry.pct}%
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </Card>
          </motion.div>

          {/* Chart 2: Recharts Vertical Bar Chart — Overall Difficulty Profile */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.38, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            className="lg:col-span-5"
          >
            <Card className="flex h-full flex-col justify-between p-5">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wide text-muted">
                  Difficulty profile
                </p>
                <span className="text-xs text-muted tabular">
                  {summary.totalQuestions} total Qs
                </span>
              </div>

              <div className="mt-3 h-[126px] w-full">
                {mounted ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={difficultyBarData}
                      margin={{ top: 10, right: 8, left: 8, bottom: 0 }}
                      barCategoryGap="24%"
                    >
                      <XAxis
                        dataKey="label"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: "var(--muted)", fontSize: 12, fontWeight: 500 }}
                      />
                      <YAxis hide domain={[0, Math.max(...overallDiffCounts, 1)]} />
                      <Tooltip
                        cursor={{ fill: "var(--surface-2)", opacity: 0.45, radius: 8 }}
                        content={<ChartTooltipCard mode="difficulty" />}
                      />
                      <Bar
                        dataKey="count"
                        radius={[8, 8, 4, 4]}
                        maxBarSize={52}
                        background={{ fill: "var(--surface-2)", radius: 8 }}
                        isAnimationActive={overviewInView}
                        animationDuration={650}
                        animationEasing="ease-out"
                      >
                        {difficultyBarData.map((entry) => (
                          <Cell key={entry.key} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex h-full items-end justify-around gap-4 px-4 pb-5 pt-3">
                    <div className="h-2/3 w-12 rounded-t-lg bg-surface-2" />
                    <div className="h-3/4 w-12 rounded-t-lg bg-surface-2" />
                    <div className="h-1/3 w-12 rounded-t-lg bg-surface-2" />
                  </div>
                )}
              </div>

              {/* Direct Difficulty Stat Strip */}
              <div className="mt-3 grid grid-cols-3 gap-2">
                {difficultyBarData.map((d) => (
                  <div
                    key={d.key}
                    className="rounded-lg px-2.5 py-2 text-center"
                    style={{ backgroundColor: d.tint }}
                  >
                    <p
                      className="text-base font-bold leading-tight tabular"
                      style={{ color: d.color }}
                    >
                      <AnimatedNumber value={d.count} active={overviewInView} />
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-muted tabular">
                      {d.label} · {d.pct}%
                    </p>
                  </div>
                ))}
              </div>

              <p className="mt-2.5 text-xs text-muted">
                {difficultyInsight(summary.difficulties, overallDiffPcts)}
              </p>
            </Card>
          </motion.div>
        </div>

        {/* Section-wise Topic & Subtopic Explorer */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.1 }}
          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        >
          <Card className="overflow-hidden">
            {sections.length > 1 && (
              <div className="border-b border-border bg-surface-2/40">
                <div
                  ref={tabScrollerRef}
                  role="tablist"
                  aria-label="Section analytics"
                  data-more-start={tabOverflow.moreStart}
                  data-more-end={tabOverflow.moreEnd}
                  className="tab-scroll-fade flex snap-x snap-proximity items-stretch overflow-x-auto px-3 sm:px-4"
                >
                  {partGroups.map((grp, grpIdx) => (
                    <Fragment key={grp.partNo}>
                      {hasMultipleParts && grpIdx > 0 && (
                        <span
                          role="presentation"
                          aria-hidden="true"
                          className="mx-1.5 my-2.5 w-px shrink-0 bg-border"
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
                        const selected = i === safeIdx;
                        const item = sections[i];
                        const fullTitle = fullSectionTitle(sec, hasMultipleParts);
                        const shortTitle = shortSectionTitle(sec, hasMultipleParts);
                        const theme = getSubjectColor(sec.subjectSlug, i);

                        return (
                          <button
                            key={sec.id}
                            ref={(el) => {
                              tabRefs.current[i] = el;
                            }}
                            id={`analytics-tab-${sec.id}`}
                            type="button"
                            role="tab"
                            aria-selected={selected}
                            aria-label={
                              hasMultipleParts ? `${grp.partShort}: ${fullTitle}` : fullTitle
                            }
                            title={fullTitle}
                            tabIndex={selected ? 0 : -1}
                            onClick={() => selectTab(i)}
                            onKeyDown={(e) => handleTabKeyDown(e, i)}
                            className={cn(
                              "relative flex shrink-0 snap-start items-center gap-2 px-3 py-3 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                              selected ? "text-foreground" : "text-muted hover:text-foreground",
                            )}
                          >
                            <span
                              className="size-2 shrink-0 rounded-full"
                              style={theme.dotStyle}
                              aria-hidden="true"
                            />
                            <span>{shortTitle}</span>
                            <span
                              className={cn(
                                "rounded-full px-1.5 py-0.5 text-[10px] tabular",
                                selected
                                  ? "font-bold text-foreground"
                                  : "bg-surface-2 text-muted",
                              )}
                              style={selected ? theme.softBgStyle : undefined}
                            >
                              {item.questionCount}
                            </span>

                            {selected && (
                              <motion.span
                                layoutId="paper-section-active-tab"
                                transition={{ type: "spring", stiffness: 420, damping: 34 }}
                                className="absolute inset-x-1 bottom-0 h-0.5 rounded-full"
                                style={{ backgroundColor: theme.cssVar }}
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </Fragment>
                  ))}
                </div>
              </div>
            )}

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={activeSec.id}
                role={sections.length > 1 ? "tabpanel" : undefined}
                aria-labelledby={
                  sections.length > 1 ? `analytics-tab-${activeSec.id}` : undefined
                }
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-5 p-5 sm:p-6"
              >
                {/* Active Section Header */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                  <div>
                    <p
                      className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide"
                      style={{ color: activeTheme.cssVar }}
                    >
                      <span
                        className="size-2 rounded-full"
                        style={activeTheme.dotStyle}
                        aria-hidden="true"
                      />
                      <span>
                        {activePartEyebrow} · {active.subjectName}
                        {activeSec.partMarksDisplay ? ` · ${activeSec.partMarksDisplay}` : ""}
                      </span>
                    </p>
                    <h3 className="mt-1 text-lg font-bold">
                      {activeSec.label ? (
                        <RichMathText text={activeSec.label} />
                      ) : (
                        fullSectionTitle(activeSec, true)
                      )}
                    </h3>
                    <p className="mt-0.5 text-xs text-muted tabular">
                      {active.questionCount}{" "}
                      {active.questionCount === 1 ? "question" : "questions"} ·{" "}
                      {active.topics.length}{" "}
                      {active.topics.length === 1 ? "topic" : "topics"} · {active.subtopicCount}{" "}
                      {active.subtopicCount === 1 ? "subtopic" : "subtopics"}
                      {activeSec.marksDisplay ? ` · ${activeSec.marksDisplay}` : ""}
                    </p>
                  </div>
                  <span
                    className="inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold tabular"
                    style={activeTheme.softBgStyle}
                  >
                    {activeSharePct}% of paper
                  </span>
                </div>

                {activeSec.partInstruction && (
                  <p className="rounded-xl border border-border bg-surface-2/50 px-4 py-2.5 text-xs leading-relaxed text-muted">
                    <RichMathText text={activeSec.partInstruction} />
                  </p>
                )}

                {/* Unified Section Diagnostics Strip (replaces double-bordered half-empty boxes) */}
                <div className="grid gap-4 rounded-xl bg-surface-2/45 p-4 md:grid-cols-2">
                  <div>
                    <p className="mb-2.5 text-[11px] font-bold uppercase tracking-wide text-muted">
                      Section difficulty
                    </p>
                    <SectionDifficultyStrip difficulties={active.difficulties} />
                  </div>

                  <div className="md:border-l md:border-border/70 md:pl-4">
                    <p className="mb-2.5 text-[11px] font-bold uppercase tracking-wide text-muted">
                      Question formats
                    </p>
                    <div className="space-y-2">
                      {active.questionTypes.map((qt, idx) => {
                        const formatPct = activeFormatPcts[idx] ?? 0;
                        return (
                          <div
                            key={qt.type}
                            className="relative overflow-hidden rounded-lg bg-surface px-3 py-1.5 ring-1 ring-border/70"
                          >
                            <div
                              className="pointer-events-none absolute inset-y-0 left-0 transition-all duration-300"
                              style={{
                                width: `${formatPct}%`,
                                backgroundColor: `color-mix(in srgb, ${activeTheme.cssVar} 11%, transparent)`,
                              }}
                              aria-hidden="true"
                            />
                            <div className="relative flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-foreground">{qt.label}</span>
                              <span className="flex items-center gap-1.5 tabular">
                                <strong className="font-bold text-foreground">{qt.count}</strong>
                                <span className="text-[11px] text-muted">({formatPct}%)</span>
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Topic & Subtopic Explorer */}
                <div className="space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wide text-muted">
                        Topics &amp; subtopics ({active.topics.length})
                      </h4>
                      <p className="mt-0.5 text-xs text-muted">
                        Sorted by question count · pick any topic or subtopic to practise from
                        this paper
                      </p>
                    </div>

                    {active.topics.length > 0 && (
                      <div
                        role="group"
                        aria-label="Topic breakdown view"
                        className="inline-flex rounded-lg bg-surface-2 p-0.5 text-xs font-semibold"
                      >
                        <button
                          type="button"
                          aria-pressed={topicView === "cards"}
                          onClick={() => setTopicView("cards")}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition-colors",
                            topicView === "cards"
                              ? "bg-surface text-foreground shadow-xs"
                              : "text-muted hover:text-foreground",
                          )}
                        >
                          <LayoutGrid className="size-3.5" aria-hidden="true" />
                          <span>Cards</span>
                        </button>
                        <button
                          type="button"
                          aria-pressed={topicView === "chart"}
                          onClick={() => setTopicView("chart")}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 transition-colors",
                            topicView === "chart"
                              ? "bg-surface text-foreground shadow-xs"
                              : "text-muted hover:text-foreground",
                          )}
                        >
                          <BarChart2 className="size-3.5" aria-hidden="true" />
                          <span>Chart</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {active.topics.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted">
                      No topic breakdown available for this section yet.
                    </p>
                  ) : topicView === "chart" ? (
                    /* Chart View: Recharts Stacked Horizontal Bar Chart (Easy / Med / Hard) */
                    <div className="rounded-xl border border-border bg-surface p-4">
                      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                        <span>Questions per topic stacked by difficulty (click a bar to practise)</span>
                        <div className="flex items-center gap-3">
                          {DIFF_META.map((d) => (
                            <span key={d.key} className="inline-flex items-center gap-1.5">
                              <span
                                className="size-2 rounded-full"
                                style={{ backgroundColor: d.color }}
                                aria-hidden="true"
                              />
                              {d.label}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div
                        className="w-full"
                        style={{ height: Math.max(180, topicChartData.length * 36 + 32) }}
                      >
                        {mounted && (
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart
                              data={topicChartData}
                              layout="vertical"
                              margin={{ top: 4, right: 18, left: 4, bottom: 4 }}
                              barSize={18}
                            >
                              <CartesianGrid
                                horizontal={false}
                                stroke="var(--border)"
                                strokeDasharray="3 3"
                              />
                              <XAxis
                                type="number"
                                allowDecimals={false}
                                axisLine={false}
                                tickLine={false}
                                tick={{ fill: "var(--muted)", fontSize: 11 }}
                              />
                              <YAxis
                                type="category"
                                dataKey="name"
                                width={212}
                                axisLine={false}
                                tickLine={false}
                                tick={{ fill: "var(--foreground)", fontSize: 12, fontWeight: 500 }}
                              />
                              <Tooltip
                                cursor={{ fill: "var(--surface-2)", opacity: 0.55 }}
                                content={<ChartTooltipCard mode="topic" locked={locked} />}
                              />
                              <Bar
                                dataKey="easy"
                                stackId="diff"
                                fill="var(--diff-easy)"
                                radius={[4, 0, 0, 4]}
                                className="cursor-pointer"
                                onClick={(data) => {
                                  if (locked) {
                                    router.push("/pricing");
                                    return;
                                  }
                                  const slug = (data as unknown as { slug?: string })?.slug;
                                  if (slug) router.push(`/solve/paper/${examSlug}/topic/${slug}`);
                                }}
                              />
                              <Bar
                                dataKey="medium"
                                stackId="diff"
                                fill="var(--diff-medium)"
                                className="cursor-pointer"
                                onClick={(data) => {
                                  if (locked) {
                                    router.push("/pricing");
                                    return;
                                  }
                                  const slug = (data as unknown as { slug?: string })?.slug;
                                  if (slug) router.push(`/solve/paper/${examSlug}/topic/${slug}`);
                                }}
                              />
                              <Bar
                                dataKey="hard"
                                stackId="diff"
                                fill="var(--diff-hard)"
                                radius={[0, 4, 4, 0]}
                                className="cursor-pointer"
                                onClick={(data) => {
                                  if (locked) {
                                    router.push("/pricing");
                                    return;
                                  }
                                  const slug = (data as unknown as { slug?: string })?.slug;
                                  if (slug) router.push(`/solve/paper/${examSlug}/topic/${slug}`);
                                }}
                              />
                            </BarChart>
                          </ResponsiveContainer>
                        )}
                      </div>
                    </div>
                  ) : (
                    /* Cards View: 2-Column Bento Topic Cards + Compact Single-Question Tail Grid */
                    <div className="space-y-4">
                      {useGroupedTail && (
                        <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
                          High-weight topics ({primaryCards.length})
                        </p>
                      )}

                      <div className="grid gap-3 md:grid-cols-2">
                        {primaryCards.map((topic, idx) => (
                          <motion.div
                            key={topic.id}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{
                              duration: 0.24,
                              delay: Math.min(idx * 0.035, 0.24),
                              ease: [0.22, 1, 0.36, 1],
                            }}
                            className="group/card flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm"
                          >
                            <div className="space-y-2.5">
                              <div className="flex items-start justify-between gap-2">
                                <Link
                                  href={locked ? "/pricing" : `/solve/paper/${examSlug}/topic/${topic.slug}`}
                                  title={
                                    locked
                                      ? "Upgrade to Premium to practise this paper"
                                      : `Practise this paper's ${topic.count} ${topic.name} ${topic.count === 1 ? "question" : "questions"}`
                                  }
                                  className="group inline-flex items-start gap-1 text-sm font-semibold leading-snug text-foreground hover:text-primary"
                                >
                                  <span>{topic.name}</span>
                                  <ArrowUpRight
                                    className="mt-0.5 size-3.5 shrink-0 text-muted transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary"
                                    aria-hidden="true"
                                  />
                                </Link>
                                <span
                                  className="shrink-0 rounded-full px-2 py-0.5 text-xs font-bold tabular"
                                  style={activeTheme.softBgStyle}
                                >
                                  {topic.count} {topic.count === 1 ? "Q" : "Qs"} ·{" "}
                                  {topic.exactSharePct}%
                                </span>
                              </div>

                              {/* Honest Question Pips colored by Easy / Medium / Hard */}
                              <TopicDifficultyPips
                                difficulties={topic.difficulties}
                                total={topic.count}
                              />
                            </div>

                            <div className="flex items-end justify-between gap-2 border-t border-border/60 pt-2.5">
                              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                                {topic.subtopics.map((sub) => (
                                  <Link
                                    key={sub.id}
                                    href={
                                      locked
                                        ? "/pricing"
                                        : `/solve/paper/${examSlug}/subtopic/${sub.slug}`
                                    }
                                    title={
                                      locked
                                        ? "Upgrade to Premium to practise this paper"
                                        : `Practise this paper's ${sub.count} ${sub.name} ${sub.count === 1 ? "question" : "questions"}`
                                    }
                                    className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-[11px] font-medium text-muted transition-colors hover:bg-primary-tint hover:text-primary"
                                  >
                                    <span>{sub.name}</span>
                                    <span className="font-semibold text-foreground/80 tabular">
                                      · {sub.count}
                                    </span>
                                  </Link>
                                ))}
                              </div>

                              <Link
                                href={`/study/${topic.slug}?program=${program}&from=${encodeURIComponent(examSlug)}`}
                                aria-label={`Study guide for ${topic.name}`}
                                className="inline-flex min-h-7 shrink-0 items-center gap-1 rounded-lg border border-border bg-surface-2/50 px-2.5 py-1 text-[11px] font-semibold text-muted transition-colors hover:border-primary/40 hover:bg-primary-tint hover:text-primary"
                              >
                                <BookOpen className="size-3" aria-hidden="true" />
                                <span>Study</span>
                              </Link>
                            </div>
                          </motion.div>
                        ))}
                      </div>

                      {/* Compact Multi-Column Grid for Single-Question Long Tail */}
                      {tailSingles.length > 0 && (
                        <div className="space-y-2.5 pt-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[11px] font-bold uppercase tracking-wide text-muted">
                              Single-question topics ({tailSingles.length} ·{" "}
                              {tailSingles[0]?.exactSharePct ?? 4}% each)
                            </p>
                          </div>

                          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                            {visibleSingles.map((topic, idx) => {
                              const diff = dominantDifficultyColor(topic.difficulties);
                              const firstSub = topic.subtopics[0];
                              return (
                                <motion.div
                                  key={topic.id}
                                  initial={{ opacity: 0, y: 8 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  transition={{
                                    duration: 0.2,
                                    delay: Math.min(idx * 0.025, 0.2),
                                    ease: [0.22, 1, 0.36, 1],
                                  }}
                                  className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2.5 transition-colors hover:border-primary/40 hover:bg-surface-2/30"
                                >
                                  <div className="min-w-0 flex-1">
                                    <Link
                                      href={
                                        locked
                                          ? "/pricing"
                                          : `/solve/paper/${examSlug}/topic/${topic.slug}`
                                      }
                                      className="group flex items-center gap-1.5 text-xs font-semibold text-foreground hover:text-primary"
                                    >
                                      <span
                                        className="size-2 shrink-0 rounded-full"
                                        style={{ backgroundColor: diff.color }}
                                        title={`${diff.label} difficulty`}
                                        aria-hidden="true"
                                      />
                                      <span className="truncate">{topic.name}</span>
                                      <ArrowUpRight
                                        className="size-3 shrink-0 text-muted opacity-70 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary"
                                        aria-hidden="true"
                                      />
                                    </Link>
                                    {firstSub && (
                                      <Link
                                        href={
                                          locked
                                            ? "/pricing"
                                            : `/solve/paper/${examSlug}/subtopic/${firstSub.slug}`
                                        }
                                        className="mt-0.5 block truncate pl-3.5 text-[11px] text-muted hover:text-primary"
                                      >
                                        <span className="font-medium text-foreground/75">
                                          {diff.label}
                                        </span>
                                        {" · "}
                                        {firstSub.name}
                                      </Link>
                                    )}
                                  </div>
                                  <Link
                                    href={`/study/${topic.slug}?program=${program}&from=${encodeURIComponent(examSlug)}`}
                                    aria-label={`Study ${topic.name}`}
                                    title={`Study ${topic.name}`}
                                    className="grid size-8 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-primary-tint hover:text-primary"
                                  >
                                    <BookOpen className="size-3.5" aria-hidden="true" />
                                  </Link>
                                </motion.div>
                              );
                            })}
                          </div>

                          {tailSingles.length > SINGLE_TOPIC_COLLAPSE_LIMIT && (
                            <div className="flex justify-center pt-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() =>
                                  setExpandedSingles((curr) => ({
                                    ...curr,
                                    [activeSec.id]: !singlesExpanded,
                                  }))
                                }
                              >
                                {singlesExpanded ? (
                                  <>
                                    <ChevronUp className="size-4" aria-hidden="true" /> Show fewer
                                  </>
                                ) : (
                                  <>
                                    <ChevronDown className="size-4" aria-hidden="true" /> Show all{" "}
                                    {tailSingles.length} single-question topics
                                  </>
                                )}
                              </Button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </motion.div>
            </AnimatePresence>
          </Card>
        </motion.div>
      </section>
    </MotionConfig>
  );
}
