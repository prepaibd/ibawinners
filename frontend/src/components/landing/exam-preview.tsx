import { Clock, Flag } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { MathText } from "@/components/shared/math-text";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface HeroPreviewQuestion {
  number: number;
  stem: string;
  options: { label: string; text: string | null }[];
  highlightedOption?: string;
}

type CellState = "answered" | "current" | "flagged" | "blank";

/** Static, decorative preview of the exam screen, built from a real past question. */
export async function ExamPreview({
  question,
  total,
}: {
  question: HeroPreviewQuestion;
  total: number;
}) {
  const t = await getTranslations("landing.preview");
  const selected = question.highlightedOption ?? question.options[1]?.label ?? "B";
  const baseNo = Math.max(1, question.number - 1);
  const cells: [number, CellState][] = Array.from({ length: 15 }, (_, i) => {
    const n = baseNo + i;
    const state: CellState =
      n === question.number
        ? "current"
        : n === baseNo + 2
          ? "flagged"
          : n < baseNo + 5
            ? "answered"
            : "blank";
    return [n, state];
  });
  const cellClass: Record<CellState, string> = {
    answered: "bg-primary text-primary-foreground border-primary",
    current: "border-primary text-primary ring-2 ring-primary/30",
    flagged: "bg-accent-tint text-warning border-accent",
    blank: "border-border text-muted",
  };

  return (
    <div role="img" aria-label={t("label")} className="relative">
      <div
        aria-hidden="true"
        className="absolute -inset-4 -z-10 rounded-3xl bg-gradient-to-br from-primary-tint via-transparent to-accent-tint opacity-80 blur-2xl"
      />
      <Card aria-hidden="true" className="overflow-hidden lg:rotate-1">
        <div className="flex items-center justify-between gap-3 border-b border-border bg-surface-2 px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-muted">{t("paper")}</p>
            <p className="truncate text-sm font-semibold">{t("section")}</p>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg bg-surface px-2.5 py-1.5 text-sm font-semibold tabular shadow-sm">
            <Clock className="size-4 text-primary" />
            01:42:18
          </div>
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">
            {t("question", { n: question.number, total })}
          </p>
          <MathText as="p" text={question.stem} className="text-[15px] leading-relaxed" />
          <ul className="space-y-2">
            {question.options.slice(0, 5).map((o) => {
              const active = o.label === selected;
              return (
                <li
                  key={o.label}
                  className={cn(
                    "flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm",
                    active ? "border-primary bg-primary-tint font-semibold" : "border-border",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-6 shrink-0 place-items-center rounded-full border text-xs font-bold",
                      active
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border text-muted",
                    )}
                  >
                    {o.label}
                  </span>
                  <MathText text={o.text ?? ""} />
                </li>
              );
            })}
          </ul>

          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-medium">
              <Flag className="size-4" /> {t("flag")}
            </span>
            <span className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
              {t("next")}
            </span>
          </div>
        </div>

        <div className="border-t border-border px-4 py-4 sm:px-5">
          <p className="mb-2 text-xs font-semibold text-muted">{t("palette")}</p>
          <div className="grid grid-cols-8 gap-1.5 sm:grid-cols-[repeat(15,minmax(0,1fr))]">
            {cells.map(([n, s]) => (
              <span
                key={n}
                className={cn(
                  "grid aspect-square place-items-center rounded-md border text-[11px] font-semibold tabular",
                  cellClass[s],
                )}
              >
                {n}
              </span>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm bg-primary" />
              {t("answered")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm border border-accent bg-accent-tint" />
              {t("flagged")}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2.5 rounded-sm border-2 border-primary" />
              {t("current")}
            </span>
          </div>
        </div>
      </Card>
    </div>
  );
}
