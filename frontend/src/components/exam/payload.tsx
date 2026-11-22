/**
 * Server-side builders that turn a test into serializable props with pre-rendered
 * question text (KaTeX on the server), for the client exam runner and review screens.
 */
import type { ReactNode } from "react";
import { MathText } from "@/components/shared/math-text";
import { getPaper, listTopics } from "@/lib/api/content";
import type { AiContext } from "@/lib/api/ai";
import type { TestDef } from "@/lib/api/tests";
import { l } from "@/lib/localize";
import type { OptionLabel, Paper, QuestionType } from "@/types/content";

export type LNode = { en: ReactNode; bn?: ReactNode };

export interface RunnerQuestion {
  id: string;
  number: number;
  label?: string;
  sectionId: string;
  groupId: string;
  type: QuestionType;
  stem: ReactNode;
  options: { label: OptionLabel; node: ReactNode }[];
  scored: boolean;
  marks: number;
  accepted: string[];
  topicId: string | null;
  topicName: string;
}

export interface RunnerGroup {
  id: string;
  instruction?: ReactNode;
  passage?: ReactNode;
  note?: string;
}

export interface RunnerPayload {
  test: { id: string; kind: TestDef["kind"]; title: string; subtitle: string; durationMin: number; marking: TestDef["marking"]; access: TestDef["access"]; paperId?: string };
  sections: { id: string; name: string; questionIds: string[] }[];
  groups: Record<string, RunnerGroup>;
  questions: RunnerQuestion[];
}

export interface ReviewQuestion extends RunnerQuestion {
  status: "ok" | "defective" | "multipleValid";
  statusReason?: LNode;
  explanation?: LNode;
  trick?: LNode;
  trap?: LNode;
  paperTitle: string;
  sectionName: string;
  /** Plain-text context for Ask AI. Always English, so cached answers are shared across UI languages. */
  ai: AiContext;
}

const node = (v?: { en: string; bn?: string } | null): LNode | undefined =>
  v ? { en: <MathText text={v.en} />, ...(v.bn ? { bn: <MathText text={v.bn} /> } : {}) } : undefined;

async function loadPapers(ids: string[]) {
  const map = new Map<string, Paper>();
  for (const pid of new Set(ids.map((id) => id.split(":")[0]))) {
    const p = await getPaper(pid);
    if (p) map.set(pid, p);
  }
  return map;
}

export async function buildRunnerPayload(test: TestDef, locale: string): Promise<RunnerPayload> {
  const papers = await loadPapers(test.questionIds);
  const topics = new Map((await listTopics()).map((t) => [t.id, l(t.name, locale)]));
  const sections: RunnerPayload["sections"] = [];
  const groups: Record<string, RunnerGroup> = {};
  const questions: RunnerQuestion[] = [];

  for (const qid of test.questionIds) {
    const paper = papers.get(qid.split(":")[0]);
    const q = paper?.questions[qid];
    if (!paper || !q) continue;
    const group = paper.groups[q.groupId];
    const sec = paper.sectionsFull.find((s) => s.id === q.sectionId)!;
    const sectionKey = test.kind === "topic" ? "topic" : sec.id;
    let bucket = sections.find((s) => s.id === sectionKey);
    if (!bucket) {
      bucket = { id: sectionKey, name: test.kind === "topic" ? l(test.title, locale) : l(sec.name, locale), questionIds: [] };
      sections.push(bucket);
    }
    bucket.questionIds.push(q.id);
    if (!groups[group.id]) {
      groups[group.id] = {
        id: group.id,
        instruction: group.instruction ? <MathText text={group.instruction} /> : undefined,
        passage: group.stimulus.passage ? <MathText as="div" text={group.stimulus.passage} /> : undefined,
        note: group.note ? l(group.note, locale) : undefined,
      };
    }
    const opts = q.options.length ? q.options : group.sharedOptions ?? [];
    questions.push({
      id: q.id,
      number: q.number,
      label: q.label,
      sectionId: sectionKey,
      groupId: group.id,
      type: q.type,
      stem: <MathText text={q.stem} />,
      options: opts.map((o) => ({ label: o.label, node: <MathText text={o.text} /> })),
      scored: q.scored,
      marks: q.marks,
      accepted: q.acceptedAnswers,
      topicId: q.topicId,
      topicName: (q.topicId && topics.get(q.topicId)) || "",
    });
  }

  return {
    test: {
      id: test.id,
      kind: test.kind,
      title: l(test.title, locale),
      subtitle: test.subtitle ? l(test.subtitle, locale) : "",
      durationMin: test.durationMin,
      marking: test.marking,
      access: test.access,
      ...(test.paperId ? { paperId: test.paperId } : {}),
    },
    sections,
    groups,
    questions,
  };
}

export interface PracticePayload {
  test: RunnerPayload["test"];
  sections: RunnerPayload["sections"];
  groups: Record<string, RunnerGroup>;
  questions: ReviewQuestion[];
}

/** Untimed practice needs solutions up front, so it builds on the review questions. */
export async function buildPracticePayload(test: TestDef, locale: string): Promise<PracticePayload> {
  const runner = await buildRunnerPayload(test, locale);
  const { questions } = await buildReviewQuestions(test.questionIds, locale);
  // Keep the runner's section buckets (topic tests group everything under one).
  const sectionOf = new Map(runner.questions.map((q) => [q.id, q.sectionId]));
  return {
    test: runner.test,
    sections: runner.sections,
    groups: runner.groups,
    questions: questions.map((q) => ({ ...q, sectionId: sectionOf.get(q.id) ?? q.sectionId })),
  };
}

export async function buildReviewQuestions(questionIds: string[], locale: string): Promise<{ questions: ReviewQuestion[]; groups: Record<string, RunnerGroup> }> {
  const papers = await loadPapers(questionIds);
  const fake: TestDef = { id: "review", kind: "paper", title: { en: "" }, durationMin: 0, marking: { correct: 1, wrong: 0, blank: 0 }, access: "free", questionIds };
  const base = await buildRunnerPayload(fake, locale);
  const questions = base.questions.map((rq) => {
    const paper = papers.get(rq.id.split(":")[0])!;
    const q = paper.questions[rq.id];
    const sec = paper.sectionsFull.find((s) => s.id === q.sectionId);
    const group = paper.groups[q.groupId];
    const ai: AiContext = {
      questionId: q.id,
      paperTitle: paper.title.en,
      sectionName: sec?.name.en ?? "",
      type: q.type,
      instruction: group.instruction,
      passage: group.stimulus.passage,
      stem: q.stem,
      options: (q.options.length ? q.options : group.sharedOptions ?? []).map((o) => ({ label: o.label, text: o.text })),
      accepted: q.acceptedAnswers,
      status: q.status,
      statusReason: q.statusReason?.en ?? null,
      explanation: q.solution.explanation?.en ?? null,
      trick: q.solution.trick?.en ?? null,
      trap: q.solution.trap?.en ?? null,
    };
    return {
      ...rq,
      sectionId: q.sectionId,
      status: q.status,
      statusReason: node(q.statusReason),
      explanation: node(q.solution.explanation),
      trick: node(q.solution.trick),
      trap: node(q.solution.trap),
      paperTitle: l(paper.title, locale),
      sectionName: sec ? l(sec.name, locale) : "",
      ai,
    };
  });
  return { questions, groups: base.groups };
}
