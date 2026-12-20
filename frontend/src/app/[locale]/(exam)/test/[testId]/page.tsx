import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { ExamRunner } from "@/components/exam/exam-runner";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Timed Exam",
  robots: { index: false },
};

export default async function TestPage({
  params,
}: {
  params: Promise<{ locale: string; testId: string }>;
}) {
  const { locale, testId } = await params;
  setRequestLocale(locale);
  return <ExamRunner attemptId={testId} />;
}
