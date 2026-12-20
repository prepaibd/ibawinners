import type { AiChip } from "@/lib/api/ai";
import type { AnswerType } from "@/types/api";

export interface AskAiTarget {
  /** Canonical question UUID or slug (context is loaded from PostgreSQL on the server). */
  questionId: string;
  /** Short header label e.g. "Question 12". */
  title: string;
  /** Student's chosen answer (e.g. "A", "A,C", or free-response text), if any. */
  chosen: string | null;
  /** Whether the student's chosen answer is known to be wrong (enables the `why_wrong` chip). */
  canExplainWrong?: boolean;
  /** Answer type of the question, used to avoid irrelevant quick chips (e.g. shortcut on essays). */
  answerType?: AnswerType;
}

/** Chips offered inside the AI drawer. `why_wrong` is only offered when the student answered wrong. */
export function chipsFor(
  target: Pick<AskAiTarget, "chosen" | "canExplainWrong" | "answerType">,
): AiChip[] {
  if (target.answerType === "open_ended") {
    return ["explain", "similar"];
  }
  const showWhyWrong = Boolean(target.chosen && target.canExplainWrong);
  return [...(showWhyWrong ? (["why_wrong"] as const) : []), "explain", "shortcut", "similar"];
}
