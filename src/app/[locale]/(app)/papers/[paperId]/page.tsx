import type { Metadata } from "next";
import { ChevronLeft, Clock, FileText, PlayCircle, Scale } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { BestScore } from "@/components/shared/best-score";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getPaper, listPapers, listTopics } from "@/lib/api/content";
import { listTests } from "@/lib/api/tests";
import { formatMinutes, fmtScore } from "@/lib/format";
import { l } from "@/lib/localize";
import { routing } from "@/i18n/routing";

export const dynamicParams = false;

export async function generateStaticParams() {
  const papers = await listPapers();
  return routing.locales.flatMap((locale) => papers.map((p) => ({ locale, paperId: p.id })));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; paperId: string }> }): Promise<Metadata> {
  const { locale, paperId } = await params;
  const p = await getPaper(paperId);
  return { title: p ? l(p.title, locale) : undefined };
}

export default async function PaperPage({ params }: { params: Promise<{ locale: string; paperId: string }> }) {
  const { locale, paperId } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("papers");
  const paper = await getPaper(paperId);
  if (!paper) notFound();
  const tests = await listTests();
  const topics = new Map((await listTopics()).map((tp) => [tp.id, l(tp.name, locale)]));
  const full = tests.find((x) => x.id === `paper-${paper.id}`)!;

  return (
    <div className="space-y-6">
      <Link href="/papers" className="inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-foreground">
        <ChevronLeft className="size-4" aria-hidden="true" /> {t("back")}
      </Link>
      <Card className="p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="primary">{paper.program.toUpperCase()}</Badge>
          {paper.access === "free" ? <Badge tone="success">{t("free")}</Badge> : <Badge tone="accent">{t("premium")}</Badge>}
        </div>
        <h1 className="mt-3 text-2xl font-bold sm:text-3xl">{l(paper.title, locale)}</h1>
        <dl className="mt-5 grid gap-3 sm:grid-cols-3">
          {[
            { Icon: FileText, k: t("meta.questions"), v: t("meta.questionsValue", { mcq: paper.parts.mcq, total: paper.questionCount }) },
            { Icon: Clock, k: t("meta.time"), v: formatMinutes(paper.durationMin) },
            { Icon: Scale, k: t("meta.marking"), v: t("meta.markingValue", { c: fmtScore(paper.marking.correct), w: fmtScore(paper.marking.wrong) }) },
          ].map(({ Icon, k, v }) => (
            <div key={k} className="flex items-start gap-3 rounded-xl bg-surface-2 p-3">
              <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <dt className="text-xs text-muted">{k}</dt>
                <dd className="text-sm font-semibold">{v}</dd>
              </div>
            </div>
          ))}
        </dl>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Link href={`/test/${full.id}`} className={buttonVariants({ size: "lg" })}>
            <PlayCircle /> {t("startFull")}
          </Link>
          <BestScore testIds={[full.id]} />
        </div>
      </Card>

      <section aria-labelledby="sections-h">
        <h2 id="sections-h" className="mb-1 text-xl font-bold">{t("sectionsTitle")}</h2>
        <p className="mb-4 text-sm text-muted">{t("sectionsHint")}</p>
        <div className="grid gap-4 md:grid-cols-2">
          {paper.sectionsFull.map((s) => {
            const test = tests.find((x) => x.id === `paper-${paper.id}-s${s.no}`)!;
            const ids = s.groupIds.flatMap((g) => paper.groups[g].questionIds);
            const topicCounts = new Map<string, number>();
            ids.forEach((id) => {
              const tid = paper.questions[id].topicId;
              if (tid) topicCounts.set(tid, (topicCounts.get(tid) ?? 0) + 1);
            });
            return (
              <Card key={s.id} className="flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-muted">{t("sectionN", { n: s.no })}</p>
                    <h3 className="text-lg font-bold">{l(s.name, locale)}</h3>
                  </div>
                  <BestScore testIds={[test.id]} />
                </div>
                <p className="mt-1 text-sm text-muted">{t("sectionMeta", { n: ids.length, time: formatMinutes(test.durationMin) })}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {[...topicCounts.entries()].sort((a, b) => b[1] - a[1]).map(([tid, n]) => (
                    <Link key={tid} href={`/study/${tid}`} className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-medium hover:bg-primary-tint hover:text-primary">
                      {topics.get(tid)} · {n}
                    </Link>
                  ))}
                </div>
                <Link href={`/test/${test.id}`} className={buttonVariants({ variant: "outline", className: "mt-5 self-start" })}>
                  {t("practiseSection")}
                </Link>
              </Card>
            );
          })}
        </div>
      </section>
    </div>
  );
}
