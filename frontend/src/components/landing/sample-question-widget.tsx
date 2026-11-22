"use client";
import { Check, Lightbulb, RotateCcw, TriangleAlert, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export type LocalizedNode = { en: ReactNode; bn?: ReactNode };

export interface SampleItem {
  id: string;
  tabLabel: string;
  meta: string;
  topic: string;
  instruction?: ReactNode;
  setup?: ReactNode;
  stem: ReactNode;
  options: { label: string; content: ReactNode }[];
  accepted: string[];
  explanation: LocalizedNode | null;
  trick?: LocalizedNode;
  trap?: LocalizedNode;
}

type Lang = "en" | "bn";

/**
 * Interactive sample questions. All text (including KaTeX math) is pre-rendered on the
 * server and passed in as nodes, so this component only manages selection state.
 */
export function SampleQuestionWidget({ items }: { items: SampleItem[] }) {
  const t = useTranslations("landing.sample");
  const [active, setActive] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string | undefined>>({});
  const [lang, setLang] = useState<Lang>("en");
  const baseId = useId();
  const item = items[active];
  const chosen = answers[item.id];
  const answered = chosen !== undefined;
  const isCorrect = answered && item.accepted.includes(chosen);
  const hasBn = Boolean(item.explanation?.bn);
  const pick = (n: LocalizedNode | undefined | null) => (n ? (lang === "bn" && n.bn ? n.bn : n.en) : null);

  const onTabKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const next = (active + (e.key === "ArrowRight" ? 1 : items.length - 1)) % items.length;
    setActive(next);
    document.getElementById(`${baseId}-tab-${next}`)?.focus();
  };

  return (
    <Card className="overflow-hidden">
      <div role="tablist" aria-label={t("tabs")} className="flex overflow-x-auto border-b border-border bg-surface-2" onKeyDown={onTabKey}>
        {items.map((it, i) => (
          <button
            key={it.id}
            id={`${baseId}-tab-${i}`}
            role="tab"
            type="button"
            aria-selected={i === active}
            aria-controls={`${baseId}-panel`}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            className={cn(
              "relative shrink-0 px-4 py-3.5 text-sm font-semibold transition-colors sm:px-6",
              i === active ? "text-primary" : "text-muted hover:text-foreground",
            )}
          >
            {it.tabLabel}
            {i === active && <span className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-primary" />}
          </button>
        ))}
      </div>

      <div id={`${baseId}-panel`} role="tabpanel" aria-labelledby={`${baseId}-tab-${active}`} className="grid gap-6 p-5 sm:p-8 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="primary">{item.meta}</Badge>
            <Badge tone="neutral">{item.topic}</Badge>
          </div>
          {item.setup && (
            <details open className="group rounded-lg border border-border bg-surface-2 p-4 text-sm">
              <summary className="cursor-pointer font-semibold">{t("showSetup")}</summary>
              <div className="mt-3 leading-relaxed text-muted">{item.setup}</div>
            </details>
          )}
          {item.instruction && <div className="text-sm italic text-muted">{item.instruction}</div>}
          <div className="text-base font-medium leading-relaxed sm:text-lg">{item.stem}</div>

          <fieldset key={item.id} disabled={answered}>
            <legend className="sr-only">{t("chooseAnswer")}</legend>
            <div className="space-y-2.5">
              {item.options.map((o) => {
                const selected = chosen === o.label;
                const right = answered && item.accepted.includes(o.label);
                const wrong = answered && selected && !right;
                return (
                  <label
                    key={o.label}
                    className={cn(
                      "flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-2.5 text-[15px] transition-colors",
                      !answered && "border-border hover:border-primary hover:bg-primary-tint/50 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                      right && "border-success bg-success-tint",
                      wrong && "border-error bg-error-tint",
                      answered && !right && !wrong && "border-border opacity-70",
                      answered && "cursor-default",
                    )}
                  >
                    <input
                      type="radio"
                      name={`${baseId}-${item.id}`}
                      value={o.label}
                      checked={selected}
                      onChange={() => setAnswers((a) => ({ ...a, [item.id]: o.label }))}
                      className="sr-only"
                    />
                    <span
                      className={cn(
                        "grid size-7 shrink-0 place-items-center rounded-full border text-xs font-bold",
                        right ? "border-success bg-success text-white dark:text-background" : wrong ? "border-error bg-error text-white dark:text-background" : "border-border text-muted",
                      )}
                      aria-hidden="true"
                    >
                      {right ? <Check className="size-4" /> : wrong ? <X className="size-4" /> : o.label}
                    </span>
                    <span className="flex-1">{o.content}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        </div>

        <div aria-live="polite" className="lg:border-l lg:border-border lg:pl-8">
          {!answered ? (
            <div className="flex h-full min-h-40 items-center justify-center rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted">
              {t("chooseAnswer")}
            </div>
          ) : (
            <div className="space-y-4">
              <p className={cn("flex items-center gap-2 text-lg font-bold", isCorrect ? "text-success" : "text-error")}>
                {isCorrect ? <Check className="size-5" aria-hidden="true" /> : <X className="size-5" aria-hidden="true" />}
                {isCorrect ? t("correct") : t("incorrect", { answer: item.accepted.join(" / ") })}
              </p>

              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">{t("explanation")}</h3>
                {hasBn && (
                  <div role="group" aria-label={t("language")} className="inline-flex rounded-lg border border-border p-0.5 text-xs font-semibold">
                    {(["en", "bn"] as const).map((l) => (
                      <button
                        key={l}
                        type="button"
                        aria-pressed={lang === l}
                        onClick={() => setLang(l)}
                        className={cn("rounded-md px-2.5 py-1", lang === l ? "bg-primary text-primary-foreground" : "text-muted hover:text-foreground")}
                      >
                        {l === "en" ? "EN" : "বাংলা"}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div lang={lang === "bn" && hasBn ? "bn" : "en"} className="leading-relaxed">
                {pick(item.explanation)}
              </div>
              {item.trick && (
                <div className="flex gap-3 rounded-lg bg-secondary-tint p-3.5 text-sm">
                  <Lightbulb className="mt-0.5 size-4 shrink-0 text-secondary" aria-hidden="true" />
                  <p><span className="font-semibold">{t("trick")}: </span>{pick(item.trick)}</p>
                </div>
              )}
              {item.trap && (
                <div className="flex gap-3 rounded-lg bg-warning-tint p-3.5 text-sm">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
                  <p><span className="font-semibold">{t("trap")}: </span>{pick(item.trap)}</p>
                </div>
              )}
              <Button variant="outline" size="sm" onClick={() => setAnswers((a) => ({ ...a, [item.id]: undefined }))}>
                <RotateCcw /> {t("tryAgain")}
              </Button>
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
