"use client";
import { BookOpenCheck, ChevronRight, Lock, Timer } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { BestScore } from "@/components/shared/best-score";
import { PREVIEW_QUESTIONS, useEntitlements } from "@/lib/entitlements";
import { formatMinutes } from "@/lib/format";
import { useAppState } from "@/lib/store/app-store";
import type { Access } from "@/types/content";

/** The two ways into a paper: sit it under exam conditions, or practise it untimed. */
export function PaperActions({ testId, access, durationMin, questionCount }: { testId: string; access: Access; durationMin: number; questionCount: number }) {
  const t = useTranslations("papers.actions");
  const ent = useEntitlements();
  const locked = ent.hydrated && !ent.canTakeTest(access);
  const preview = ent.hydrated && ent.practiceLimit(access) !== null;

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Link
        href={locked ? "/pricing" : `/test/${testId}`}
        className="group flex flex-col rounded-xl border-2 border-primary bg-primary p-5 text-primary-foreground transition-colors hover:bg-primary-hover"
      >
        <span className="flex items-center gap-2 text-lg font-bold">
          {locked ? <Lock className="size-5" aria-hidden="true" /> : <Timer className="size-5" aria-hidden="true" />}
          {t("test.title")}
          <ChevronRight className="ml-auto size-5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </span>
        <span className="mt-1 text-sm opacity-90">{locked ? t("test.locked") : t("test.desc", { time: formatMinutes(durationMin) })}</span>
        <span className="mt-3 [&_span]:!text-primary-foreground"><BestScore testIds={[testId]} /></span>
      </Link>
      <Link href={`/solve/${testId}`} className="group flex flex-col rounded-xl border-2 border-border bg-surface p-5 transition-colors hover:border-secondary">
        <span className="flex items-center gap-2 text-lg font-bold">
          <BookOpenCheck className="size-5 text-secondary" aria-hidden="true" />
          {t("practice.title")}
          <ChevronRight className="ml-auto size-5 text-muted transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        </span>
        <span className="mt-1 text-sm text-muted">{preview ? t("practice.preview", { n: PREVIEW_QUESTIONS }) : t("practice.desc")}</span>
        <span className="mt-3"><PracticeProgress scope={testId} total={questionCount} /></span>
      </Link>
    </div>
  );
}

/** "Practice: 34/77 done · 28 correct" from local practice progress. */
export function PracticeProgress({ scope, total }: { scope: string; total: number }) {
  const t = useTranslations("papers.actions");
  const ent = useEntitlements();
  const session = useAppState((s) => s.practice[scope]);
  if (!ent.hydrated) return null;
  const entries = Object.values(session?.entries ?? {});
  const done = entries.filter((e) => e.result).length;
  if (!done) return <span className="text-xs text-muted">{t("practice.notStarted")}</span>;
  const correct = entries.filter((e) => e.result === "correct").length;
  return <span className="text-xs font-semibold text-secondary tabular">{t("practice.progress", { done, total, correct })}</span>;
}
