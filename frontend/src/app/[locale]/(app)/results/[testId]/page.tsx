import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { ResultView } from "@/components/results/result-view";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Exam Results",
  robots: { index: false },
};

export default async function ResultPage({
  params,
}: {
  params: Promise<{ locale: string; testId: string }>;
}) {
  const { locale, testId } = await params;
  setRequestLocale(locale);
  return <ResultView attemptId={testId} />;
}
