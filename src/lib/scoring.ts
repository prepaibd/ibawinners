import type { MarkingScheme, OptionLabel } from "@/types/content";

export interface ScoreQuestion {
  id: string;
  sectionId: string;
  topicId: string | null;
  scored: boolean;
  marks: number;
  accepted: string[];
}

export interface Tally {
  correct: number;
  wrong: number;
  blank: number;
  score: number;
  max: number;
}

export interface ScoreSummary extends Tally {
  perSection: Record<string, Tally>;
  perTopic: Record<string, Tally>;
}

const empty = (): Tally => ({ correct: 0, wrong: 0, blank: 0, score: 0, max: 0 });
const round = (n: number) => Math.round(n * 100) / 100;

/** Client-side scoring for the mock phase; the API will score server-side later. */
export function scoreAttempt(
  questions: ScoreQuestion[],
  answers: Record<string, OptionLabel | null | undefined>,
  marking: MarkingScheme,
): ScoreSummary {
  const total = empty();
  const perSection: Record<string, Tally> = {};
  const perTopic: Record<string, Tally> = {};

  for (const q of questions) {
    if (!q.scored) continue;
    const buckets = [total, (perSection[q.sectionId] ??= empty())];
    if (q.topicId) buckets.push((perTopic[q.topicId] ??= empty()));
    const a = answers[q.id];
    const kind = !a ? "blank" : q.accepted.includes(a) ? "correct" : "wrong";
    const pts = kind === "correct" ? marking.correct * q.marks : kind === "wrong" ? marking.wrong * q.marks : marking.blank;
    for (const b of buckets) {
      b[kind]++;
      b.score += pts;
      b.max += marking.correct * q.marks;
    }
  }
  for (const t of [total, ...Object.values(perSection), ...Object.values(perTopic)]) t.score = round(t.score);
  return { ...total, perSection, perTopic };
}

export const accuracy = (t: Pick<Tally, "correct" | "wrong">) => {
  const attempted = t.correct + t.wrong;
  return attempted ? Math.round((t.correct / attempted) * 100) : 0;
};
