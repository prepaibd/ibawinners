import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { listExams } from "@/lib/api/exams";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.nav");
  return { title: t("dashboard") };
}

export default async function DashboardPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const exams = await listExams().catch(() => []);
  const starterExam = exams.find((e) => e.access === "free") ?? exams[0] ?? null;

  return <DashboardView starterExam={starterExam} />;
}
