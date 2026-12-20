import { setRequestLocale } from "next-intl/server";
import { StudyShell } from "@/components/study/study-syllabus-sidebar";
import { listKeyTerms } from "@/lib/api/key-terms";
import { getTaxonomyTree } from "@/lib/api/taxonomy";

export const dynamic = "force-dynamic";

export default async function StudyLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [tree, kt] = await Promise.all([
    getTaxonomyTree().catch(() => ({ version: "1.0", program: null, subjects: [] })),
    listKeyTerms({ limit: 1 }).catch(() => ({ total: 1024 })),
  ]);

  return (
    <StudyShell initialTree={tree} keyTermCount={kt.total}>
      {children}
    </StudyShell>
  );
}
