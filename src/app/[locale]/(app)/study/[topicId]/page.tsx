import type { Metadata } from "next";
import { ChevronLeft, Lightbulb, PlayCircle } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { buildReviewQuestions } from "@/components/exam/payload";
import { BookmarkButton } from "@/components/shared/bookmark-button";
import { MathText } from "@/components/shared/math-text";
import { WorkedExamples } from "@/components/study/worked-examples";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getStudyNotes, getTopicConcepts, listConcepts, listTopics } from "@/lib/api/content";
import { listTests } from "@/lib/api/tests";
import { l } from "@/lib/localize";
import { routing } from "@/i18n/routing";

export const dynamicParams = false;

export async function generateStaticParams() {
  const topics = await listTopics();
  return routing.locales.flatMap((locale) => topics.map((tp) => ({ locale, topicId: tp.id })));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; topicId: string }> }): Promise<Metadata> {
  const { locale, topicId } = await params;
  const tp = (await listTopics()).find((x) => x.id === topicId);
  return { title: tp ? l(tp.name, locale) : undefined };
}

export default async function TopicPage({ params }: { params: Promise<{ locale: string; topicId: string }> }) {
  const { locale, topicId } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("study.topic");
  const ts = await getTranslations("subjects");
  const topics = await listTopics();
  const topic = topics.find((x) => x.id === topicId);
  if (!topic) notFound();
  const [{ conceptIds, questionIds }, notes, concepts, tests] = await Promise.all([getTopicConcepts(topicId), getStudyNotes(), listConcepts(), listTests()]);
  const cmap = new Map(concepts.map((c) => [c.id, c]));
  const practice = tests.find((x) => x.id === `topic-${topicId}`) ?? tests.find((x) => x.kind === "section" && questionIds.some((q) => x.questionIds.includes(q)));
  const { questions, groups } = await buildReviewQuestions(questionIds.slice(0, 3), locale);
  const related = topics.filter((x) => x.subject === topic.subject && x.id !== topic.id);

  return (
    <div className="space-y-8">
      <Link href="/study" className="inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-foreground">
        <ChevronLeft className="size-4" aria-hidden="true" /> {t("back")}
      </Link>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Badge tone="primary">{ts(topic.subject)}</Badge>
          <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{l(topic.name, locale)}</h1>
          <p className="mt-1 text-muted">{t("meta", { concepts: conceptIds.length, questions: questionIds.length })}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <BookmarkButton itemType="topic" itemId={topic.id} />
          {practice && (
            <Link href={`/test/${practice.id}`} className={buttonVariants({ size: "sm" })}>
              <PlayCircle /> {practice.kind === "topic" ? t("practise") : t("practiseSection")}
            </Link>
          )}
        </div>
      </div>

      <section aria-labelledby="concepts-h" className="space-y-4">
        <h2 id="concepts-h" className="text-xl font-bold">{t("concepts")}</h2>
        <div className="grid gap-4 lg:grid-cols-2">
          {conceptIds.map((cid) => {
            const note = notes[cid];
            const c = cmap.get(cid);
            if (!note || !c) return null;
            return (
              <Card key={cid} className="p-5 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-bold">{l(c.name, locale)}</h3>
                  <Badge tone={c.kind === "formula" ? "secondary" : c.kind === "rule" ? "primary" : "neutral"}>{t(`kind.${c.kind}`)}</Badge>
                </div>
                <MathText as="p" text={l(note.summary, locale)} className="mt-2 text-muted" />
                <ul className="mt-4 space-y-2.5">
                  {note.points.map((p, i) => (
                    <li key={i} className="flex gap-2.5 text-[15px] leading-relaxed">
                      <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                      <MathText text={l(p, locale)} />
                    </li>
                  ))}
                </ul>
                {note.tip && (
                  <p className="mt-4 flex gap-2 rounded-lg bg-secondary-tint p-3 text-sm">
                    <Lightbulb className="mt-0.5 size-4 shrink-0 text-secondary" aria-hidden="true" />
                    <MathText text={l(note.tip, locale)} />
                  </p>
                )}
              </Card>
            );
          })}
        </div>
      </section>

      <WorkedExamples questions={questions} groups={groups} />

      {related.length > 0 && (
        <section aria-labelledby="related-h">
          <h2 id="related-h" className="mb-3 text-xl font-bold">{t("related")}</h2>
          <div className="flex flex-wrap gap-2">
            {related.map((r) => (
              <Link key={r.id} href={`/study/${r.id}`} className="rounded-full border border-border bg-surface px-3.5 py-2 text-sm font-medium hover:border-primary hover:text-primary">
                {l(r.name, locale)}
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
