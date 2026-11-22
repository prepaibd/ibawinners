import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";
import { Faq } from "@/components/landing/faq";
import { Features } from "@/components/landing/features";
import { FinalCta } from "@/components/landing/final-cta";
import { Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { PricingPreview } from "@/components/landing/pricing-preview";
import { Programs } from "@/components/landing/programs";
import { SampleQuestions } from "@/components/landing/sample-questions";
import { Stats } from "@/components/landing/stats";
import { getPaper, listPapers, listTopics } from "@/lib/api/content";

const PREVIEW_PAPER = "iba-mba-2015-dec";
const PREVIEW_QUESTION = `${PREVIEW_PAPER}:2-32`;

export default async function LandingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [papers, topics, paper] = await Promise.all([listPapers(), listTopics(), getPaper(PREVIEW_PAPER)]);
  const preview = paper?.questions[PREVIEW_QUESTION];
  if (!paper || !preview) notFound();

  const mcqCount = Object.values(paper.questions).filter((q) => q.type !== "essay").length;
  const paperCounts = {
    bba: papers.filter((p) => p.program === "bba").length,
    mba: papers.filter((p) => p.program === "mba").length,
  };

  return (
    <>
      <SiteHeader />
      <main id="main">
        <Hero previewQuestion={preview} total={mcqCount} />
        <Stats questionCount={mcqCount} topicCount={topics.length} />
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
