import type { PracticeResult, Solution } from "@/types/api";

/**
 * Verdict of the student's latest answer, for display. A check in this visit gives it directly
 * (`lastVerdict`). After a reload only the first, recorded outcome comes back from the server, so
 * for choice questions it is worked out from the saved selection and the loaded solution; that
 * way "Correct!" and the "your first outcome counts" note match what the student saw before.
 */
export function latestVerdict(entry: {
  selectedOptions: string[];
  result: PracticeResult | null;
  lastVerdict?: PracticeResult | null;
  solution?: Solution | null;
}): PracticeResult | null {
  if (entry.lastVerdict) return entry.lastVerdict;
  const correct = entry.solution?.correctOptions ?? [];
  if (entry.result === null || correct.length === 0 || entry.selectedOptions.length === 0) {
    return null;
  }
  const picked = new Set(entry.selectedOptions);
  const same = picked.size === correct.length && correct.every((o) => picked.has(o));
  return same ? "correct" : "wrong";
}
