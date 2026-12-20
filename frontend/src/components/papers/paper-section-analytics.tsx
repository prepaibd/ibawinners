"use client";
import { ArrowUpRight, BarChart3, BookOpen, ChevronDown, ChevronUp, Layers } from "lucide-react";
import { Fragment, useMemo, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { RichMathText } from "@/components/shared/rich-math-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  formatPartHeading,
  fullSectionTitle,
  groupSectionsByPart,
  romanPart,
  truncateLabel,
} from "@/lib/paper-sections";
import { cn } from "@/lib/utils";
import type { Program, SectionDetail } from "@/types/api";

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

const SECTION_BAR_COLORS = [
  "bg-primary",
  "bg-secondary",
  "bg-accent",
  "bg-foreground/45",
  "bg-primary/60",
  "bg-secondary/60",
];

function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

function DifficultyBar({
  difficulties,
  total,
}: {
  difficulties: { easy: number; medium: number; hard: number };
  total: number;
}) {
  const easyPct = pct(difficulties.easy, total);
  const medPct = pct(difficulties.medium, total);
  const hardPct = pct(difficulties.hard, total);

  return (
    <div className="space-y-2">
      <div
        className="flex h-2.5 w-full overflow-hidden rounded-full bg-surface-2"
        role="img"
        aria-label={`Difficulty mix: ${difficulties.easy} easy, ${difficulties.medium} medium, ${difficulties.hard} hard`}
      >
        {difficulties.easy > 0 && (
          <div
            className="h-full bg-success transition-all"
            style={{ width: `${(difficulties.easy / Math.max(total, 1)) * 100}%` }}
          />
        )}
        {difficulties.medium > 0 && (
          <div
            className="h-full bg-primary transition-all"
            style={{ width: `${(difficulties.medium / Math.max(total, 1)) * 100}%` }}
          />
        )}
        {difficulties.hard > 0 && (
          <div
            className="h-full bg-accent transition-all"
            style={{ width: `${(difficulties.hard / Math.max(total, 1)) * 100}%` }}
          />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted telemetry">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-success" aria-hidden="true" />
          Easy <strong className="text-foreground">{difficulties.easy}</strong> ({easyPct}%)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-primary" aria-hidden="true" />
          Medium <strong className="text-foreground">{difficulties.medium}</strong> ({medPct}%)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-accent" aria-hidden="true" />
          Hard <strong className="text-foreground">{difficulties.hard}</strong> ({hardPct}%)
        </span>
      </div>
    </div>
  );
}

const DEFAULT_VISIBLE_TOPICS = 8;

export function PaperSectionAnalytics({
  examSlug,
  program,
  sections,
  summary,
}: {
  /** Topic/subtopic links practise this paper's questions only, so counts match. */
  examSlug: string;
  /** Study links show this program's numbers and lead back to the paper. */
  program: Program;
  sections: SectionAnalyticsItem[];
  summary: PaperAnalyticsSummary;
}) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({});
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const sectionDetails = useMemo(() => sections.map((s) => s.section), [sections]);
  const partGroups = useMemo(() => groupSectionsByPart(sectionDetails), [sectionDetails]);
  const hasMultipleParts = partGroups.length > 1;

  if (sections.length === 0) return null;

  const safeIdx = Math.min(activeIdx, sections.length - 1);
  const active = sections[safeIdx];
  const activeSec = active.section;
  const activePartGroup = partGroups.find((g) => g.partNo === activeSec.partNo);
  const activePartEyebrow =
    !activeSec.label?.trim() && activeSec.partLabel?.trim()
      ? `Part ${romanPart(activeSec.partNo)}`
      : activePartGroup?.partHeading ??
        formatPartHeading(activeSec.partNo, activeSec.partLabel);

  const isExpanded = Boolean(expandedSections[activeSec.id]);
  const hasMoreTopics = active.topics.length > DEFAULT_VISIBLE_TOPICS;
  const visibleTopics = isExpanded
    ? active.topics
    : active.topics.slice(0, DEFAULT_VISIBLE_TOPICS);
  const maxTopicCount = Math.max(active.topics[0]?.count ?? 1, 1);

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
    <section aria-labelledby="analytics-h" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="analytics-h" className="flex items-center gap-2 text-xl font-bold">
            <BarChart3 className="size-5 text-primary" aria-hidden="true" />
            Paper breakdown &amp; topic analytics
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            Section weightage, difficulty mix, and topic/subtopic distribution across this paper.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted telemetry">
          <Badge tone="neutral">
            <Layers className="size-3" aria-hidden="true" />
            {summary.totalTopics} topics · {summary.totalSubtopics} subtopics
          </Badge>
        </div>
      </div>

      {/* Paper-wide Overview Strip */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-5">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wide text-muted">
              Section distribution
            </p>
            <span className="text-xs text-muted telemetry">
              {summary.totalQuestions} questions
            </span>
          </div>
          <div
            className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-surface-2"
            role="img"
            aria-label="Question distribution across paper sections"
          >
            {sections.map((item, idx) => (
              <div
                key={item.section.id}
                className={cn(
                  "h-full transition-opacity",
                  SECTION_BAR_COLORS[idx % SECTION_BAR_COLORS.length],
                  idx === safeIdx ? "opacity-100" : "opacity-65",
                )}
                style={{
                  width: `${(item.questionCount / Math.max(summary.totalQuestions, 1)) * 100}%`,
                }}
              />
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {sections.map((item, idx) => {
              const selected = idx === safeIdx;
              const title = fullSectionTitle(item.section, hasMultipleParts);
              return (
                <button
                  key={item.section.id}
                  type="button"
                  onClick={() => selectTab(idx)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                    selected
                      ? "border-primary bg-primary-tint text-primary"
                      : "border-border bg-surface text-muted hover:border-primary/40 hover:text-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "size-2 rounded-full",
                      SECTION_BAR_COLORS[idx % SECTION_BAR_COLORS.length],
                    )}
                    aria-hidden="true"
                  />
                  <span className="max-w-[160px] truncate">{title}</span>
                  <span className="telemetry opacity-80">
                    {item.questionCount} ({item.paperSharePct}%)
                  </span>
                </button>
              );
            })}
          </div>
        </Card>

        <Card className="flex flex-col justify-between p-5">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wide text-muted">
              Overall difficulty mix
            </p>
            <span className="text-xs text-muted telemetry">{sections.length} sections</span>
          </div>
          <div className="mt-3">
            <DifficultyBar
              difficulties={summary.difficulties}
              total={summary.totalQuestions}
            />
          </div>
          <p className="mt-3 text-xs text-muted">
            Select any section below to inspect its topics, subtopics, and question formats.
          </p>
        </Card>
      </div>

      {/* Section-wise Topic & Subtopic Explorer */}
      <Card className="overflow-hidden">
        {sections.length > 1 && (
          <div className="border-b border-border bg-surface-2/40">
            <div
              role="tablist"
              aria-label="Section analytics"
              className="flex snap-x snap-proximity items-stretch overflow-x-auto px-3 sm:px-4"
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
                          selected
                            ? "text-primary after:absolute after:inset-x-0 after:bottom-0 after:border-b-2 after:border-primary"
                            : "text-muted hover:text-foreground",
                        )}
                      >
                        <span>{truncateLabel(fullTitle, 32)}</span>
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.5 text-[10px] tabular",
                            selected ? "bg-primary-tint text-primary" : "bg-surface-2 text-muted",
                          )}
                        >
                          {item.questionCount}
                        </span>
                      </button>
                    );
                  })}
                </Fragment>
              ))}
            </div>
          </div>
        )}

        <div
          role={sections.length > 1 ? "tabpanel" : undefined}
          aria-labelledby={sections.length > 1 ? `analytics-tab-${activeSec.id}` : undefined}
          className="space-y-5 p-5 sm:p-6"
        >
          {/* Active Section Header */}
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-primary">
                {activePartEyebrow} · {active.subjectName}
                {activeSec.partMarksDisplay ? ` · ${activeSec.partMarksDisplay}` : ""}
              </p>
              <h3 className="mt-1 text-lg font-bold">
                {activeSec.label ? (
                  <RichMathText text={activeSec.label} />
                ) : (
                  fullSectionTitle(activeSec, true)
                )}
              </h3>
              <p className="mt-0.5 text-xs text-muted telemetry">
                {active.questionCount} questions ({active.paperSharePct}% of paper) ·{" "}
                {active.topics.length} {active.topics.length === 1 ? "topic" : "topics"} ·{" "}
                {active.subtopicCount} {active.subtopicCount === 1 ? "subtopic" : "subtopics"}
                {activeSec.marksDisplay ? ` · ${activeSec.marksDisplay}` : ""}
              </p>
            </div>
            <Badge tone="neutral" className="telemetry">
              {active.questionCount} Qs
            </Badge>
          </div>

          {activeSec.partInstruction && (
            <p className="rounded-xl border border-border bg-surface-2/50 px-4 py-2.5 text-xs leading-relaxed text-muted">
              <RichMathText text={activeSec.partInstruction} />
            </p>
          )}

          {/* Section Difficulty & Question Types */}
          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-xl border border-border bg-surface-2/35 p-4">
              <p className="mb-2.5 text-xs font-bold uppercase tracking-wide text-muted">
                Section difficulty
              </p>
              <DifficultyBar
                difficulties={active.difficulties}
                total={active.questionCount}
              />
            </div>

            <div className="rounded-xl border border-border bg-surface-2/35 p-4">
              <p className="mb-2.5 text-xs font-bold uppercase tracking-wide text-muted">
                Question types
              </p>
              <div className="flex flex-wrap gap-1.5">
                {active.questionTypes.map((qt) => (
                  <span
                    key={qt.type}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium text-foreground"
                  >
                    <span>{qt.label}</span>
                    <span className="font-semibold text-primary telemetry">{qt.count}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Topic & Subtopic Breakdown */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wide text-muted">
                Topics &amp; subtopics ({active.topics.length})
              </h4>
              <span className="text-xs text-muted">
                Sorted by weight · click to practise this paper's questions
              </span>
            </div>

            {active.topics.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted">
                No topic breakdown available for this section yet.
              </p>
            ) : (
              <div className="divide-y divide-border rounded-xl border border-border bg-surface">
                {visibleTopics.map((topic) => (
                  <div key={topic.id} className="space-y-2.5 p-3.5 sm:p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <Link
                          href={`/solve/paper/${examSlug}/topic/${topic.slug}`}
                          title={`Practise this paper's ${topic.count} ${topic.name} ${topic.count === 1 ? "question" : "questions"}`}
                          className="group inline-flex items-center gap-1 text-sm font-semibold text-foreground hover:text-primary"
                        >
                          <span>{topic.name}</span>
                          <ArrowUpRight
                            className="size-3.5 text-muted transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary"
                            aria-hidden="true"
                          />
                        </Link>
                        <Link
                          href={`/study/${topic.slug}?program=${program}&from=${encodeURIComponent(examSlug)}`}
                          aria-label={`Study ${topic.name}`}
                          title={`Study ${topic.name}`}
                          className="grid size-6 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-primary"
                        >
                          <BookOpen className="size-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                      <div className="flex items-center gap-2 text-xs telemetry">
                        <span className="font-bold text-foreground">
                          {topic.count} {topic.count === 1 ? "Q" : "Qs"}
                        </span>
                        <span className="text-muted">({topic.sharePct}%)</span>
                      </div>
                    </div>

                    {/* Proportional Topic Weight Bar */}
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                      <div
                        className="h-full rounded-full bg-primary/80"
                        style={{
                          width: `${Math.max(4, Math.round((topic.count / maxTopicCount) * 100))}%`,
                        }}
                      />
                    </div>

                    {/* Subtopic Distribution Chips */}
                    {topic.subtopics.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {topic.subtopics.map((sub) => (
                          <Link
                            key={sub.id}
                            href={`/solve/paper/${examSlug}/subtopic/${sub.slug}`}
                            title={`Practise this paper's ${sub.count} ${sub.name} ${sub.count === 1 ? "question" : "questions"}`}
                            className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-0.5 text-[11px] font-medium text-muted transition-colors hover:bg-primary-tint hover:text-primary"
                          >
                            <span>{sub.name}</span>
                            <span className="font-semibold text-foreground/80 telemetry">
                              · {sub.count}
                            </span>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {hasMoreTopics && (
              <div className="flex justify-center pt-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setExpandedSections((curr) => ({
                      ...curr,
                      [activeSec.id]: !isExpanded,
                    }))
                  }
                >
                  {isExpanded ? (
                    <>
                      <ChevronUp className="size-4" aria-hidden="true" /> Show top{" "}
                      {DEFAULT_VISIBLE_TOPICS} topics
                    </>
                  ) : (
                    <>
                      <ChevronDown className="size-4" aria-hidden="true" /> Show all{" "}
                      {active.topics.length} topics
                    </>
                  )}
                </Button>
              </div>
            )}
          </div>
        </div>
      </Card>
    </section>
  );
}
