"use client";
import { useTranslations } from "next-intl";
import { fmtScore } from "@/lib/format";
import { accuracy } from "@/lib/scoring";
import { useAppState, useHydrated } from "@/lib/store/app-store";

/** Best score (or topic accuracy) from local attempts for a test id. */
export function BestScore({ testIds, mode = "score" }: { testIds: string[]; mode?: "score" | "accuracy" }) {
  const t = useTranslations("common");
  const hydrated = useHydrated();
  const attempts = useAppState((s) => s.attempts);
  if (!hydrated) return null;
  const mine = attempts.filter((a) => testIds.includes(a.testId));
  if (!mine.length) return <span className="text-xs text-muted">{t("notAttempted")}</span>;
  const best = mine.reduce((b, a) => (a.score.score > b.score.score ? a : b));
  return (
    <span className="text-xs font-semibold text-success tabular">
      {mode === "score" ? t("best", { score: `${fmtScore(best.score.score)}/${fmtScore(best.score.max)}` }) : t("accuracyShort", { n: accuracy(best.score) })}
    </span>
  );
}
