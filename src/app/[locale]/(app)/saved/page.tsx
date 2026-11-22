import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { SavedView } from "@/components/account/saved-view";
import { buildReviewQuestions } from "@/components/exam/payload";
import { getPaper, listPapers, listTopics } from "@/lib/api/content";
import { l } from "@/lib/localize";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("saved");
  return { title: t("title") };
}

export default async function SavedPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("saved");
  const ts = await getTranslations("subjects");
  const ids: string[] = [];
  for (const s of await listPapers()) {
    const p = await getPaper(s.id);
    if (p) p.sectionsFull.forEach((sec) => sec.groupIds.forEach((g) => ids.push(...p.groups[g].questionIds)));
  }
  const { questions, groups } = await buildReviewQuestions(ids, locale);
  const topics = (await listTopics()).map((tp) => ({ id: tp.id, name: l(tp.name, locale), subject: ts(tp.subject) }));
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <SavedView questions={questions} groups={groups} topics={topics} />
    </>
  );
}
