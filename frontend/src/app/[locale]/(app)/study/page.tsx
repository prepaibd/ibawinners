import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { StudyBrowser } from "@/components/study/study-browser";
import { listKeyTerms } from "@/lib/api/key-terms";
import { getTaxonomyTree } from "@/lib/api/taxonomy";
import type { Program } from "@/types/api";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("study");
  return { title: t("title") };
}

export default async function StudyPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ program?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations("study");
  const program: Program | undefined =
    sp.program === "mba" || sp.program === "bba" ? sp.program : undefined;
  const [tree, kt] = await Promise.all([
    getTaxonomyTree(program),
    listKeyTerms({ limit: 1 }).catch(() => ({ total: 1024 })),
  ]);

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <StudyBrowser initialTree={tree} initialProgram={program ?? "all"} keyTermCount={kt.total} />
    </>
  );
}
