import { setRequestLocale } from "next-intl/server";
import { PapersShell } from "@/components/papers/papers-sidebar";
import { listExams } from "@/lib/api/exams";

export const dynamic = "force-dynamic";

export default async function PapersLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const exams = await listExams().catch(() => []);
  return <PapersShell exams={exams}>{children}</PapersShell>;
}
