import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { StudyBrowser } from "@/components/study/study-browser";
import { listKeyTerms } from "@/lib/api/key-terms";
import { getTaxonomyTree } from "@/lib/api/taxonomy";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("study");
  return { title: t("title") };
}

export default async function StudyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("study");
  const [tree, kt] = await Promise.all([
    getTaxonomyTree(),
    listKeyTerms({ limit: 1 }).catch(() => ({ total: 1024 })),
  ]);

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <StudyBrowser initialTree={tree} keyTermCount={kt.total} />
    </>
  );
}
