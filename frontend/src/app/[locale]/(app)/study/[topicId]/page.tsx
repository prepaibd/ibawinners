import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import type { TopicExamMeta } from "@/components/study/topic-questions-list";
import { TopicWorkspace, type TopicTabKey } from "@/components/study/topic-workspace";
import { Link } from "@/i18n/navigation";
import { getExamDetail, listExams } from "@/lib/api/exams";
import { ApiError } from "@/lib/api/http";
import { getQuestionGroups, searchQuestions } from "@/lib/api/questions";
import { getTopicDetail, listSubjects, listTopics } from "@/lib/api/taxonomy";
import type { Program, QuestionGroup, TopicDetailOut } from "@/types/api";

export const dynamic = "force-dynamic";

const INITIAL_PAGE_SIZE = 15;

function parseTab(raw: string | undefined, studyOnly: boolean): TopicTabKey {
  if (raw === "concepts" || raw === "practice" || raw === "questions") return raw;
  return studyOnly ? "concepts" : "questions";
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; topicId: string }>;
}): Promise<Metadata> {
  const { topicId } = await params;
  try {
    const tp = await getTopicDetail(topicId);
    return { title: tp.name };
  } catch {
    return { title: "Topic" };
  }
}

export default async function TopicPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; topicId: string }>;
  searchParams: Promise<{ program?: string; tab?: string; subtopic?: string; from?: string }>;
}) {
  const { locale, topicId } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations("study.topic");

  const program: Program | undefined =
    sp.program === "mba" || sp.program === "bba" ? sp.program : undefined;
  const fromPaper = sp.from && /^[a-z0-9-]{1,80}$/.test(sp.from) ? sp.from : undefined;
  const fromExam = fromPaper ? await getExamDetail(fromPaper).catch(() => null) : null;

  let topic: TopicDetailOut;
  try {
    topic = await getTopicDetail(topicId, program);
  } catch (err) {
    // Server or network failures go to the error page; only a missing item is a 404.
    if (!(err instanceof ApiError && (err.status === 404 || err.status === 422))) throw err;
    notFound();
  }

  const matchedSubtopic = sp.subtopic
    ? topic.subtopics.find((st) => st.slug === sp.subtopic || st.id === sp.subtopic) ?? null
    : null;

  const [subjects, siblingTopics, exams, qPage] = await Promise.all([
    listSubjects(),
    listTopics({ module: topic.moduleId }),
    listExams().catch(() => []),
    topic.studyOnly
      ? Promise.resolve({
          items: [],
          total: 0,
          limit: INITIAL_PAGE_SIZE,
          offset: 0,
          hasMore: false,
        })
      : searchQuestions({
          topic: topic.id,
          includeSecondary: false,
          program,
          subtopic: matchedSubtopic?.id,
          limit: INITIAL_PAGE_SIZE,
          offset: 0,
        }),
  ]);

  const groupIds = [...new Set(qPage.items.map((q) => q.groupId))];
  const initialGroups: QuestionGroup[] =
    groupIds.length > 0 ? await getQuestionGroups(groupIds).catch(() => []) : [];

  const examMetaById: Record<string, TopicExamMeta> = {};
  for (const e of exams) {
    examMetaById[e.id] = {
      id: e.id,
      slug: e.slug,
      title: e.title,
      program: e.program,
      session: e.session,
      year: e.year,
      access: e.access,
    };
  }

  const subject = subjects.find((s) => s.id === topic.subjectId) ?? null;
  const sortedSiblings = [...siblingTopics].sort((a, b) => a.order - b.order);
  const currentIdx = sortedSiblings.findIndex((x) => x.id === topic.id);
  const prevTopic = currentIdx > 0 ? sortedSiblings[currentIdx - 1] : null;
  const nextTopic =
    currentIdx >= 0 && currentIdx < sortedSiblings.length - 1
      ? sortedSiblings[currentIdx + 1]
      : null;

  const initialTab = parseTab(sp.tab, topic.studyOnly);
  const studyHubHref = program ? `/study?program=${program}` : "/study";

  return (
    <div className="space-y-6">
      {fromExam && (
        <Link
          href={`/papers/${fromExam.slug}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" /> Back to {fromExam.title}
        </Link>
      )}

      {/* Breadcrumb */}
      <nav
        aria-label="Breadcrumb"
        className="flex flex-wrap items-center gap-1.5 text-xs text-muted"
      >
        <Link href={studyHubHref} className="font-medium hover:text-foreground hover:underline">
          Study
        </Link>
        {subject && (
          <>
            <span aria-hidden="true">›</span>
            <span>{subject.name}</span>
          </>
        )}
        <span aria-hidden="true">›</span>
        <span className="font-semibold text-foreground">{topic.name}</span>
      </nav>

      <TopicWorkspace
        initialTopic={topic}
        initialProgram={program ?? "all"}
        initialTab={initialTab}
        initialSubtopicId={matchedSubtopic?.id ?? null}
        initialQuestionsPage={qPage}
        initialGroups={initialGroups}
        examMetaById={examMetaById}
        subject={subject ? { id: subject.id, slug: subject.slug, name: subject.name } : null}
        fromPaper={fromPaper ?? null}
        prevTopic={prevTopic ? { slug: prevTopic.slug, name: prevTopic.name } : null}
        nextTopic={nextTopic ? { slug: nextTopic.slug, name: nextTopic.name } : null}
        relatedLabel={t("related")}
      />
    </div>
  );
}
