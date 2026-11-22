import { ArrowRight } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { MathText } from "@/components/shared/math-text";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { getQuestionsWithContext, listTopics } from "@/lib/api/content";
import { l } from "@/lib/localize";
import type { Localized } from "@/types/content";
import { SectionHeading } from "./section-heading";
import { SampleQuestionWidget, type LocalizedNode, type SampleItem } from "./sample-question-widget";

const SAMPLE_IDS = ["iba-mba-2015-dec:1-2", "iba-mba-2015-dec:2-53", "iba-mba-2015-dec:3-71"];

const node = (v: Localized | undefined | null): LocalizedNode | undefined =>
  v ? { en: <MathText text={v.en} />, ...(v.bn ? { bn: <MathText text={v.bn} /> } : {}) } : undefined;

export async function SampleQuestions() {
  const t = await getTranslations("landing.sample");
  const locale = await getLocale();
  const [rows, topics] = await Promise.all([getQuestionsWithContext(SAMPLE_IDS), listTopics()]);
  const topicName = new Map(topics.map((tp) => [tp.id, l(tp.name, locale)]));

  const items: SampleItem[] = rows.map(({ question: q, group, sectionName }) => ({
    id: q.id,
    tabLabel: l(sectionName, locale).split(/ & | and /)[0],
    meta: `${l(sectionName, locale)} · Q${q.number}`,
    topic: (q.topicId && topicName.get(q.topicId)) || "",
    instruction: group.instruction ? <MathText text={group.instruction} /> : undefined,
    setup: group.stimulus.passage ? <MathText as="div" text={group.stimulus.passage} /> : undefined,
    stem: <MathText text={q.stem} />,
    options: (q.options.length ? q.options : group.sharedOptions ?? []).map((o) => ({ label: o.label, content: <MathText text={o.text} /> })),
    accepted: q.acceptedAnswers,
    explanation: node(q.solution.explanation) ?? null,
    trick: node(q.solution.trick),
    trap: node(q.solution.trap),
  }));

  return (
    <section id="try" aria-labelledby="try-heading" className="scroll-mt-20 py-16 sm:py-24">
      <Container>
        <SectionHeading id="try-heading" title={t("title")} subtitle={t("subtitle")} />
        <div className="mt-10">
          <SampleQuestionWidget items={items} />
        </div>
        <div className="mt-6 text-center">
          <Link href="/papers/iba-mba-2015-dec" className={buttonVariants({ variant: "link" })}>
            {t("more")} <ArrowRight />
          </Link>
        </div>
      </Container>
    </section>
  );
}
