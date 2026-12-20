import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PracticeHub } from "@/components/practice/practice-hub";
import { listExams } from "@/lib/api/exams";
import { getTaxonomyEnums, getTaxonomyTree } from "@/lib/api/taxonomy";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("practice");
  return { title: t("title") };
}

export default async function PracticePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [exams, tree, enums] = await Promise.all([
    listExams(),
    getTaxonomyTree(),
    getTaxonomyEnums(),
  ]);

  return <PracticeHub exams={exams} tree={tree} enums={enums} />;
}
