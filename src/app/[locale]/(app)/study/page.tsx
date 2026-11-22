import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { StudyBrowser, type BrowserTopic } from "@/components/study/study-browser";
import { getTopicConcepts, listConcepts, listTopics } from "@/lib/api/content";
import { l } from "@/lib/localize";
import type { Subject } from "@/types/content";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("study");
  return { title: t("title") };
}

export default async function StudyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("study");
  const ts = await getTranslations("subjects");
  const [topics, concepts] = await Promise.all([listTopics(), listConcepts()]);
  const cname = new Map(concepts.map((c) => [c.id, l(c.name, locale)]));
  const browser: BrowserTopic[] = [];
  for (const tp of topics) {
    const { conceptIds } = await getTopicConcepts(tp.id);
    browser.push({ id: tp.id, subject: tp.subject, name: l(tp.name, locale), concepts: conceptIds.map((c) => cname.get(c) ?? c), questionCount: tp.questionCount });
  }
  const subjectNames = Object.fromEntries((["english", "math", "analytical", "writing"] as Subject[]).map((s) => [s, ts(s)])) as Record<Subject, string>;
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <StudyBrowser topics={browser} subjectNames={subjectNames} />
    </>
  );
}
