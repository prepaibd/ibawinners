import { Suspense } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/app/page-header";
import { PapersBrowser } from "@/components/papers/papers-browser";
import { Card } from "@/components/ui/card";
import { listExams } from "@/lib/api/exams";
import { PapersGridSkeleton } from "./loading";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("papers");
  return { title: t("title") };
}

export default async function PapersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("papers");
  const exams = await listExams().catch(() => null);

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      {exams ? (
        // useSearchParams (URL-synced filters) needs a Suspense boundary.
        <Suspense fallback={<PapersGridSkeleton />}>
          <PapersBrowser exams={exams} />
        </Suspense>
      ) : (
        <Card className="p-8 text-center">
          <p className="font-semibold">Past papers couldn&apos;t be loaded.</p>
          <p className="mt-1 text-sm text-muted">Please refresh the page in a moment.</p>
        </Card>
      )}
    </>
  );
}
