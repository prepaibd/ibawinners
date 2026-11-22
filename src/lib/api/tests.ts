/**
 * Test definitions: what a student can sit. Built from papers and topics.
 *   paper-<paperId>            full paper
 *   paper-<paperId>-s<no>      one section
 *   topic-<topicId>            topic quiz across all papers
 * REST later: GET /tests, GET /tests/:id
 */
import { cache } from "react";
import type { Access, Localized, MarkingScheme, Paper, Program, Subject } from "@/types/content";
import { getPaper, listPapers, listTopics } from "./content";

export interface TestDef {
  id: string;
  kind: "paper" | "section" | "topic";
  title: Localized;
  subtitle?: Localized;
  program?: Program;
  paperId?: string;
  subject?: Subject;
  topicId?: string;
  durationMin: number;
  marking: MarkingScheme;
  access: Access;
  questionIds: string[];
}

const DEFAULT_MARKING: MarkingScheme = { correct: 1, wrong: -0.25, blank: 0 };

function sectionMinutes(paper: Paper, sectionId: string) {
  // Share of the paper's time in proportion to marks.
  const marksOf = (ids: string[]) => ids.reduce((sum, id) => sum + (paper.questions[id]?.marks ?? 1), 0);
  const all = paper.sectionsFull.flatMap((s) => s.groupIds.flatMap((g) => paper.groups[g].questionIds));
  const sec = paper.sectionsFull.find((s) => s.id === sectionId)!;
  const ids = sec.groupIds.flatMap((g) => paper.groups[g].questionIds);
  return Math.max(5, Math.round((paper.durationMin * marksOf(ids)) / marksOf(all)));
}

export const listTests = cache(async (): Promise<TestDef[]> => {
  const tests: TestDef[] = [];
  const summaries = await listPapers();
  const papers = (await Promise.all(summaries.map((p) => getPaper(p.id)))).filter((p): p is Paper => !!p);

  for (const paper of papers) {
    const ordered = paper.sectionsFull.flatMap((s) => s.groupIds.flatMap((g) => paper.groups[g].questionIds));
    tests.push({
      id: `paper-${paper.id}`,
      kind: "paper",
      title: paper.title,
      subtitle: { en: "Full paper", bn: "পূর্ণ প্রশ্নপত্র" },
      program: paper.program,
      paperId: paper.id,
      durationMin: paper.durationMin,
      marking: paper.marking,
      access: paper.access,
      questionIds: ordered,
    });
    for (const s of paper.sectionsFull) {
      tests.push({
        id: `paper-${paper.id}-s${s.no}`,
        kind: "section",
        title: paper.title,
        subtitle: s.name,
        program: paper.program,
        paperId: paper.id,
        subject: s.subject,
        durationMin: sectionMinutes(paper, s.id),
        marking: paper.marking,
        access: paper.access,
        questionIds: s.groupIds.flatMap((g) => paper.groups[g].questionIds),
      });
    }
  }

  for (const topic of await listTopics()) {
    if (topic.subject === "writing") continue;
    const ids = papers.flatMap((p) =>
      Object.values(p.questions)
        .filter((q) => q.topicId === topic.id && q.type !== "essay")
        .map((q) => q.id),
    );
    if (!ids.length) continue;
    tests.push({
      id: `topic-${topic.id}`,
      kind: "topic",
      title: topic.name,
      subtitle: { en: "Topic quiz", bn: "টপিক কুইজ" },
      subject: topic.subject,
      topicId: topic.id,
      durationMin: Math.max(3, Math.ceil(ids.length * 1.2)),
      marking: papers[0]?.marking ?? DEFAULT_MARKING,
      access: "free",
      questionIds: ids,
    });
  }
  return tests;
});

export async function getTest(id: string) {
  return (await listTests()).find((t) => t.id === id) ?? null;
}
