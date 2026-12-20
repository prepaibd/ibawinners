"use client";
import {
  AlertTriangle,
  CheckCircle2,
  Flag,
  HelpCircle,
  MinusCircle,
  Sparkles,
  XCircle,
} from "lucide-react";
import { BookmarkButton } from "@/components/shared/bookmark-button";
import { DataTable, GroupStimulus, QuestionImages } from "@/components/shared/question-stimulus";
import { RichMathText } from "@/components/shared/rich-math-text";
import { SolutionCard } from "@/components/shared/solution-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { fmtScore } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AttemptReviewItem, ReviewGroup } from "@/types/api";

export function ReviewCard({
  index,
  label,
  item,
  group,
  groupContinued = false,
  onAskAi,
  onReport,
}: {
  index: number;
  /** Display label from the results page (e.g. "12" or "W1" for writing). */
  label?: string;
  item: AttemptReviewItem;
  group: ReviewGroup | null;
  /** Same passage as the card above: don't repeat the passage, just say so. */
  groupContinued?: boolean;
  onAskAi: () => void;
  onReport: () => void;
}) {
  const { question: q, answer, solution, groupSolution } = item;
  const emptyStem = !q.stem.trim();

  const badgeTone =
    answer.outcome === "correct" ? "success" : answer.outcome === "wrong" ? "accent" : "neutral";

  const OutcomeIcon =
    answer.outcome === "correct"
      ? CheckCircle2
      : answer.outcome === "wrong"
        ? XCircle
        : answer.outcome === "blank"
          ? MinusCircle
          : HelpCircle;

  const outcomeLabel =
    answer.outcome === "correct"
      ? `Correct (+${fmtScore(answer.marksAwarded)})`
      : answer.outcome === "wrong"
        ? `Wrong (${fmtScore(answer.marksAwarded)})`
        : answer.outcome === "blank"
          ? "Blank (0)"
          : "Unscored";

  const correctSet = new Set(solution?.correctOptions ?? []);
  const selectedSet = new Set(answer.selectedOptions);

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-bold text-muted tabular">
            {label?.startsWith("W") ? label : `Q${label ?? q.number ?? index + 1}`}
          </span>
          <Badge tone={badgeTone}>
            <OutcomeIcon className="size-3.5" aria-hidden="true" />
            {outcomeLabel}
          </Badge>
          {answer.isFlagged && (
            <Badge tone="accent">
              <Flag className="size-3" aria-hidden="true" /> Flagged
            </Badge>
          )}
          {q.status === "question_error" && (
            <Badge tone="accent">
              <AlertTriangle className="size-3" aria-hidden="true" /> Question error
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2">
          <BookmarkButton itemType="question" itemId={q.id} compact />
          <Button variant="outline" size="sm" onClick={onAskAi}>
            <Sparkles className="size-4 text-primary" aria-hidden="true" /> Ask AI
          </Button>
          <Button variant="ghost" size="sm" onClick={onReport}>
            Report
          </Button>
        </div>
      </div>

      {group && !groupContinued && (
        <GroupStimulus group={group} hideInstruction={emptyStem} className="mt-4" />
      )}
      {/* Standalone questions sit in a material-less group too: only mention a shared passage
          when there is a passage, word box, table or image to share. */}
      {group &&
        groupContinued &&
        (group.passage?.trim() || group.wordBox?.length || group.table || group.image) && (
          <p className="mt-3 text-xs italic text-muted">
            Uses the same passage as the question above.
          </p>
        )}

      <div className="mt-4">
        <QuestionImages images={q.images} placement="above_stem" />
        {emptyStem ? (
          group?.instruction ? (
            <RichMathText
              as="div"
              text={group.instruction}
              className="text-[15px] leading-relaxed"
            />
          ) : null
        ) : (
          <RichMathText as="div" text={q.stem} className="text-[15px] leading-relaxed" />
        )}
        {q.table && <DataTable data={q.table} className="mt-3" />}
        <QuestionImages images={q.images} placement="below_stem" />
      </div>

      {/* Options review */}
      {q.options.length > 0 && (
        <ul className="mt-4 space-y-2">
          {q.options.map((opt) => {
            const isCorrect = correctSet.has(opt.label);
            const isPicked = selectedSet.has(opt.label);
            return (
              <li
                key={opt.label}
                className={cn(
                  "flex items-start gap-3 rounded-xl border px-3.5 py-2.5 text-sm",
                  isCorrect
                    ? "border-success bg-success-tint/60 font-medium"
                    : isPicked
                      ? "border-error bg-error-tint/60"
                      : "border-border bg-surface",
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border text-xs font-bold",
                    isCorrect
                      ? "border-success bg-success text-white"
                      : isPicked
                        ? "border-error bg-error text-white"
                        : "border-border text-muted",
                  )}
                >
                  {opt.label}
                </span>
                <div className="min-w-0 flex-1">
                  <RichMathText text={opt.text || ""} />
                </div>
                {isCorrect && (
                  <span className="shrink-0 text-xs font-semibold text-success">Correct</span>
                )}
                {!isCorrect && isPicked && (
                  <span className="shrink-0 text-xs font-semibold text-error">Your pick</span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {/* Free response / Essay answer summary */}
      {q.options.length === 0 && (
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <div className="rounded-xl border border-border bg-surface-2/50 p-3 text-sm">
            <p className="text-xs font-semibold text-muted">Your answer</p>
            <p className="mt-1 whitespace-pre-line font-medium">
              {answer.selectedOptions.length > 0
                ? answer.selectedOptions.join(", ")
                : answer.answerText?.trim() || "— (Left blank)"}
            </p>
          </div>
          {solution?.answerText && (
            <div className="rounded-xl border border-success/40 bg-success-tint/40 p-3 text-sm">
              <p className="text-xs font-semibold text-success">Official answer</p>
              <p className="mt-1 font-bold text-success">{solution.answerText}</p>
            </div>
          )}
        </div>
      )}

      <SolutionCard solution={solution} groupSolution={groupSolution} className="mt-4" />
    </Card>
  );
}
