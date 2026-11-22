"use client";
import { Check, Flag, Lightbulb, Minus, Sparkles, TriangleAlert, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { BookmarkButton } from "@/components/shared/bookmark-button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { LNode, ReviewQuestion, RunnerGroup } from "@/components/exam/payload";

export type Lang = "en" | "bn";
export type Outcome = "correct" | "wrong" | "blank" | "unscored";

export function outcomeOf(q: ReviewQuestion, chosen: string | null | undefined): Outcome {
  if (!q.scored) return "unscored";
  if (!chosen) return "blank";
  return q.accepted.includes(chosen) ? "correct" : "wrong";
}

export function ReviewCard({
  q,
  index,
  group,
  chosen,
  essay,
  lang,
  showAttempt = true,
  defaultOpen,
  onAskAi,
  onReport,
}: {
  q: ReviewQuestion;
  index?: number;
  group?: RunnerGroup;
  chosen?: string | null;
  essay?: string;
  lang: Lang;
  showAttempt?: boolean;
  defaultOpen?: boolean;
  /** Shown as "Ask AI" / "Report" actions when provided. */
  onAskAi?: () => void;
  onReport?: () => void;
}) {
  const t = useTranslations("results.review");
  const outcome = outcomeOf(q, chosen);
  const [open, setOpen] = useState(defaultOpen ?? outcome === "wrong");
  const pick = (n?: LNode) => (n ? (lang === "bn" && n.bn ? n.bn : n.en) : null);
  const chip = {
    correct: <Badge tone="success"><Check className="size-3" />{t("correct")}</Badge>,
    wrong: <Badge tone="error"><X className="size-3" />{t("wrong")}</Badge>,
    blank: <Badge tone="neutral"><Minus className="size-3" />{t("skipped")}</Badge>,
    unscored: <Badge tone="neutral">{q.type === "essay" ? t("selfReview") : t("notScored")}</Badge>,
  }[outcome];

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-bold">{index !== undefined ? t("q", { n: index }) : q.paperTitle}</span>
        {showAttempt && chip}
        {q.topicName && <Badge tone="primary">{q.topicName}</Badge>}
        <span className="ml-auto"><BookmarkButton itemType="question" itemId={q.id} compact /></span>
      </div>
      {!showAttempt && <p className="mt-1 text-xs text-muted">{q.sectionName} · Q{q.number}</p>}

      {group?.passage && (
        <details className="mt-4 rounded-lg border border-border bg-surface-2 text-sm">
          <summary className="cursor-pointer px-3 py-2 font-semibold">{t("passage")}</summary>
          <div className="max-h-72 overflow-y-auto px-3 pb-3 leading-relaxed text-muted">{group.passage}</div>
        </details>
      )}
      {group?.instruction && <div className="mt-3 text-sm italic text-muted">{group.instruction}</div>}
      <div className="mt-3 font-medium leading-relaxed">
        {q.label && <span className="mr-1 font-bold">{q.label}.</span>}
        {q.stem}
      </div>

      {q.type === "essay" ? (
        showAttempt && (
          <div className="mt-3 whitespace-pre-wrap rounded-lg bg-surface-2 p-3 text-sm">{essay?.trim() ? essay : <span className="text-muted">{t("noEssay")}</span>}</div>
        )
      ) : (
        <ul className="mt-3 space-y-1.5">
          {q.options.map((o) => {
            const right = (showAttempt || open) && q.accepted.includes(o.label);
            const mine = chosen === o.label;
            return (
              <li
                key={o.label}
                className={cn(
                  "flex items-center gap-2.5 rounded-lg border px-3 py-2 text-sm",
                  right ? "border-success bg-success-tint" : mine ? "border-error bg-error-tint" : "border-transparent",
                )}
              >
                <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-bold", right ? "bg-success text-white dark:text-background" : mine ? "bg-error text-white dark:text-background" : "border border-border text-muted")} aria-hidden="true">
                  {right ? <Check className="size-3.5" /> : mine ? <X className="size-3.5" /> : o.label}
                </span>
                <span className="flex-1">{o.node}</span>
                {mine && showAttempt && <span className="text-xs font-semibold text-muted">{t("yourAnswer")}</span>}
              </li>
            );
          })}
        </ul>
      )}

      {q.statusReason && (
        <p className="mt-3 flex gap-2 rounded-lg bg-warning-tint p-3 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
          <span>{pick(q.statusReason)}</span>
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="text-sm font-semibold text-primary hover:underline">
          {open ? t("hideSolution") : t("showSolution")}
        </button>
        {onAskAi && q.type !== "essay" && (
          <button type="button" onClick={onAskAi} className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
            <Sparkles className="size-4" aria-hidden="true" /> {t("askAi")}
          </button>
        )}
        {onReport && (
          <button type="button" onClick={onReport} className="ml-auto inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-foreground">
            <Flag className="size-3.5" aria-hidden="true" /> {t("report")}
          </button>
        )}
      </div>
      {open && (
        <div className="mt-3 space-y-3 border-t border-border pt-3">
          <div lang={lang === "bn" && q.explanation?.bn ? "bn" : "en"} className="leading-relaxed">{pick(q.explanation) ?? <span className="text-muted">{t("noExplanation")}</span>}</div>
          {q.trick && (
            <p className="flex gap-2 rounded-lg bg-secondary-tint p-3 text-sm">
              <Lightbulb className="mt-0.5 size-4 shrink-0 text-secondary" aria-hidden="true" />
              <span><b>{t("trick")}: </b>{pick(q.trick)}</span>
            </p>
          )}
          {q.trap && (
            <p className="flex gap-2 rounded-lg bg-warning-tint p-3 text-sm">
              <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
              <span><b>{t("trap")}: </b>{pick(q.trap)}</span>
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

export function LangToggle({ lang, setLang }: { lang: Lang; setLang: (l: Lang) => void }) {
  const t = useTranslations("results.review");
  return (
    <div role="group" aria-label={t("language")} className="inline-flex rounded-lg border border-border bg-surface p-0.5 text-xs font-semibold">
      {(["en", "bn"] as const).map((l) => (
        <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)} className={cn("rounded-md px-3 py-1.5", lang === l ? "bg-primary text-primary-foreground" : "text-muted hover:text-foreground")}>
          {l === "en" ? "English" : "বাংলা"}
        </button>
      ))}
    </div>
  );
}
