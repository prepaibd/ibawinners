import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { ProgressView } from "@/components/account/progress-view";
import { listTopics } from "@/lib/api/content";
import { l } from "@/lib/localize";
import type { Subject } from "@/types/content";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("progress");
  return { title: t("title") };
}

export default async function ProgressPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("progress");
  const ts = await getTranslations("subjects");
  const topics = (await listTopics()).map((tp) => ({ id: tp.id, name: l(tp.name, locale), subject: tp.subject }));
  const subjectNames = Object.fromEntries((["english", "math", "analytical", "writing"] as Subject[]).map((s) => [s, ts(s)])) as Record<Subject, string>;
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <ProgressView topics={topics} subjectNames={subjectNames} />
    </>
  );
}
