import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { ExamRunner } from "@/components/exam/exam-runner";
import { buildRunnerPayload } from "@/components/exam/payload";
import { getTest, listTests } from "@/lib/api/tests";
import { l } from "@/lib/localize";
import { routing } from "@/i18n/routing";

export const dynamicParams = false;

export async function generateStaticParams() {
  const tests = await listTests();
  return routing.locales.flatMap((locale) => tests.map((t) => ({ locale, testId: t.id })));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; testId: string }> }): Promise<Metadata> {
  const { locale, testId } = await params;
  const test = await getTest(testId);
  return { title: test ? `${l(test.title, locale)}${test.subtitle ? ` · ${l(test.subtitle, locale)}` : ""}` : undefined, robots: { index: false } };
}

export default async function TestPage({ params }: { params: Promise<{ locale: string; testId: string }> }) {
  const { locale, testId } = await params;
  setRequestLocale(locale);
  const test = await getTest(testId);
  if (!test) notFound();
  const payload = await buildRunnerPayload(test, locale);
  const exitHref = test.kind === "topic" ? "/practice" : `/papers/${test.paperId}`;
  return <ExamRunner payload={payload} exitHref={exitHref} />;
}
