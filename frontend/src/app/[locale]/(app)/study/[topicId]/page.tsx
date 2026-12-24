import type { Metadata } from "next";
import { ArrowLeft, ArrowRight, BookOpenCheck, Sparkles, Timer } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ApiError } from "@/lib/api/http";
import { Link } from "@/i18n/navigation";
import { StartAttemptButton } from "@/components/exam/start-attempt-button";
import { BookmarkButton } from "@/components/shared/bookmark-button";
import { WorkedExamples } from "@/components/study/worked-examples";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { searchQuestions } from "@/lib/api/questions";
import { getTopicDetail, listSubjects, listTopics } from "@/lib/api/taxonomy";
import { getExamDetail } from "@/lib/api/exams";
import type { Program, TopicDetailOut } from "@/types/api";

export const dynamic = "force-dynamic";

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
  searchParams: Promise<{ program?: string; from?: string }>;
}) {
  const { locale, topicId } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations("study.topic");

  // ?program=mba|bba narrows counts and examples to one program (e.g. when opened from a paper);
  // without it the page covers both. ?from=<paper slug> adds a link back to that paper.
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

  const [subjects, siblingTopics, qPage] = await Promise.all([
    listSubjects(),
    listTopics({ module: topic.moduleId }),
    topic.studyOnly
      ? Promise.resolve({ items: [], total: 0, limit: 6, offset: 0, hasMore: false })
      : searchQuestions({ topic: topic.id, includeSecondary: false, limit: 6, program }),
  ]);

  const subject = subjects.find((s) => s.id === topic.subjectId);
  const sortedSiblings = [...siblingTopics].sort((a, b) => a.order - b.order);
  const currentIdx = sortedSiblings.findIndex((x) => x.id === topic.id);
  const prevTopic = currentIdx > 0 ? sortedSiblings[currentIdx - 1] : null;
  const nextTopic =
    currentIdx >= 0 && currentIdx < sortedSiblings.length - 1
      ? sortedSiblings[currentIdx + 1]
      : null;

  const easy = topic.difficultyCounts.easy ?? 0;
  const medium = topic.difficultyCounts.medium ?? 0;
  const hard = topic.difficultyCounts.hard ?? 0;
  const diffTotal = Math.max(easy + medium + hard, 1);

  return (
    <div className="space-y-7">
      {fromExam && (
        <Link
          href={`/papers/${fromExam.slug}`}
          className="inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" /> Back to {fromExam.title}
        </Link>
      )}

      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
        <Link href="/study" className="font-medium hover:text-foreground hover:underline">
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

      {/* Topic Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {subject && <Badge tone="primary">{subject.name}</Badge>}
            {topic.studyOnly && (
              <Badge tone="accent">
                <Sparkles className="size-3" aria-hidden="true" /> Study only
              </Badge>
            )}
          </div>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{topic.name}</h1>
          <p className="mt-1 text-xs text-muted telemetry">
            {topic.subtopics.length} subtopics · {topic.questionCount} primary Qs
            {topic.secondaryCount > 0 ? ` · ${topic.secondaryCount} related` : ""}
            {program ? ` · ${program.toUpperCase()} papers only` : " · BBA + MBA papers"}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <BookmarkButton itemType="topic" itemId={topic.id} />
          {!topic.studyOnly && topic.questionCount > 0 && (
            <>
              <Link
                href={`/solve/topic/${topic.slug}`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <BookOpenCheck className="size-4" aria-hidden="true" />
                Practice
              </Link>
              <StartAttemptButton
                size="sm"
                request={{ kind: "topic", topic: topic.id, limit: 20, resume: true }}
              >
                <Timer className="size-4" aria-hidden="true" />
                Timed drill
              </StartAttemptButton>
            </>
          )}
        </div>
      </div>

      {/* Difficulty Telemetry Bar */}
      {!topic.studyOnly && topic.questionCount > 0 && (
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span>
                Easy <strong className="text-success telemetry">{easy}</strong>
              </span>
              <span>
                Medium <strong className="text-primary telemetry">{medium}</strong>
              </span>
              <span>
                Hard <strong className="text-error telemetry">{hard}</strong>
              </span>
            </div>
            <span className="text-muted telemetry">{topic.questionCount} total primary Qs</span>
          </div>
          <div
            aria-label="Difficulty distribution"
            className="mt-2.5 flex h-2 overflow-hidden rounded-full bg-surface-2"
          >
            <div className="bg-success" style={{ width: `${(easy / diffTotal) * 100}%` }} />
            <div className="bg-primary" style={{ width: `${(medium / diffTotal) * 100}%` }} />
            <div className="bg-error" style={{ width: `${(hard / diffTotal) * 100}%` }} />
          </div>
        </Card>
      )}

      {/* Study-only placeholder */}
      {topic.studyOnly && (
        <Card className="border-dashed p-6">
          <p className="font-semibold">Study guide coming soon</p>
          <p className="mt-1 text-sm text-muted">
            This foundational topic is reserved for guided study notes and writing frameworks.
          </p>
        </Card>
      )}

      {/* Subtopics */}
      {topic.subtopics.length > 0 && (
        <section aria-labelledby="subtopics-h" className="space-y-3">
          <h2 id="subtopics-h" className="text-lg font-bold">
            Subtopics
          </h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {topic.subtopics.map((st) => (
              <Card key={st.id} className="flex items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-semibold">{st.name}</h3>
                  <p className="mt-0.5 text-xs text-muted telemetry">
                    {st.questionCount} {st.questionCount === 1 ? "question" : "questions"}
                  </p>
                </div>
                {st.questionCount > 0 && (
                  <div className="flex shrink-0 gap-1.5">
                    <Link
                      href={`/solve/subtopic/${st.slug}`}
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                      Practice
                    </Link>
                    <StartAttemptButton
                      variant="ghost"
                      size="sm"
                      request={{ kind: "subtopic", subtopic: st.id, resume: true }}
                    >
                      Timed
                    </StartAttemptButton>
                  </div>
                )}
              </Card>
            ))}
          </div>
        </section>
      )}

      <WorkedExamples questions={qPage.items} />

      {/* Prev / Next Topic Navigation in Module Order */}
      {(prevTopic || nextTopic) && (
        <nav
          aria-label={t("related")}
          className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5 text-sm font-semibold"
        >
          {prevTopic ? (
            <Link
              href={`/study/${prevTopic.slug}`}
              className="inline-flex items-center gap-1.5 text-muted transition-colors hover:text-primary"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>{prevTopic.name}</span>
            </Link>
          ) : (
            <span />
          )}
          {nextTopic && (
            <Link
              href={`/study/${nextTopic.slug}`}
              className="inline-flex items-center gap-1.5 text-primary hover:underline"
            >
              <span>{nextTopic.name}</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
