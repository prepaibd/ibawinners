/**
 * Content API: past papers, questions, topics, concepts.
 * Mock mode reads content/generated (built by `npm run content`); API mode calls the REST endpoints.
 *
 *   GET /papers                 -> PaperSummary[]
 *   GET /papers/:id             -> Paper
 *   GET /topics                 -> Topic[]
 *   GET /concepts               -> Concept[]
 */
import { cache } from "react";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Concept, Paper, PaperSummary, Program, Question, QuestionGroup, Topic } from "@/types/content";
import { apiGet, USE_MOCK } from "./client";

const GENERATED = path.join(process.cwd(), "content", "generated");

async function readGenerated<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(path.join(GENERATED, file), "utf8")) as T;
}

export const listPapers = cache(async (program?: Program): Promise<PaperSummary[]> => {
  const all = USE_MOCK
    ? await readGenerated<PaperSummary[]>("index.json")
    : await apiGet<PaperSummary[]>(`/papers${program ? `?program=${program}` : ""}`);
  return program ? all.filter((p) => p.program === program) : all;
});

export const getPaper = cache(async (id: string): Promise<Paper | null> => {
  if (!/^[a-z0-9-]+$/.test(id)) return null;
  try {
    return USE_MOCK ? await readGenerated<Paper>(`papers/${id}.json`) : await apiGet<Paper>(`/papers/${id}`);
  } catch {
    return null;
  }
});

export const listTopics = cache(async (): Promise<Topic[]> =>
  USE_MOCK ? readGenerated<Topic[]>("topics.json") : apiGet<Topic[]>("/topics"),
);

export const listConcepts = cache(async (): Promise<Concept[]> =>
  USE_MOCK ? readGenerated<Concept[]>("concepts.json") : apiGet<Concept[]>("/concepts"),
);

/** A question together with the group it belongs to (passage, instruction, shared options). */
export interface QuestionWithContext {
  question: Question;
  group: QuestionGroup;
  paper: Pick<Paper, "id" | "title" | "program" | "year" | "month">;
  sectionName: Paper["sectionsFull"][number]["name"];
}

export async function getQuestionsWithContext(questionIds: string[]): Promise<QuestionWithContext[]> {
  const out: QuestionWithContext[] = [];
  for (const qid of questionIds) {
    const paper = await getPaper(qid.split(":")[0]);
    const question = paper?.questions[qid];
    if (!paper || !question) continue;
    const section = paper.sectionsFull.find((s) => s.id === question.sectionId);
    out.push({
      question,
      group: paper.groups[question.groupId],
      paper: { id: paper.id, title: paper.title, program: paper.program, year: paper.year, month: paper.month },
      sectionName: section?.name ?? { en: "" },
    });
  }
  return out;
}

export interface StudyNote {
  summary: { en: string; bn?: string };
  points: { en: string; bn?: string }[];
  tip?: { en: string; bn?: string };
}

/** GET /study/notes -> Record<conceptId, StudyNote> */
export const getStudyNotes = cache(async (): Promise<Record<string, StudyNote>> => {
  if (!USE_MOCK) return apiGet<Record<string, StudyNote>>("/study/notes");
  const raw = JSON.parse(await readFile(path.join(process.cwd(), "content", "study-notes.json"), "utf8"));
  return raw.notes;
});

/** Concept ids used by a topic's questions, most frequent first. */
export async function getTopicConcepts(topicId: string): Promise<{ conceptIds: string[]; questionIds: string[] }> {
  const counts = new Map<string, number>();
  const questionIds: string[] = [];
  for (const s of await listPapers()) {
    const p = await getPaper(s.id);
    for (const q of Object.values(p?.questions ?? {})) {
      if (q.topicId !== topicId) continue;
      questionIds.push(q.id);
      q.conceptIds.forEach((c) => counts.set(c, (counts.get(c) ?? 0) + 1));
    }
  }
  return { conceptIds: [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c), questionIds };
}
