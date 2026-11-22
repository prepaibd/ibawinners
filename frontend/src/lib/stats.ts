import type { AttemptRecord } from "@/lib/store/app-store";
import type { Tally } from "@/lib/scoring";

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function aggregate(attempts: AttemptRecord[]) {
  const perTopic: Record<string, Tally> = {};
  let correct = 0, wrong = 0, blank = 0;
  for (const a of attempts) {
    correct += a.score.correct;
    wrong += a.score.wrong;
    blank += a.score.blank;
    for (const [id, t] of Object.entries(a.score.perTopic)) {
      const acc = (perTopic[id] ??= { correct: 0, wrong: 0, blank: 0, score: 0, max: 0 });
      acc.correct += t.correct; acc.wrong += t.wrong; acc.blank += t.blank; acc.score += t.score; acc.max += t.max;
    }
  }
  const attempted = correct + wrong;
  return {
    tests: attempts.length,
    correct, wrong, blank, attempted,
    accuracy: attempted ? Math.round((correct / attempted) * 100) : 0,
    perTopic,
    streak: streak(attempts),
    activeDays: new Set(attempts.map((a) => dayKey(new Date(a.submittedAt)))),
  };
}

export function streak(attempts: AttemptRecord[]) {
  const days = new Set(attempts.map((a) => dayKey(new Date(a.submittedAt))));
  const d = new Date();
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
