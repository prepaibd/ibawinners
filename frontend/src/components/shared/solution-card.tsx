"use client";
import { Lightbulb, Sparkles } from "lucide-react";
import { useLocale } from "next-intl";
import { useState } from "react";
import type { GroupSolution, Solution } from "@/types/api";
import { cn } from "@/lib/utils";
import { SolutionFigures } from "./question-stimulus";
import { RichMathText } from "./rich-math-text";

export function SolutionCard({
  solution,
  groupSolution,
  className,
}: {
  solution: Solution | null;
  groupSolution?: GroupSolution | null;
  className?: string;
}) {
  const locale = useLocale();
  const [lang, setLang] = useState<"en" | "bn">(locale === "bn" ? "bn" : "en");

  if (!solution && !groupSolution) return null;

  const hasBn = Boolean(solution?.bnMix?.trim() || groupSolution?.bnMix?.trim());
  const activeLang = hasBn ? lang : "en";

  const explanationText =
    activeLang === "bn"
      ? solution?.bnMix?.trim() || solution?.en?.trim() || ""
      : solution?.en?.trim() || solution?.bnMix?.trim() || "";

  const shortcutText =
    activeLang === "bn"
      ? solution?.shortcutBnMix?.trim() || solution?.shortcutEn?.trim() || ""
      : solution?.shortcutEn?.trim() || solution?.shortcutBnMix?.trim() || "";

  const groupSolText =
    activeLang === "bn"
      ? groupSolution?.bnMix?.trim() || groupSolution?.en?.trim() || ""
      : groupSolution?.en?.trim() || groupSolution?.bnMix?.trim() || "";

  const answerSummary =
    solution && solution.correctOptions.length > 0
      ? solution.correctOptions.join(", ")
      : solution?.answerText?.trim() || null;

  return (
    <div className={cn("rounded-xl border border-border bg-surface-2/40 p-4 sm:p-5", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-primary">Solution</span>
          {answerSummary && (
            <span className="rounded-md bg-success-tint px-2 py-0.5 text-xs font-bold text-success">
              Answer: {answerSummary}
            </span>
          )}
        </div>
        {hasBn && (
          <div
            role="group"
            aria-label="Explanation language"
            className="inline-flex rounded-lg border border-border bg-surface p-0.5 text-xs font-semibold"
          >
            {(["en", "bn"] as const).map((code) => (
              <button
                key={code}
                type="button"
                aria-pressed={activeLang === code}
                onClick={() => setLang(code)}
                className={cn(
                  "rounded-md px-2.5 py-1 transition-colors",
                  activeLang === code
                    ? "bg-primary text-primary-foreground"
                    : "text-muted hover:text-foreground",
                )}
              >
                {code === "en" ? "English" : "বাংলা"}
              </button>
            ))}
          </div>
        )}
      </div>

      {groupSolText && (
        <div className="mt-3 rounded-lg border border-border/80 bg-surface p-3.5 text-sm leading-relaxed">
          <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-secondary">
            <Sparkles className="size-3.5" aria-hidden="true" />
            Shared setup
          </p>
          <RichMathText as="div" text={groupSolText} />
        </div>
      )}

      {explanationText && (
        <div className="mt-3 text-[15px] leading-relaxed text-foreground">
          <RichMathText as="div" text={explanationText} />
        </div>
      )}

      {shortcutText && (
        <div className="mt-3 flex gap-2.5 rounded-lg bg-secondary-tint p-3.5 text-sm leading-relaxed">
          <Lightbulb className="mt-0.5 size-4 shrink-0 text-secondary" aria-hidden="true" />
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-secondary">Quick shortcut</p>
            <RichMathText as="div" text={shortcutText} className="mt-0.5" />
          </div>
        </div>
      )}

      {solution && solution.figures.length > 0 && <SolutionFigures figures={solution.figures} />}
    </div>
  );
}
