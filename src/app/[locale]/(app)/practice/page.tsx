import type { Metadata } from "next";
import { Clock, PlayCircle } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { PageHeader } from "@/components/app/page-header";
import { BestScore } from "@/components/shared/best-score";
import { SUBJECTS } from "@/components/study/subject";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { listTests } from "@/lib/api/tests";
import { formatMinutes } from "@/lib/format";
import { l } from "@/lib/localize";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("practice");
  return { title: t("title") };
}

export default async function PracticePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("practice");
  const ts = await getTranslations("subjects");
  const tests = await listTests();
  const topicTests = tests.filter((x) => x.kind === "topic");
  const mocks = tests.filter((x) => x.kind === "paper");

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <section aria-labelledby="mocks-h" className="mb-10">
        <h2 id="mocks-h" className="mb-4 text-xl font-bold">{t("mocksTitle")}</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {mocks.map((m) => (
            <Card key={m.id} className="flex flex-col p-5 sm:p-6">
              <div className="flex items-center gap-2">
                <Badge tone="primary">{m.program?.toUpperCase()}</Badge>
                <Badge tone="neutral">{t("fullLength")}</Badge>
              </div>
              <h3 className="mt-3 text-lg font-bold">{l(m.title, locale)}</h3>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
                <Clock className="size-4" aria-hidden="true" /> {formatMinutes(m.durationMin)} · {t("questions", { n: m.questionIds.length })}
              </p>
              <div className="mt-5 flex items-center justify-between">
                <BestScore testIds={[m.id]} />
                <Link href={`/test/${m.id}`} className={buttonVariants()}><PlayCircle /> {t("startMock")}</Link>
              </div>
            </Card>
          ))}
          <Card className="flex flex-col justify-center border-dashed p-6 text-center">
            <p className="font-semibold">{t("moreMocks")}</p>
            <p className="mt-1 text-sm text-muted">{t("moreMocksDesc")}</p>
          </Card>
        </div>
      </section>

      <section aria-labelledby="topics-h">
        <h2 id="topics-h" className="text-xl font-bold">{t("topicsTitle")}</h2>
        <p className="mb-4 text-sm text-muted">{t("topicsHint")}</p>
        <div className="space-y-8">
          {SUBJECTS.filter((s) => topicTests.some((x) => x.subject === s.id)).map(({ id, Icon, tone }) => (
            <div key={id}>
              <h3 className="mb-3 flex items-center gap-2 font-semibold">
                <span className={`grid size-8 place-items-center rounded-lg ${tone}`}><Icon className="size-4" aria-hidden="true" /></span>
                {ts(id)}
              </h3>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {topicTests.filter((x) => x.subject === id).map((tt) => (
                  <Card key={tt.id} className="group relative flex flex-col p-4 transition-shadow hover:shadow-md">
                    <p className="font-semibold">{l(tt.title, locale)}</p>
                    <p className="mt-1 text-xs text-muted">{t("quizMeta", { n: tt.questionIds.length, time: formatMinutes(tt.durationMin) })}</p>
                    <div className="mt-3 flex items-center justify-between">
                      <BestScore testIds={[tt.id]} mode="accuracy" />
                      <Link href={`/test/${tt.id}`} className="text-sm font-semibold text-primary after:absolute after:inset-0">{t("start")}</Link>
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
