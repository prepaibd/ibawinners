import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { getPaper, listTopics } from "@/lib/api/content";
import { listTests } from "@/lib/api/tests";
import type { DemoTest } from "@/lib/demo";
import { l } from "@/lib/localize";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.nav");
  return { title: t("dashboard") };
}

export default async function DashboardPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [tests, topics] = await Promise.all([listTests(), listTopics()]);
  const titleOf = (id: string) => {
    const tt = tests.find((x) => x.id === id)!;
    return tt.subtitle ? `${l(tt.title, locale)} · ${l(tt.subtitle, locale)}` : l(tt.title, locale);
  };
  const demoIds = ["paper-iba-mba-2015-dec-s1", "paper-iba-mba-2015-dec-s2", "paper-iba-mba-2015-dec-s3", "topic-percent-profit", "topic-networks-routes"];
  const demoTests: DemoTest[] = [];
  for (const id of demoIds) {
    const tt = tests.find((x) => x.id === id);
    if (!tt) continue;
    const qs = [];
    for (const qid of tt.questionIds) {
      const q = (await getPaper(qid.split(":")[0]))?.questions[qid];
      if (q) qs.push({ id: q.id, sectionId: tt.kind === "topic" ? "topic" : q.sectionId, topicId: q.topicId, scored: q.scored, marks: q.marks, accepted: q.acceptedAnswers });
    }
    demoTests.push({ testId: id, title: titleOf(id), kind: tt.kind, durationMin: tt.durationMin, marking: tt.marking, questions: qs });
  }
  const starter = tests.find((x) => x.kind === "paper")!;
  return (
    <DashboardView
      topicNames={Object.fromEntries(topics.map((tp) => [tp.id, l(tp.name, locale)]))}
      demoTests={demoTests}
      starterTest={{ id: starter.id, title: titleOf(starter.id), minutes: starter.durationMin, questions: starter.questionIds.length }}
      testTitles={Object.fromEntries(tests.map((x) => [x.id, titleOf(x.id)]))}
    />
  );
}
