import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { buildReviewQuestions } from "@/components/exam/payload";
import { ResultView } from "@/components/results/result-view";
import { getPaper, listTopics } from "@/lib/api/content";
import { getTest, listTests } from "@/lib/api/tests";
import { l } from "@/lib/localize";
import { routing } from "@/i18n/routing";

export const dynamicParams = false;

export async function generateStaticParams() {
  const tests = await listTests();
  return routing.locales.flatMap((locale) => tests.map((t) => ({ locale, testId: t.id })));
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("results");
  return { title: t("metaTitle"), robots: { index: false } };
}

export default async function ResultPage({ params }: { params: Promise<{ locale: string; testId: string }> }) {
  const { locale, testId } = await params;
  setRequestLocale(locale);
  const test = await getTest(testId);
  if (!test) notFound();
  const { questions, groups } = await buildReviewQuestions(test.questionIds, locale);
  const sectionNames: Record<string, string> = {};
  for (const pid of new Set(test.questionIds.map((id) => id.split(":")[0]))) {
    const p = await getPaper(pid);
    p?.sectionsFull.forEach((s) => (sectionNames[s.id] = l(s.name, locale)));
  }
  const topicNames = Object.fromEntries((await listTopics()).map((tp) => [tp.id, l(tp.name, locale)]));
  return (
    <ResultView
      testId={test.id}
      title={l(test.title, locale)}
      subtitle={test.subtitle ? l(test.subtitle, locale) : ""}
      marking={test.marking}
      questions={questions}
      groups={groups}
      sectionNames={sectionNames}
      topicNames={topicNames}
    />
  );
}
