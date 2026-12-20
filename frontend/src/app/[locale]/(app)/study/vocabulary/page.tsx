import type { Metadata } from "next";
import { ChevronLeft } from "lucide-react";
import { setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { PageHeader } from "@/components/app/page-header";
import { KeyTermsBrowser } from "@/components/study/key-terms-browser";
import { listKeyTerms } from "@/lib/api/key-terms";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Vocabulary & Key Terms",
};

export default async function VocabularyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const initial = await listKeyTerms({ limit: 60, offset: 0 });

  return (
    <div className="space-y-6">
      <Link
        href="/study"
        className="inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-foreground"
      >
        <ChevronLeft className="size-4" aria-hidden="true" /> Back to study hub
      </Link>
      <PageHeader
        title="Vocabulary & Key Terms"
        subtitle="High-frequency words and idioms directly linked to past IBA admission test questions."
      />
      <KeyTermsBrowser initial={initial} />
    </div>
  );
}
