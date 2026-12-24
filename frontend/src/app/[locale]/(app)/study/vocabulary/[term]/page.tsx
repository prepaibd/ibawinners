import type { Metadata } from "next";
import { BookOpenCheck, ChevronLeft } from "lucide-react";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { ApiError } from "@/lib/api/http";
import { Link } from "@/i18n/navigation";
import { BookmarkButton } from "@/components/shared/bookmark-button";
import { WorkedExamples } from "@/components/study/worked-examples";
import { buttonVariants } from "@/components/ui/button";
import { getKeyTermDetail } from "@/lib/api/key-terms";
import type { KeyTermDetail } from "@/types/api";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; term: string }>;
}): Promise<Metadata> {
  const { term } = await params;
  return { title: `${decodeURIComponent(term)} · Vocabulary` };
}

export default async function KeyTermDetailPage({
  params,
}: {
  params: Promise<{ locale: string; term: string }>;
}) {
  const { locale, term } = await params;
  setRequestLocale(locale);

  let detail: KeyTermDetail;
  try {
    detail = await getKeyTermDetail(decodeURIComponent(term));
  } catch (err) {
    // Server or network failures go to the error page; only a missing item is a 404.
    if (!(err instanceof ApiError && (err.status === 404 || err.status === 422))) throw err;
    notFound();
  }

  return (
    <div className="space-y-8">
      <Link
        href="/study/vocabulary"
        className="inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-foreground"
      >
        <ChevronLeft className="size-4" aria-hidden="true" /> Back to vocabulary
      </Link>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">Key Term</p>
          <h1 className="mt-1 text-3xl font-bold">{detail.term}</h1>
          <p className="mt-1 text-sm text-muted">
            Tested in {detail.questionCount} past IBA{" "}
            {detail.questionCount === 1 ? "question" : "questions"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <BookmarkButton itemType="key_term" itemId={detail.id} />
          {detail.questions.length > 0 && (
            <Link
              href={`/solve/key-term/${encodeURIComponent(detail.normalizedTerm)}`}
              className={buttonVariants({ size: "sm" })}
            >
              <BookOpenCheck className="size-4" aria-hidden="true" />
              Practise these questions
            </Link>
          )}
        </div>
      </div>

      <WorkedExamples questions={detail.questions} />
    </div>
  );
}
