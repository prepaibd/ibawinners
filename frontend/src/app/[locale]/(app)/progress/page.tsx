import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ProgressView } from "@/components/account/progress-view";
import { listSubjects } from "@/lib/api/taxonomy";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("progress");
  return { title: t("title") };
}

export default async function ProgressPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const subjects = await listSubjects().catch(() => []);

  return <ProgressView subjects={subjects} />;
}
