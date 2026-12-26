"use client";
import { useState } from "react";
import type { Question, QuestionGroup, QuestionImage, SolutionFigure, TableData } from "@/types/api";
import { cn } from "@/lib/utils";
import { RichMathText } from "./rich-math-text";

/**
 * Responsive semantic data table with keyboard-scrollable region and sticky header.
 */
export function DataTable({
  data,
  caption,
  className,
}: {
  data: TableData;
  caption?: string;
  className?: string;
}) {
  const rows = Array.isArray(data.rows) ? data.rows : [];
  if (rows.length === 0) return null;

  const normalizeRow = (row: unknown): string[] => {
    if (Array.isArray(row)) return row.map((c) => (c == null ? "" : String(c)));
    if (row && typeof row === "object") return Object.values(row).map((c) => (c == null ? "" : String(c)));
    return [String(row ?? "")];
  };

  const normalized = rows.map(normalizeRow);
  const hasHeader = data.header !== false && normalized.length > 1;
  const headerRow = hasHeader ? normalized[0] : null;
  const bodyRows = hasHeader ? normalized.slice(1) : normalized;

  return (
    <div
      tabIndex={0}
      role="region"
      aria-label={caption || "Data table"}
      className={cn(
        "max-w-full overflow-x-auto rounded-xl border border-border bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <table className="w-full border-separate border-spacing-0 text-left text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        {headerRow && (
          <thead className="sticky top-0 z-10 bg-surface-2">
            <tr>
              {headerRow.map((cell, i) => (
                <th
                  key={i}
                  scope="col"
                  className="border-b border-border px-3.5 py-2.5 text-xs font-semibold text-foreground whitespace-nowrap"
                >
                  <RichMathText text={cell} />
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {bodyRows.map((row, rIdx) => (
            <tr key={rIdx} className="odd:bg-surface even:bg-surface-2/40">
              {row.map((cell, cIdx) => (
                <td
                  key={cIdx}
                  className="border-b border-border/60 px-3.5 py-2.5 align-top text-foreground last:border-r-0"
                >
                  <RichMathText text={cell} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Word bank / box shared across fill-in-the-blank vocabulary questions. */
export function WordBox({ words, className }: { words: string[]; className?: string }) {
  if (!words.length) return null;
  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-surface-2/70 p-3.5",
        className,
      )}
    >
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Word box</p>
      <div className="flex flex-wrap gap-2">
        {words.map((word, idx) => (
          <span
            key={`${word}-${idx}`}
            className="rounded-lg border border-border bg-surface px-2.5 py-1 text-sm font-medium"
          >
            <RichMathText text={word} />
          </span>
        ))}
      </div>
    </div>
  );
}

/** Responsive media figure preferring SVG when present, with PNG fallback. */
export function MediaFigure({
  src,
  svg,
  caption,
  alt,
  className,
}: {
  src: string;
  svg?: string | null;
  caption?: string | null;
  alt?: string;
  className?: string;
}) {
  const [useFallback, setUseFallback] = useState(false);
  const resolved = !useFallback && svg ? svg : src;
  if (!resolved) return null;

  return (
    <figure className={cn("my-3 rounded-xl border border-border bg-white p-3 text-center dark:bg-zinc-100", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={resolved}
        alt={alt || caption || "Question diagram"}
        loading="lazy"
        onError={() => {
          if (svg && !useFallback) setUseFallback(true);
        }}
        className="mx-auto max-h-80 w-auto max-w-full object-contain"
      />
      {caption && <figcaption className="mt-2 text-xs text-zinc-600">{caption}</figcaption>}
    </figure>
  );
}

export function QuestionImages({
  images,
  placement,
}: {
  images: QuestionImage[];
  placement?: "above_stem" | "below_stem";
}) {
  const list = placement
    ? images.filter((img) =>
        placement === "above_stem" ? img.placement === "above_stem" : img.placement !== "above_stem",
      )
    : images;
  if (!list.length) return null;
  return (
    <div className="space-y-2">
      {list.map((img, i) => (
        <MediaFigure
          key={img.id ?? `${img.src}-${i}`}
          src={img.src}
          svg={img.svg}
          caption={img.caption}
          alt={img.caption || "Question figure"}
        />
      ))}
    </div>
  );
}

export function SolutionFigures({ figures }: { figures: SolutionFigure[] }) {
  if (!figures.length) return null;
  return (
    <div className="mt-3 space-y-2">
      {figures.map((fig, i) => (
        <MediaFigure
          key={`${fig.src}-${i}`}
          src={fig.src}
          svg={fig.svg}
          alt={`Solution diagram ${i + 1}`}
        />
      ))}
    </div>
  );
}

function highlightBlankInText(text: string, blankNumber?: number | null): string {
  if (!blankNumber || blankNumber <= 0) return text;
  // Highlight patterns like "(1) ____", "(1) ___", or standalone "(1)" in fill-in-the-blank passages
  const pattern = new RegExp(`(\\(${blankNumber}\\)(?:\\s*_+)?|_+(?:\\s*\\(${blankNumber}\\)))`, "g");
  return text.replace(pattern, "<mark>$1</mark>");
}

/**
 * Shared group stimulus: instruction, passage, word box, table, and image.
 * Respects `group.layout` ordering when provided by the IBA dataset.
 */
export function GroupStimulus({
  group,
  hideInstruction = false,
  fullPassage = false,
  embedded = false,
  activeBlankNumber = null,
  className,
}: {
  group: QuestionGroup;
  hideInstruction?: boolean;
  /** When true (section-wise paper view), passages render at full natural height instead of a 320px scroll box. */
  fullPassage?: boolean;
  /** When true, omits the outer card border on the passage so it doesn't double-nest inside a parent card. */
  embedded?: boolean;
  /** Optional question number whose blank marker (e.g. "(1) ____") is highlighted inside the passage. */
  activeBlankNumber?: number | null;
  className?: string;
}) {
  const hasInstruction = !hideInstruction && !!group.instruction?.trim();
  const hasPassage = !!group.passage?.trim();
  const hasWordBox = !!group.wordBox?.length;
  const hasTable = !!group.table;
  const hasImage = !!group.image;

  if (!hasInstruction && !hasPassage && !hasWordBox && !hasTable && !hasImage) return null;

  const defaultOrder = ["instruction", "passage", "box", "table", "image"];
  const rawOrder = Array.isArray(group.layout) && group.layout.length > 0 ? group.layout : defaultOrder;
  // Append any present slots not explicitly listed in group.layout so nothing is ever dropped.
  const orderedSlots = [...rawOrder];
  for (const slot of defaultOrder) {
    if (!orderedSlots.includes(slot)) orderedSlots.push(slot);
  }

  return (
    <div className={cn("space-y-3", className)}>
      {orderedSlots.map((slot) => {
        if (slot === "instruction" && hasInstruction) {
          return (
            <div
              key="instruction"
              className={cn(
                "text-sm leading-relaxed text-foreground/90",
                embedded
                  ? "rounded-lg bg-surface-2/60 p-3"
                  : "rounded-xl border border-border bg-surface-2/60 p-3.5",
              )}
            >
              <RichMathText as="div" text={group.instruction!} />
            </div>
          );
        }
        if (slot === "passage" && hasPassage) {
          const passageText = highlightBlankInText(group.passage!, activeBlankNumber);
          return (
            <div
              key="passage"
              className={cn(
                "text-[15px] leading-relaxed text-foreground/95",
                embedded
                  ? "pt-1"
                  : "rounded-xl border border-border bg-surface p-4 sm:p-5",
                !fullPassage && !embedded && "max-h-80 overflow-y-auto",
              )}
            >
              <RichMathText as="div" text={passageText} />
            </div>
          );
        }
        if ((slot === "box" || slot === "word_box") && hasWordBox) {
          return <WordBox key="box" words={group.wordBox!} />;
        }
        if (slot === "table" && hasTable) {
          return <DataTable key="table" data={group.table!} caption={group.label || "Shared table"} />;
        }
        if (slot === "image" && hasImage) {
          return <MediaFigure key="image" src={group.image!} alt={group.label || "Group figure"} />;
        }
        return null;
      })}
    </div>
  );
}

/**
 * Detects whether a `free_response` question belongs to the 61 group-shared A–E items
 * (e.g. Data Sufficiency or word-box choice questions where options A–E are defined in the group instruction).
 */
export function isAeChoiceFreeResponse(question: Question, group?: QuestionGroup | null): boolean {
  if (question.answerType !== "free_response" || question.options.length > 0) return false;
  if (question.questionFormat === "data_sufficiency") return true;
  const text = `${group?.instruction ?? ""}\n${question.stem}`;
  return /\b[A-E]\s*[.)]\s+/.test(text) && /\bA\b/.test(text) && /\bE\b/.test(text);
}
