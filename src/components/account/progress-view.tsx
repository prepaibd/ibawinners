"use client";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { Link } from "@/i18n/navigation";
import { Meter } from "@/components/shared/meter";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatDate, formatDuration, fmtScore } from "@/lib/format";
import { accuracy, type Tally } from "@/lib/scoring";
import { aggregate, dayKey } from "@/lib/stats";
import { useAppState, useHydrated } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import type { Subject } from "@/types/content";

export function ProgressView({ topics, subjectNames }: { topics: { id: string; name: string; subject: Subject }[]; subjectNames: Record<Subject, string> }) {
  const t = useTranslations("progress");
  const hydrated = useHydrated();
  const attempts = useAppState((s) => s.attempts);
  const stats = useMemo(() => aggregate(attempts), [attempts]);

  if (!hydrated) return <div className="h-96 animate-pulse rounded-xl bg-surface-2" />;
  if (!attempts.length)
    return (
      <Card className="p-8 text-center">
        <h2 className="text-xl font-bold">{t("empty.title")}</h2>
        <p className="mx-auto mt-2 max-w-md text-muted">{t("empty.desc")}</p>
        <Link href="/papers" className={buttonVariants({ className: "mt-6" })}>{t("empty.cta")}</Link>
      </Card>
    );

  const bySubject: Partial<Record<Subject, Tally>> = {};
  const rows = topics
    .map((tp) => {
      const tl = stats.perTopic[tp.id];
      if (tl) {
        const s = (bySubject[tp.subject] ??= { correct: 0, wrong: 0, blank: 0, score: 0, max: 0 });
        s.correct += tl.correct; s.wrong += tl.wrong; s.blank += tl.blank;
      }
      return { ...tp, tl };
    })
    .filter((r) => r.tl)
    .sort((a, b) => accuracy(a.tl!) - accuracy(b.tl!));

  // Activity: last 12 weeks, columns = weeks, rows = weekdays
  const weeks = 12;
  const end = new Date();
  const start = new Date(end);
  start.setDate(end.getDate() - (weeks * 7 - 1) - end.getDay());
  const perDay = new Map<string, number>();
  attempts.forEach((a) => {
    const k = dayKey(new Date(a.submittedAt));
    perDay.set(k, (perDay.get(k) ?? 0) + 1);
  });
  const cells = Array.from({ length: weeks * 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    return { k: dayKey(d), n: perDay.get(dayKey(d)) ?? 0, future: d > end, label: formatDate(d.toISOString()) };
  });

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          [t("tests"), stats.tests],
          [t("accuracy"), `${stats.accuracy}%`],
          [t("answered"), stats.attempted],
          [t("streak"), t("days", { n: stats.streak })],
        ].map(([k, v]) => (
          <Card key={String(k)} className="p-4">
            <p className="text-xs text-muted">{k}</p>
            <p className="mt-1 font-display text-2xl font-bold tabular">{v}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <Card className="p-5 sm:p-6">
          <h2 className="text-lg font-bold">{t("bySubject")}</h2>
          <ul className="mt-4 space-y-4">
            {(Object.keys(subjectNames) as Subject[]).filter((s) => bySubject[s]).map((s) => {
              const v = accuracy(bySubject[s]!);
              return (
                <li key={s}>
                  <div className="mb-1.5 flex justify-between text-sm">
                    <span className="font-medium">{subjectNames[s]}</span>
                    <span className="text-muted tabular">{v}%</span>
                  </div>
                  <Meter value={v} label={subjectNames[s]} className="h-2.5" />
                </li>
              );
            })}
          </ul>
        </Card>
        <Card className="p-5 sm:p-6">
          <h2 className="text-lg font-bold">{t("activity")}</h2>
          <p className="text-sm text-muted">{t("activityHint", { weeks })}</p>
          <div className="mt-4 overflow-x-auto">
            <div className="grid w-max grid-flow-col grid-rows-7 gap-1">
              {cells.map((c) => (
                <span
                  key={c.k}
                  title={`${c.label}: ${c.n}`}
                  className={cn("size-4 rounded-[3px] sm:size-5", c.future ? "bg-transparent" : c.n === 0 ? "bg-surface-2" : c.n === 1 ? "bg-primary/45" : "bg-primary")}
                />
              ))}
            </div>
          </div>
          <p className="sr-only">{t("activeDays", { n: stats.activeDays.size })}</p>
        </Card>
      </div>

      <Card className="p-5 sm:p-6">
        <h2 className="text-lg font-bold">{t("topics")}</h2>
        <p className="text-sm text-muted">{t("topicsHint")}</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="pb-2 font-medium">{t("topic")}</th>
                <th className="pb-2 text-right font-medium">{t("correctOf")}</th>
                <th className="w-1/3 pb-2 pl-4 font-medium">{t("accuracy")}</th>
                <th className="pb-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => {
                const v = accuracy(r.tl!);
                return (
                  <tr key={r.id}>
                    <td className="py-3">
                      <Link href={`/study/${r.id}`} className="font-medium hover:text-primary">{r.name}</Link>
                      <p className="text-xs text-muted">{subjectNames[r.subject]}</p>
                    </td>
                    <td className="py-3 text-right tabular">{r.tl!.correct}/{r.tl!.correct + r.tl!.wrong + r.tl!.blank}</td>
                    <td className="py-3 pl-4"><div className="flex items-center gap-2"><Meter value={v} label={r.name} /><span className="w-10 text-right text-xs tabular">{v}%</span></div></td>
                    <td className="py-3 pl-3 text-right">
                      {r.subject !== "writing" && <Link href={`/test/topic-${r.id}`} className="text-xs font-semibold text-primary hover:underline">{t("practise")}</Link>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <h2 className="text-lg font-bold">{t("history")}</h2>
        <ul className="mt-3 divide-y divide-border">
          {attempts.map((a) => (
            <li key={a.id}>
              <Link href={`/results/${a.testId}`} className="flex items-center gap-3 py-3 hover:text-primary">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{a.testTitle}</p>
                  <p className="text-xs text-muted">
                    {formatDate(a.submittedAt)} · {formatDuration(a.timeUsedSec)}
                    {a.demo && <Badge tone="accent" className="ml-2">{t("sample")}</Badge>}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold tabular">{fmtScore(a.score.score)}/{fmtScore(a.score.max)}</p>
                  <p className="text-xs text-muted tabular">{accuracy(a.score)}%</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
