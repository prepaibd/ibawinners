"use client";
import { ArrowRight, BookOpen, CalendarDays, CheckCircle2, FileText, Flame, PlayCircle, Sparkles, Target, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { Link } from "@/i18n/navigation";
import { Meter } from "@/components/shared/meter";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { generateDemoAttempts, type DemoTest } from "@/lib/demo";
import { formatDate, fmtScore } from "@/lib/format";
import { accuracy } from "@/lib/scoring";
import { aggregate } from "@/lib/stats";
import { actions, useAppState, useHydrated } from "@/lib/store/app-store";

export function DashboardView({
  topicNames,
  demoTests,
  starterTest,
  testTitles,
}: {
  topicNames: Record<string, string>;
  demoTests: DemoTest[];
  starterTest: { id: string; title: string; minutes: number; questions: number };
  testTitles: Record<string, string>;
}) {
  const t = useTranslations("dashboard");
  const hydrated = useHydrated();
  const user = useAppState((s) => s.user);
  const attempts = useAppState((s) => s.attempts);
  const drafts = useAppState((s) => s.drafts);
  const stats = useMemo(() => aggregate(attempts), [attempts]);
  const hasDemo = attempts.some((a) => a.demo);

  if (!hydrated) return <div className="h-[60vh] animate-pulse rounded-xl bg-surface-2" />;

  const hour = new Date().getHours();
  const greet = hour < 12 ? t("morning") : hour < 17 ? t("afternoon") : t("evening");
  const firstName = user?.name.split(" ")[0];
  const daysLeft = user?.targetDate ? Math.ceil((new Date(user.targetDate).getTime() - Date.now()) / 86_400_000) : null;
  const draft = Object.values(drafts).find((d) => d.endsAt > Date.now());
  const weak = Object.entries(stats.perTopic)
    .map(([id, tl]) => ({ id, name: topicNames[id] ?? id, acc: accuracy(tl), att: tl.correct + tl.wrong }))
    .filter((x) => x.att >= 2)
    .sort((a, b) => a.acc - b.acc)
    .slice(0, 5);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">{firstName ? t("greetingName", { greet, name: firstName }) : t("greeting", { greet })}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-muted">
            {user && <Badge tone="primary">{user.program.toUpperCase()}</Badge>}
            {daysLeft !== null && daysLeft >= 0 ? (
              <span className="inline-flex items-center gap-1.5 text-sm"><CalendarDays className="size-4" aria-hidden="true" />{t("daysLeft", { n: daysLeft })}</span>
            ) : (
              <span className="text-sm">{t("subtitle")}</span>
            )}
          </p>
        </div>
        {!user && (
          <Link href="/signup" className={buttonVariants({ variant: "outline", size: "sm" })}>{t("saveProgress")}</Link>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { Icon: FileText, label: t("stats.tests"), value: stats.tests, tone: "text-primary bg-primary-tint" },
          { Icon: Target, label: t("stats.accuracy"), value: `${stats.accuracy}%`, tone: "text-secondary bg-secondary-tint" },
          { Icon: CheckCircle2, label: t("stats.solved"), value: stats.attempted, tone: "text-success bg-success-tint" },
          { Icon: Flame, label: t("stats.streak"), value: t("stats.days", { n: stats.streak }), tone: "text-warning bg-accent-tint" },
        ].map(({ Icon, label, value, tone }) => (
          <Card key={label} className="flex items-center gap-3 p-4">
            <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${tone}`}><Icon className="size-5" aria-hidden="true" /></span>
            <div className="min-w-0">
              <p className="truncate text-xs text-muted">{label}</p>
              <p className="font-display text-xl font-bold tabular">{value}</p>
            </div>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card className="relative overflow-hidden p-6">
          <div aria-hidden="true" className="absolute -right-10 -top-10 size-40 rounded-full bg-primary-tint" />
          <div className="relative">
            <p className="text-sm font-semibold text-primary">{draft ? t("continue.resumeLabel") : t("continue.label")}</p>
            <h2 className="mt-1 text-xl font-bold">{draft ? testTitles[draft.testId] ?? draft.testId : starterTest.title}</h2>
            <p className="mt-1 text-sm text-muted">
              {draft
                ? t("continue.progress", { answered: Object.values(draft.answers).filter(Boolean).length })
                : t("continue.meta", { questions: starterTest.questions, minutes: starterTest.minutes })}
            </p>
            <Link href={`/test/${draft ? draft.testId : starterTest.id}`} className={buttonVariants({ className: "mt-5" })}>
              <PlayCircle /> {draft ? t("continue.resume") : t("continue.start")}
            </Link>
          </div>
        </Card>
        <Card className="p-6">
          <h2 className="text-lg font-bold">{t("quick.title")}</h2>
          <ul className="mt-3 divide-y divide-border">
            {[
              { href: "/papers", Icon: FileText, label: t("quick.papers") },
              { href: "/practice", Icon: Target, label: t("quick.practice") },
              { href: "/study", Icon: BookOpen, label: t("quick.study") },
            ].map(({ href, Icon, label }) => (
              <li key={href}>
                <Link href={href} className="flex items-center gap-3 py-3 text-sm font-medium hover:text-primary">
                  <Icon className="size-4 text-muted" aria-hidden="true" />
                  <span className="flex-1">{label}</span>
                  <ArrowRight className="size-4 text-muted" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {attempts.length === 0 ? (
        <Card className="p-8 text-center">
          <Sparkles className="mx-auto size-8 text-accent" aria-hidden="true" />
          <h2 className="mt-3 text-xl font-bold">{t("empty.title")}</h2>
          <p className="mx-auto mt-2 max-w-md text-muted">{t("empty.desc")}</p>
          <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
            <Link href={`/test/${starterTest.id}`} className={buttonVariants()}>{t("empty.start")}</Link>
            <Button variant="outline" onClick={() => actions.addAttempts(generateDemoAttempts(demoTests))}>{t("empty.demo")}</Button>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">{t("weak.title")}</h2>
              <Link href="/progress" className="text-sm font-semibold text-primary hover:underline">{t("seeAll")}</Link>
            </div>
            {weak.length === 0 ? (
              <p className="mt-4 text-sm text-muted">{t("weak.none")}</p>
            ) : (
              <ul className="mt-4 space-y-4">
                {weak.map((w) => (
                  <li key={w.id}>
                    <div className="mb-1.5 flex items-center justify-between gap-3">
                      <span className="truncate text-sm font-medium">{w.name}</span>
                      <span className="flex shrink-0 items-center gap-3">
                        <span className="text-xs text-muted tabular">{w.acc}%</span>
                        <Link href={`/test/topic-${w.id}`} className="text-xs font-semibold text-primary hover:underline">{t("weak.practise")}</Link>
                      </span>
                    </div>
                    <Meter value={w.acc} label={w.name} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card className="p-6">
            <h2 className="text-lg font-bold">{t("recent.title")}</h2>
            <ul className="mt-3 divide-y divide-border">
              {attempts.slice(0, 5).map((a) => (
                <li key={a.id}>
                  <Link href={`/results/${a.testId}`} className="flex items-center gap-3 py-3 hover:text-primary">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{a.testTitle}</p>
                      <p className="text-xs text-muted">{formatDate(a.submittedAt)}{a.demo ? ` · ${t("sample")}` : ""}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold tabular">{fmtScore(a.score.score)}/{fmtScore(a.score.max)}</p>
                      <p className="text-xs text-muted tabular">{accuracy(a.score)}%</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
            {hasDemo && (
              <Button variant="ghost" size="sm" className="mt-2 text-muted" onClick={() => actions.clearDemoAttempts()}>
                <Trash2 /> {t("clearDemo")}
              </Button>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
