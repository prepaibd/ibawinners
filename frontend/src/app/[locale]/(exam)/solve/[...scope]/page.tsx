import type { Metadata } from "next";
import { Lock } from "lucide-react";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { PremiumRefreshRetry } from "@/components/auth/premium-refresh-retry";
import { PaperSectionRunner } from "@/components/exam/paper-section-runner";
import { PracticeRunner } from "@/components/exam/practice-runner";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { getExamDetail, listExams } from "@/lib/api/exams";
import { ApiError } from "@/lib/api/http";
import { getKeyTermDetail } from "@/lib/api/key-terms";
import {
  getQuestionDetail,
  getQuestionGroups,
  searchQuestions,
  type QuestionSearchParams,
} from "@/lib/api/questions";
import { getTaxonomyTree, getTopicDetail } from "@/lib/api/taxonomy";
import type {
  ExamDetail,
  Program,
  Question,
  QuestionGroup,
  QuestionTaxonomyMap,
  SectionDetail,
  TaxonomyTreeOut,
} from "@/types/api";

function buildQuestionTaxonomyMap(
  tree: TaxonomyTreeOut | null,
  questions: Question[],
): QuestionTaxonomyMap {
  const topics: Record<string, { name: string; slug: string }> = {};
  const subtopics: Record<string, { name: string; slug: string }> = {};
  if (!tree || questions.length === 0) return { topics, subtopics };

  const neededTopics = new Set(questions.map((q) => q.topicId));
  const neededSubtopics = new Set(questions.map((q) => q.subtopicId));

  for (const subject of tree.subjects) {
    for (const mod of subject.modules) {
      for (const topic of mod.topics) {
        if (neededTopics.has(topic.id)) {
          topics[topic.id] = { name: topic.name, slug: topic.slug };
        }
        for (const sub of topic.subtopics) {
          if (neededSubtopics.has(sub.id)) {
            subtopics[sub.id] = { name: sub.name, slug: sub.slug };
          }
        }
      }
    }
  }
  return { topics, subtopics };
}

/** Find a topic or subtopic in the taxonomy tree by slug (or id). */
function findTaxonomyNode(
  tree: TaxonomyTreeOut | null,
  kind: "topic" | "subtopic",
  ref: string,
): { id: string; name: string; slug: string } | null {
  if (!tree) return null;
  for (const subject of tree.subjects) {
    for (const mod of subject.modules) {
      for (const topic of mod.topics) {
        if (kind === "topic" && (topic.slug === ref || topic.id === ref)) {
          return { id: topic.id, name: topic.name, slug: topic.slug };
        }
        if (kind === "subtopic") {
          const sub = topic.subtopics.find((s) => s.slug === ref || s.id === ref);
          if (sub) return { id: sub.id, name: sub.name, slug: sub.slug };
        }
      }
    }
  }
  return null;
}

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Practice",
  robots: { index: false },
};

// A practice set larger than this is cut, with a "showing N of M" note (the API pages by 100).
const MAX_PRACTICE_QUESTIONS = 300;

/** Every matching question (up to MAX_PRACTICE_QUESTIONS) plus the true total. */
async function searchAll(
  params: QuestionSearchParams,
): Promise<{ items: Question[]; total: number }> {
  const items: Question[] = [];
  let total = 0;
  for (let offset = 0; offset < MAX_PRACTICE_QUESTIONS; offset += 100) {
    const page = await searchQuestions({ ...params, limit: 100, offset });
    total = page.total;
    items.push(...page.items);
    if (!page.hasMore) break;
  }
  return { items: items.slice(0, MAX_PRACTICE_QUESTIONS), total };
}

function countNote(shown: number, total: number): string {
  return shown < total ? ` · showing ${shown} of ${total}` : "";
}

/** Groups (passages, shared tables) and source-paper titles for questions from many papers. */
async function hydrateGroupsForQuestions(
  questions: Question[],
): Promise<{ groups: QuestionGroup[]; examTitles: Record<string, string> }> {
  if (questions.length === 0) return { groups: [], examTitles: {} };
  const groupIds = [...new Set(questions.map((q) => q.groupId))];
  const [groups, exams] = await Promise.all([
    getQuestionGroups(groupIds).catch(() => [] as QuestionGroup[]),
    listExams().catch(() => []),
  ]);
  const examTitles: Record<string, string> = {};
  for (const e of exams) examTitles[e.id] = e.title;
  return { groups, examTitles };
}

function PremiumPaperNotice({ exitHref }: { exitHref: string }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center p-6 text-center">
      <PremiumRefreshRetry />
      <Card className="w-full p-8">
        <Lock className="mx-auto size-10 text-warning" aria-hidden="true" />
        <h1 className="mt-4 text-xl font-bold">This is a Premium paper</h1>
        <p className="mt-2 text-sm text-muted">Upgrade to Premium to practise this paper.</p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href={exitHref} className={buttonVariants({ variant: "outline" })}>
            Go back
          </Link>
          <Link href="/pricing" className={buttonVariants()}>
            See plans
          </Link>
        </div>
      </Card>
    </div>
  );
}

function parseProgram(raw?: string): Program | undefined {
  return raw === "mba" || raw === "bba" ? raw : undefined;
}

function safeInternalReturnPath(raw?: string): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return null;
  if (raw.startsWith("/study") || raw.startsWith("/papers") || raw.startsWith("/saved")) {
    return raw;
  }
  return null;
}

export default async function SolveScopePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; scope: string[] }>;
  searchParams: Promise<{ program?: string; from?: string }>;
}) {
  const { locale, scope } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);

  if (!scope || scope.length < 2) notFound();
  const [kind, ...rest] = scope;
  const ref = decodeURIComponent(rest.join("/"));
  let scopeKey = `${kind}/${ref}`;

  let title = "Practice";
  let subtitle: string | undefined;
  let exitHref = "/practice";
  let questions: Question[] = [];
  let groups: QuestionGroup[] = [];
  let sourceByExamId: Record<string, string> | undefined;
  let paperScoped = false;
  let allPapers: { href: string; count: number } | undefined;
  let paperView: { exam: ExamDetail; sections: SectionDetail[]; initialSectionId?: string } | null =
    null;

  const taxonomyTreePromise = getTaxonomyTree().catch(() => null);

  try {
    if (kind === "paper") {
      // /solve/paper/{examSlug}/{topic|subtopic}/{slug}: one paper's questions for one topic/subtopic,
      // matching the counts shown in that paper's "Paper breakdown & topic analytics".
      const [examRef, subKind, nodeRef] = rest.map((s) => decodeURIComponent(s));
      if (rest.length !== 3 || (subKind !== "topic" && subKind !== "subtopic")) notFound();
      exitHref = `/papers/${examRef}`;
      const [exam, tree] = await Promise.all([getExamDetail(examRef), taxonomyTreePromise]);
      exitHref = `/papers/${exam.slug}`;
      const node = findTaxonomyNode(tree, subKind, nodeRef);
      if (!node) notFound();
      questions = exam.questions
        .filter((q) => (subKind === "topic" ? q.topicId === node.id : q.subtopicId === node.id))
        .sort((a, b) => a.order - b.order);
      if (questions.length === 0) notFound();
      const neededGroups = new Set(questions.map((q) => q.groupId));
      groups = exam.groups.filter((g) => neededGroups.has(g.id));
      title = `${node.name} · ${exam.title}`;
      subtitle = subKind === "topic" ? "Topic practice · this paper" : "Subtopic practice · this paper";
      paperScoped = true;
      const all = await searchQuestions(
        subKind === "topic"
          ? { topic: node.slug, includeSecondary: false, limit: 1 }
          : { subtopic: node.slug, limit: 1 },
      ).catch(() => null);
      if (all && all.total > questions.length) {
        allPapers = { href: `/solve/${subKind}/${node.slug}`, count: all.total };
      }
    } else if (kind === "exam") {
      const exam = await getExamDetail(ref);
      exitHref = `/papers/${exam.slug}`;
      paperView = { exam, sections: exam.sectionsDetail };
    } else if (kind === "section") {
      const page = await searchQuestions({ section: ref, limit: 1 });
      if (page.items.length === 0) notFound();
      const exam = await getExamDetail(page.items[0].examId);
      const sec = exam.sectionsDetail.find(
        (s) => s.slug === ref || s.id === ref || s.id === page.items[0].sectionId,
      );
      if (!sec) notFound();
      exitHref = `/papers/${exam.slug}`;
      paperView = { exam, sections: [sec], initialSectionId: sec.id };
    } else if (kind === "topic") {
      const segs = rest.map((s) => decodeURIComponent(s));
      const pathProgram = segs.length === 2 ? parseProgram(segs[1]) : undefined;
      if (segs.length > 2 || (segs.length === 2 && !pathProgram)) notFound();
      const topicRef = segs[0];
      const program = pathProgram ?? parseProgram(sp.program);
      scopeKey = program ? `topic/${topicRef}/${program}` : `topic/${topicRef}`;
      const [topic, page] = await Promise.all([
        getTopicDetail(topicRef, program),
        searchAll({ topic: topicRef, includeSecondary: false, program }),
      ]);
      if (page.items.length === 0) notFound();
      title = program ? `${topic.name} (${program.toUpperCase()})` : topic.name;
      subtitle = `${program ? `${program.toUpperCase()} papers` : "All papers"} · previous years questions${countNote(page.items.length, page.total)}`;
      exitHref = program ? `/study/${topic.slug}?program=${program}` : `/study/${topic.slug}`;
      questions = page.items;
      ({ groups, examTitles: sourceByExamId } = await hydrateGroupsForQuestions(questions));
    } else if (kind === "subtopic") {
      const segs = rest.map((s) => decodeURIComponent(s));
      const pathProgram = segs.length === 2 ? parseProgram(segs[1]) : undefined;
      if (segs.length > 2 || (segs.length === 2 && !pathProgram)) notFound();
      const subtopicRef = segs[0];
      const program = pathProgram ?? parseProgram(sp.program);
      scopeKey = program ? `subtopic/${subtopicRef}/${program}` : `subtopic/${subtopicRef}`;
      const [page, tree] = await Promise.all([
        searchAll({ subtopic: subtopicRef, program }),
        taxonomyTreePromise,
      ]);
      if (page.items.length === 0) notFound();
      const node = findTaxonomyNode(tree, "subtopic", subtopicRef);
      const baseTitle =
        node?.name ?? subtopicRef.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
      title = program ? `${baseTitle} (${program.toUpperCase()})` : baseTitle;
      subtitle = `${program ? `${program.toUpperCase()} papers` : "All papers"} · subtopic questions${countNote(page.items.length, page.total)}`;
      const parentTopicSlug = tree
        ? buildQuestionTaxonomyMap(tree, page.items.slice(0, 1)).topics[page.items[0].topicId]?.slug
        : undefined;
      exitHref = parentTopicSlug
        ? `/study/${parentTopicSlug}${program ? `?program=${program}` : ""}`
        : "/study";
      questions = page.items;
      ({ groups, examTitles: sourceByExamId } = await hydrateGroupsForQuestions(questions));
    } else if (kind === "key-term") {
      const kt = await getKeyTermDetail(ref);
      title = `Vocabulary: ${kt.term}`;
      subtitle = `${kt.questionCount} linked questions`;
      exitHref = `/study/vocabulary/${encodeURIComponent(kt.normalizedTerm)}`;
      questions = kt.questions;
      ({ groups, examTitles: sourceByExamId } = await hydrateGroupsForQuestions(questions));
    } else if (kind === "question") {
      const detail = await getQuestionDetail(ref);
      const customReturn = safeInternalReturnPath(sp.from);
      title = customReturn ? detail.exam.title : `Saved question · ${detail.exam.title}`;
      subtitle = detail.sectionLabel ?? undefined;
      exitHref = customReturn ?? "/saved";
      questions = [detail];
      groups = [detail.group];
    } else {
      notFound();
    }
  } catch (err) {
    if (err instanceof ApiError && err.code === "premium_required") {
      return <PremiumPaperNotice exitHref={exitHref} />;
    }
    // Only a missing paper/topic/question is a 404. notFound() itself throws a special error, and
    // server or network failures should reach the error boundary instead of posing as "not found".
    if (err instanceof ApiError && (err.status === 404 || err.status === 422)) notFound();
    throw err;
  }

  const taxonomyTree = await taxonomyTreePromise;

  if (paperView) {
    const taxonomyMeta = buildQuestionTaxonomyMap(taxonomyTree, paperView.exam.questions);
    return (
      <PaperSectionRunner
        scopeKey={scopeKey}
        exam={paperView.exam}
        sections={paperView.sections}
        exitHref={exitHref}
        initialSectionId={paperView.initialSectionId}
        taxonomyMeta={taxonomyMeta}
      />
    );
  }

  const taxonomyMeta = buildQuestionTaxonomyMap(taxonomyTree, questions);

  return (
    <PracticeRunner
      scopeKey={scopeKey}
      title={title}
      subtitle={subtitle}
      exitHref={exitHref}
      questions={questions}
      groups={groups}
      taxonomyMeta={taxonomyMeta}
      sourceByExamId={sourceByExamId}
      paperScoped={paperScoped}
      allPapersHref={allPapers?.href}
      allPapersCount={allPapers?.count}
    />
  );
}
