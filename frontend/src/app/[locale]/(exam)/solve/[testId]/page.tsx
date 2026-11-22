import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { buildPracticePayload } from "@/components/exam/payload";
import { PracticeRunner } from "@/components/exam/practice-runner";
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
  const t = await getTranslations({ locale, namespace: "solve" });
  return { title: test ? `${t("badge")} · ${l(test.title, locale)}${test.subtitle ? ` · ${l(test.subtitle, locale)}` : ""}` : undefined, robots: { index: false } };
}

/** Untimed practice: check each answer, read solutions, ask AI. `?retry=<attemptId>` = mistakes only. */
export default async function SolvePage({ params }: { params: Promise<{ locale: string; testId: string }> }) {
  const { locale, testId } = await params;
  setRequestLocale(locale);
  const test = await getTest(testId);
  if (!test) notFound();
  const payload = await buildPracticePayload(test, locale);
  const exitHref = test.kind === "topic" ? "/practice" : `/papers/${test.paperId}`;
  return <PracticeRunner payload={payload} exitHref={exitHref} />;
}
