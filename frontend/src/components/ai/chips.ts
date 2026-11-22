import type { AiChip, AiContext } from "@/lib/api/ai";
import type { OptionLabel } from "@/types/content";

export interface AskAiTarget {
  context: AiContext;
  /** "Question 12" etc. */
  title: string;
  chosen: OptionLabel | null;
}

/** Chips offered for a question. `why_wrong` only makes sense after a wrong pick. */
export function chipsFor(target: Pick<AskAiTarget, "context" | "chosen">): AiChip[] {
  const { accepted } = target.context;
  const wrong = !!target.chosen && accepted.length > 0 && !accepted.includes(target.chosen);
  return [...(wrong ? (["why_wrong"] as const) : []), "explain", "shortcut", "similar"];
}
