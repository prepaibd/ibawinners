import { setRequestLocale } from "next-intl/server";
import { Faq } from "@/components/landing/faq";
import { Features } from "@/components/landing/features";
import { FinalCta } from "@/components/landing/final-cta";
import { Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { PricingPreview } from "@/components/landing/pricing-preview";
import { Programs } from "@/components/landing/programs";
import { SampleQuestions } from "@/components/landing/sample-questions";
import { Stats } from "@/components/landing/stats";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import type { HeroPreviewQuestion } from "@/components/landing/exam-preview";
import { listExams } from "@/lib/api/exams";
import { searchQuestions } from "@/lib/api/questions";
import { getTaxonomyTree } from "@/lib/api/taxonomy";

export const dynamic = "force-dynamic";

const FALLBACK_PREVIEW: HeroPreviewQuestion = {
  number: 32,
  stem: "In a box, there are 60 more black marbles than red marbles. If the number of red marbles is 40% of the total number of marbles, what is the total number of marbles?",
  options: [
    { label: "A", text: "200" },
    { label: "B", text: "250" },
    { label: "C", text: "300" },
    { label: "D", text: "350" },
    { label: "E", text: "400" },
  ],
  highlightedOption: "C",
};

export default async function LandingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [exams, tree, qSample] = await Promise.all([
    listExams().catch(() => []),
    getTaxonomyTree().catch(() => null),
    searchQuestions({
      subject: "mathematics",
      answerType: "single_choice",
      difficulty: "medium",
      hasImage: false,
      limit: 5,
    }).catch(() => null),
  ]);

  const totalQuestions =
    tree?.subjects.reduce((sum, s) => sum + s.questionCount, 0) || 3125;
  const totalTopics =
    tree?.subjects.reduce(
      (sum, s) => sum + s.modules.reduce((ms, m) => ms + m.topics.length, 0),
      0,
    ) || 91;

  const paperCounts = {
    bba: exams.filter((p) => p.program === "bba").length,
    mba: exams.filter((p) => p.program === "mba").length,
  };

  const liveQ = qSample?.items.find((q) => q.stem.trim().length > 20 && q.options.length >= 4);
  const preview: HeroPreviewQuestion = liveQ
    ? {
        number: liveQ.number ?? 12,
        stem: liveQ.stem,
        options: liveQ.options,
        highlightedOption: liveQ.options[1]?.label,
      }
    : FALLBACK_PREVIEW;

  return (
    <>
      <SiteHeader />
      <main id="main">
        <Hero previewQuestion={preview} total={75} />
        <Stats questionCount={totalQuestions} topicCount={totalTopics} />
        <Programs paperCounts={paperCounts} />
        <Features />
        <SampleQuestions />
        <HowItWorks />
        <PricingPreview />
        <Faq />
        <FinalCta />
      </main>
      <SiteFooter />
    </>
  );
}
