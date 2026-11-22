import { scoreAttempt, type ScoreQuestion } from "@/lib/scoring";
import type { AttemptRecord } from "@/lib/store/app-store";
import type { MarkingScheme, OptionLabel } from "@/types/content";

export interface DemoTest {
  testId: string;
  title: string;
  kind: AttemptRecord["kind"];
  durationMin: number;
  marking: MarkingScheme;
  questions: ScoreQuestion[];
}

const PLAN: { testId: string; acc: number; rate: number; daysAgo: number }[] = [
  { testId: "paper-iba-mba-2015-dec-s1", acc: 0.74, rate: 0.93, daysAgo: 4 },
  { testId: "topic-percent-profit", acc: 0.5, rate: 1, daysAgo: 3 },
  { testId: "paper-iba-mba-2015-dec-s2", acc: 0.58, rate: 0.87, daysAgo: 2 },
  { testId: "topic-networks-routes", acc: 0.6, rate: 1, daysAgo: 1 },
  { testId: "paper-iba-mba-2015-dec-s3", acc: 0.66, rate: 0.9, daysAgo: 0 },
];

function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Sample attempts so reviewers can see charts. Clearly flagged with demo: true. */
export function generateDemoAttempts(tests: DemoTest[]): Omit<AttemptRecord, "id">[] {
  const rand = rng(20151231);
  const out: Omit<AttemptRecord, "id">[] = [];
  for (const p of PLAN) {
    const test = tests.find((t) => t.testId === p.testId);
    if (!test) continue;
    const answers: Record<string, OptionLabel | null> = {};
    for (const q of test.questions) {
      if (!q.scored || rand() > p.rate) continue;
      const right = rand() < p.acc;
      const wrongs = (["A", "B", "C", "D", "E"] as OptionLabel[]).filter((l) => !q.accepted.includes(l));
      answers[q.id] = right ? (q.accepted[0] as OptionLabel) : wrongs[Math.floor(rand() * wrongs.length)];
    }
    const end = new Date();
    end.setDate(end.getDate() - p.daysAgo);
    end.setHours(19, 30, 0, 0);
    if (end > new Date()) end.setTime(Date.now() - 60_000);
    const used = Math.round(test.durationMin * 60 * (0.75 + rand() * 0.2));
    out.push({
      testId: test.testId,
      testTitle: test.title,
      kind: test.kind,
      startedAt: new Date(end.getTime() - used * 1000).toISOString(),
      submittedAt: end.toISOString(),
      timeUsedSec: used,
      answers,
      essays: {},
      flagged: [],
      score: scoreAttempt(test.questions, answers, test.marking),
      demo: true,
    });
  }
  return out.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
}
