import type { Metadata } from "next";
import { Suspense } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { TutorView } from "@/components/tutor/tutor-view";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "tutor" });
  return { title: t("title"), robots: { index: false } };
}

/** AI Tutor: every saved chat (question chats + general IBA-prep chats). `?thread=<id>` | `?new=1`. */
export default async function TutorPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Suspense fallback={<div className="h-[70dvh] animate-pulse rounded-xl bg-surface-2" />}>
      <TutorView />
    </Suspense>
  );
}
