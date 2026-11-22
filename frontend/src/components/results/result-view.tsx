"use client";
import { ArrowRight, BookOpenCheck, Clock, RotateCcw, Target } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { Meter, Ring } from "@/components/shared/meter";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatDate, formatDuration, fmtScore } from "@/lib/format";
import { accuracy } from "@/lib/scoring";
import { useAppState, useHydrated } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import type { ReviewQuestion, RunnerGroup } from "@/components/exam/payload";
import { LazyAskAiPanel } from "@/components/ai/lazy";
import type { AskAiTarget } from "@/components/ai/chips";
import { ReportDialog } from "@/components/ai/report-dialog";
import { LangToggle, outcomeOf, ReviewCard, type Lang, type Outcome } from "./review-card";

type Filter = "all" | "wrong" | "blank" | "flagged" | "correct";

export function ResultView({
  testId,
  title,
  subtitle,
  marking,
  questions,
  groups,
  sectionNames,
  topicNames,
}: {
  testId: string;
  title: string;
  subtitle: string;
  marking: { wrong: number };
  questions: ReviewQuestion[];
  groups: Record<string, RunnerGroup>;
  sectionNames: Record<string, string>;
  topicNames: Record<string, string>;
}) {
  const t = useTranslations("results");
  const hydrated = useHydrated();
  const attempts = useAppState((s) => s.attempts);
  const mine = useMemo(() => attempts.filter((a) => a.testId === testId), [attempts, testId]);
  const [which, setWhich] = useState(0);
  const [filter, setFilter] = useState<Filter>("all");
  const [lang, setLang] = useState<Lang>("en");
  const [ai, setAi] = useState<AskAiTarget | null>(null);
  const [reportFor, setReportFor] = useState<{ id: string; title: string; reason?: "ai_wrong" } | null>(null);
  const attempt = mine[which];

  if (!hydrated) return <div className="h-96 animate-pulse rounded-xl bg-surface-2" />;
  if (!attempt)
    return (
      <Card className="mx-auto max-w-lg p-8 text-center">
        <h1 className="text-2xl font-bold">{t("empty.title")}</h1>
        <p className="mt-2 text-muted">{t("empty.desc")}</p>
        <Link href={`/test/${testId}`} className={buttonVariants({ className: "mt-6" })}>{t("empty.cta")}</Link>
      </Card>
    );

  const s = attempt.score;
  const pct = s.max ? Math.round((Math.max(0, s.score) / s.max) * 100) : 0;
  const acc = accuracy(s);
  const lost = Math.abs(s.wrong * marking.wrong);
  const topics = Object.entries(s.perTopic)
    .map(([id, tl]) => ({ id, name: topicNames[id] ?? id, acc: accuracy(tl), att: tl.correct + tl.wrong, ...tl }))
    .sort((a, b) => a.acc - b.acc || b.wrong - a.wrong);
  const weakest = topics.find((x) => x.att > 0 && x.acc < 70);

  const counts: Record<Filter, number> = { all: questions.length, wrong: 0, blank: 0, flagged: attempt.flagged.length, correct: 0 };
  const outcomes = new Map<string, Outcome>();
  for (const q of questions) {
    const o = outcomeOf(q, attempt.answers[q.id]);
    outcomes.set(q.id, o);
    if (o === "wrong" || o === "blank" || o === "correct") counts[o]++;
  }
  const visible = questions
    .map((q, i) => ({ q, i }))
    .filter(({ q }) => filter === "all" || (filter === "flagged" ? attempt.flagged.includes(q.id) : outcomes.get(q.id) === filter));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-primary">{subtitle}</p>
          <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
          <p className="mt-1 text-sm text-muted">
            {t("submittedOn", { date: formatDate(attempt.submittedAt) })}
            {attempt.demo && <Badge tone="accent" className="ml-2">{t("sample")}</Badge>}
          </p>
        </div>
        {mine.length > 1 && (
          <label className="text-sm">
            <span className="mr-2 text-muted">{t("attempt")}</span>
            <select value={which} onChange={(e) => setWhich(Number(e.target.value))} className="h-10 rounded-lg border border-border bg-surface px-2">
              {mine.map((a, i) => (
                <option key={a.id} value={i}>{i === 0 ? t("latest") : formatDate(a.submittedAt)} · {fmtScore(a.score.score)}</option>
              ))}
            </select>
          </label>
        )}
      </div>

      <Card className="grid gap-6 p-6 sm:grid-cols-[auto_1fr] sm:items-center sm:p-8">
        <Ring value={pct} size={140}>
          <div>
            <p className="font-display text-3xl font-extrabold tabular">{fmtScore(s.score)}</p>
            <p className="text-xs text-muted">{t("outOf", { max: fmtScore(s.max) })}</p>
          </div>
        </Ring>
        <div>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              [t("correct"), s.correct, "text-success"],
              [t("wrong"), s.wrong, "text-error"],
              [t("skipped"), s.blank, "text-muted"],
              [t("accuracy"), `${acc}%`, "text-primary"],
            ].map(([k, v, c]) => (
              <div key={String(k)} className="rounded-xl bg-surface-2 p-3">
                <dt className="text-xs text-muted">{k}</dt>
                <dd className={cn("mt-0.5 font-display text-2xl font-bold tabular", String(c))}>{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
            <span className="inline-flex items-center gap-1.5"><Clock className="size-4" aria-hidden="true" />{t("timeUsed", { time: formatDuration(attempt.timeUsedSec) })}</span>
            {lost > 0 && <span className="text-error">{t("negative", { n: fmtScore(lost) })}</span>}
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link href={`/test/${testId}`} className={buttonVariants({ variant: "outline" })}><RotateCcw /> {t("retake")}</Link>
            {counts.wrong + counts.blank > 0 && (
              <Link href={`/solve/${testId}?retry=${attempt.id}`} className={buttonVariants({ variant: "outline" })}>
                <BookOpenCheck /> {t("practiseMistakes", { n: counts.wrong + counts.blank })}
              </Link>
            )}
            {weakest && (
              <Link href={`/test/topic-${weakest.id}`} className={buttonVariants()}>
                <Target /> {t("practiseWeak", { topic: weakest.name })}
              </Link>
            )}
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {Object.keys(s.perSection).length > 1 && (
          <Card className="p-5 sm:p-6">
            <h2 className="text-lg font-bold">{t("bySection")}</h2>
            <table className="mt-4 w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="pb-2 font-medium">{t("section")}</th>
                  <th className="pb-2 text-right font-medium">{t("score")}</th>
                  <th className="pb-2 text-right font-medium">{t("accuracy")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {Object.entries(s.perSection).map(([id, tl]) => (
                  <tr key={id}>
                    <td className="py-2.5">{sectionNames[id] ?? id}</td>
                    <td className="py-2.5 text-right tabular">{fmtScore(tl.score)} / {fmtScore(tl.max)}</td>
                    <td className="py-2.5 text-right tabular">{accuracy(tl)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        )}
        <Card className={cn("p-5 sm:p-6", Object.keys(s.perSection).length <= 1 && "lg:col-span-2")}>
          <h2 className="text-lg font-bold">{t("byTopic")}</h2>
          <p className="text-sm text-muted">{t("byTopicHint")}</p>
          <ul className="mt-4 space-y-3">
            {topics.map((tp) => (
              <li key={tp.id}>
                <div className="mb-1 flex items-center justify-between gap-3 text-sm">
                  <Link href={`/study/${tp.id}`} className="truncate font-medium hover:text-primary">{tp.name}</Link>
                  <span className="shrink-0 text-xs text-muted tabular">{tp.correct}/{tp.correct + tp.wrong + tp.blank} · {tp.att ? `${tp.acc}%` : "—"}</span>
                </div>
                <Meter value={tp.att ? tp.acc : 0} label={tp.name} />
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <section aria-labelledby="review-h" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="review-h" className="text-xl font-bold">{t("reviewTitle")}</h2>
          <LangToggle lang={lang} setLang={setLang} />
        </div>
        <div role="group" aria-label={t("filter")} className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {(["all", "wrong", "blank", "flagged", "correct"] as const).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className={cn("h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium", filter === f ? "border-primary bg-primary text-primary-foreground" : "border-border bg-surface hover:bg-surface-2")}
            >
              {t(`filters.${f}`)} <span className="tabular opacity-80">{counts[f]}</span>
            </button>
          ))}
        </div>
        {visible.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-8 text-center text-muted">{t("noneInFilter")}</p>
        ) : (
          visible.map(({ q, i }) => (
            <ReviewCard
              key={q.id}
              q={q}
              index={i + 1}
              group={groups[q.groupId]}
              chosen={attempt.answers[q.id]}
              essay={attempt.essays[q.id]}
              lang={lang}
              onAskAi={() => setAi({ context: q.ai, title: `${t("review.q", { n: i + 1 })} · ${subtitle || title}`, chosen: attempt.answers[q.id] ?? null })}
              onReport={() => setReportFor({ id: q.id, title: t("review.q", { n: i + 1 }) })}
            />
          ))
        )}
        <div className="flex justify-center pt-2">
          <Link href="/dashboard" className={buttonVariants({ variant: "link" })}>{t("toDashboard")} <ArrowRight /></Link>
        </div>
      </section>

      <LazyAskAiPanel
        target={ai}
        onClose={() => setAi(null)}
        onReport={() => {
          const id = ai?.context.questionId;
          const ttl = ai?.title ?? "";
          setAi(null);
          if (id) setReportFor({ id, title: ttl, reason: "ai_wrong" });
        }}
      />
      <ReportDialog questionId={reportFor?.id ?? null} title={reportFor?.title} defaultReason={reportFor?.reason} onClose={() => setReportFor(null)} />
    </div>
  );
}
