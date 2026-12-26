"use client";
import { BookOpenText, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Fragment, useEffect, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { GroupStimulus } from "@/components/shared/question-stimulus";
import { RichMathText } from "@/components/shared/rich-math-text";
import { buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { googleLoginUrl } from "@/lib/api/auth";
import { formatDifficulty } from "@/lib/format";
import {
  fullSectionTitle,
  shortSectionTitle,
  type PartSectionGroup,
} from "@/lib/paper-sections";
import { cn } from "@/lib/utils";
import type { Difficulty, QuestionGroup, SectionDetail } from "@/types/api";

/** Unified subject accent tokens matching the Paper Breakdown Donut chart. */
export function getSectionAccentColor(subjectSlug: string, fallbackIdx: number): string {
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
  return palette[subjectSlug] ?? extras[fallbackIdx % extras.length];
}

/** Unified Emerald / Amber / Rose difficulty badge matching Paper Breakdown analytics. */
export function DifficultyBadge({
  difficulty,
  className,
}: {
  difficulty: Difficulty;
  className?: string;
}) {
  const styles =
    difficulty === "easy"
      ? { color: "var(--diff-easy)", bg: "var(--diff-easy-tint)" }
      : difficulty === "hard"
        ? { color: "var(--diff-hard)", bg: "var(--diff-hard-tint)" }
        : { color: "var(--diff-medium)", bg: "var(--diff-medium-tint)" };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold",
        className,
      )}
      style={{ backgroundColor: styles.bg, color: styles.color }}
    >
      <span
        className="size-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: styles.color }}
        aria-hidden="true"
      />
      <span>{formatDifficulty(difficulty)}</span>
    </span>
  );
}

/** Thin 2px progress bar pinned to the bottom edge of sticky runner headers. */
export function HeaderProgressBar({
  completed,
  total,
  color = "var(--primary)",
}: {
  completed: number;
  total: number;
  color?: string;
}) {
  const ratio = total > 0 ? Math.min(1, Math.max(0, completed / total)) : 0;
  return (
    <div
      className="h-0.5 w-full overflow-hidden bg-surface-2"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={completed}
      aria-label={`Progress: ${completed} of ${total}`}
    >
      <motion.div
        className="h-full origin-left"
        style={{ backgroundColor: color }}
        initial={false}
        animate={{ scaleX: ratio }}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
      />
    </div>
  );
}

/** Reusable scrollable section tab bar with short labels, color dots, mobile fade, and spring indicator. */
export function SectionTabBar({
  partGroups,
  sections,
  activeIdx,
  onSelect,
  getCountLabel,
  idPrefix,
  ariaLabel,
  layoutId,
}: {
  partGroups: PartSectionGroup[];
  sections: SectionDetail[];
  activeIdx: number;
  onSelect: (idx: number) => void;
  getCountLabel: (sec: SectionDetail) => string;
  idPrefix: string;
  ariaLabel: string;
  layoutId: string;
}) {
  const hasMultipleParts = partGroups.length > 1;
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [overflow, setOverflow] = useState({ moreStart: false, moreEnd: false });

  useEffect(() => {
    const el = tabRefs.current[activeIdx];
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeIdx]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const update = () => {
      const moreStart = el.scrollLeft > 4;
      const moreEnd = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setOverflow((prev) =>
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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % sections.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + sections.length) % sections.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = sections.length - 1;
    if (nextIdx !== null) {
      e.preventDefault();
      onSelect(nextIdx);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <div className="border-t border-border/70 bg-surface">
      <div
        ref={scrollerRef}
        role="tablist"
        aria-label={ariaLabel}
        data-more-start={overflow.moreStart}
        data-more-end={overflow.moreEnd}
        className="tab-scroll-fade mx-auto flex max-w-6xl snap-x snap-proximity items-stretch overflow-x-auto px-4"
      >
        {partGroups.map((grp, grpIdx) => (
          <Fragment key={grp.partNo}>
            {hasMultipleParts && grpIdx > 0 && (
              <span
                role="presentation"
                aria-hidden="true"
                className="mx-1.5 my-2 w-px shrink-0 bg-border"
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
              const selected = i === activeIdx;
              const fullTitle = fullSectionTitle(sec, hasMultipleParts);
              const shortTitle = shortSectionTitle(sec, hasMultipleParts);
              const accent = getSectionAccentColor(sec.subjectSlug, i);

              return (
                <button
                  key={sec.id}
                  ref={(el) => {
                    tabRefs.current[i] = el;
                  }}
                  id={`${idPrefix}-${sec.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-label={hasMultipleParts ? `${grp.partShort}: ${fullTitle}` : fullTitle}
                  title={fullTitle}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => onSelect(i)}
                  onKeyDown={(e) => handleKeyDown(e, i)}
                  className={cn(
                    "relative flex shrink-0 snap-start items-center gap-2 px-3 py-2.5 text-xs font-semibold whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    selected ? "text-foreground" : "text-muted hover:text-foreground",
                  )}
                >
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: accent }}
                    aria-hidden="true"
                  />
                  <span>{shortTitle}</span>
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[10px] tabular",
                      selected ? "font-bold" : "bg-surface-2 text-muted",
                    )}
                    style={
                      selected
                        ? {
                            backgroundColor: `color-mix(in srgb, ${accent} 14%, transparent)`,
                            color: accent,
                          }
                        : undefined
                    }
                  >
                    {getCountLabel(sec)}
                  </span>

                  {selected && (
                    <motion.span
                      layoutId={layoutId}
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                      className="absolute inset-x-1 bottom-0 h-0.5 rounded-full"
                      style={{ backgroundColor: accent }}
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
  );
}

/** Inline auth gate with both Google and Email login links. */
export function InlineAuthGate({ nextPath }: { nextPath: string }) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-2/80 p-3.5 text-sm">
      <p className="text-muted">Sign in to check answers, view solutions, and save progress.</p>
      <div className="flex flex-wrap items-center gap-2">
        <Link
          href={`/login?next=${encodeURIComponent(nextPath)}`}
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          Sign in with email
        </Link>
        <a href={googleLoginUrl(nextPath)} className={buttonVariants({ size: "sm" })}>
          Continue with Google
        </a>
      </div>
    </div>
  );
}

/**
 * Determines if a question group benefits from a sticky side-by-side split reading pane
 * (multi-question passages, analytical puzzle rules, or shared tables/figures).
 */
export function shouldUseSplitStimulus(group: QuestionGroup, questionCount: number): boolean {
  if (questionCount <= 1) return false;
  if (group.passage && group.passage.trim().length > 80) return true;
  if (group.instruction && group.instruction.trim().length > 180) return true;
  if (group.table || group.image || (group.wordBox && group.wordBox.length > 0)) return true;
  return false;
}

/**
 * Renders a group stimulus + its questions:
 * - Multi-question passages/puzzles use a sticky split pane on xl+ desktop, and include a
 *   compact "View passage" sticky drawer trigger on smaller screens so the passage never gets lost.
 * - Single-question or simple groups render cleanly stacked without double-nested borders.
 */
export function SplitGroupLayout({
  group,
  questionCount,
  activeBlankNumber = null,
  children,
}: {
  group: QuestionGroup;
  questionCount: number;
  activeBlankNumber?: number | null;
  children: React.ReactNode;
}) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [showFloatingBtn, setShowFloatingBtn] = useState(false);
  const stimulusRef = useRef<HTMLDivElement | null>(null);

  const hasGroupHeader = Boolean(group.label?.trim() || group.marksDisplay?.trim());
  const hasStimulus = Boolean(
    group.instruction?.trim() ||
      group.passage?.trim() ||
      group.wordBox?.length ||
      group.table ||
      group.image,
  );
  const useSplit = (hasGroupHeader || hasStimulus) && shouldUseSplitStimulus(group, questionCount);

  useEffect(() => {
    if (!useSplit || typeof IntersectionObserver === "undefined") return;
    const el = stimulusRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        // Only show floating bottom-right "View passage" button on mobile/tablet after scrolling past it
        setShowFloatingBtn(!entry.isIntersecting && entry.boundingClientRect.bottom < 120);
      },
      { threshold: 0, rootMargin: "-96px 0px 0px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [useSplit]);

  if (!hasGroupHeader && !hasStimulus) {
    return <section className="space-y-4">{children}</section>;
  }

  const stimulusTitle = group.label?.trim() || (group.passage ? "Shared passage" : "Shared stimulus");

  const stimulusCard = (
    <div className="space-y-3 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      {hasGroupHeader && (
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border/60 pb-2.5">
          {group.label && (
            <h3 className="text-sm font-bold text-foreground sm:text-base">
              <RichMathText text={group.label} />
            </h3>
          )}
          {group.marksDisplay && (
            <span className="text-xs font-semibold text-muted tabular">
              {group.marksDisplay}
            </span>
          )}
        </div>
      )}
      {hasStimulus && (
        <GroupStimulus
          group={group}
          fullPassage
          embedded
          activeBlankNumber={activeBlankNumber}
        />
      )}
    </div>
  );

  if (!useSplit) {
    return (
      <section className="space-y-4">
        {stimulusCard}
        <div className="space-y-4">{children}</div>
      </section>
    );
  }

  return (
    <section className="relative space-y-4 xl:grid xl:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] xl:items-start xl:gap-5 xl:space-y-0">
      {/* Desktop Sticky Left Reading Pane */}
      <div
        ref={stimulusRef}
        className="xl:sticky xl:top-28 xl:max-h-[calc(100dvh-8rem)] xl:overflow-y-auto xl:pr-1 sidebar-scroll"
      >
        {stimulusCard}
      </div>

      {/* Questions Column */}
      <div className="min-w-0 space-y-4">{children}</div>

      {/* Collision-free Mobile/Tablet Floating Bottom-Right Trigger (appears only once passage scrolls out of view) */}
      <AnimatePresence>
        {showFloatingBtn && (
          <motion.button
            type="button"
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.96 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            onClick={() => setSheetOpen(true)}
            className="fixed bottom-5 right-4 z-20 inline-flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-2.5 text-xs font-semibold text-primary-foreground shadow-lg transition-colors hover:bg-primary-hover xl:hidden"
          >
            <BookOpenText className="size-4" aria-hidden="true" />
            <span>View {group.passage ? "passage" : "rules"}</span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* Mobile/Tablet Stimulus Drawer with Explicit Close Button */}
      <Dialog
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={
          <span className="flex items-center justify-between gap-3">
            <span className="truncate">{stimulusTitle}</span>
            <button
              type="button"
              onClick={() => setSheetOpen(false)}
              aria-label="Close stimulus"
              className="grid size-8 shrink-0 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </span>
        }
        className="sm:max-w-xl"
      >
        <div className="mt-3">
          <GroupStimulus
            group={group}
            fullPassage
            embedded
            activeBlankNumber={activeBlankNumber}
          />
        </div>
      </Dialog>
    </section>
  );
}

/** True when a question's `label` is just a bare duplicate number like "1.", "1)", or "Q1". */
export function isRedundantNumberLabel(label: string | null | undefined, displayNum: number): boolean {
  if (!label?.trim()) return true;
  const normalized = label
    .trim()
    .replace(/^\*\*|\*\*$/g, "")
    .trim();
  const bareNumPattern = new RegExp(`^(?:q(?:uestion)?\\s*)?${displayNum}\\s*[.):-]?$`, "i");
  return bareNumPattern.test(normalized);
}

/** Strips redundant leading numbering like "1. ", "**1.**\n", etc. when the card already renders a "1." badge. */
export function stripDuplicateLeadingNumber(stem: string, displayNum: number): string {
  const trimmed = stem.trim();
  const re = new RegExp(`^(?:\\*\\*)?${displayNum}\\s*[.):]?(?:\\*\\*)?\\s+`);
  return re.test(trimmed) ? trimmed.replace(re, "") : stem;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}
