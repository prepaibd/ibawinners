import { ArrowRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { MathText } from "@/components/shared/math-text";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { SectionHeading } from "./section-heading";
import { SampleQuestionWidget, type SampleItem } from "./sample-question-widget";

const PUBLIC_SHOWCASE: SampleItem[] = [
  {
    id: "sample-math",
    tabLabel: "Mathematics",
    meta: "Mathematics · Percentages & Ratios",
    topic: "Percentages & Profit-Loss",
    stem: (
      <MathText text="In a box, there are 60 more black marbles than red marbles. If the number of red marbles is 40% of the total number of marbles, how many marbles are in the box?" />
    ),
    options: [
      { label: "A", content: "200" },
      { label: "B", content: "250" },
      { label: "C", content: "300" },
      { label: "D", content: "350" },
      { label: "E", content: "400" },
    ],
    accepted: ["C"],
    explanation: {
      en: (
        <MathText text="If red marbles make up $40\%$ of the total, then black marbles make up $60\%$. The difference is $60\% - 40\% = 20\%$ of the total, which equals $60$. Therefore, total marbles $= \frac{60}{0.20} = 300$." />
      ),
      bn: (
        <MathText text="লাল মার্বেল $40\%$ হলে কালো মার্বেল হবে $60\%$। এদের পার্থক্য $60\% - 40\% = 20\%$, যা $60$-এর সমান। সুতরাং মোট মার্বেল $= \frac{60}{0.20} = 300$।" />
      ),
    },
    trick: {
      en: <MathText text="Whenever $20\% = 60$, multiply by $5$ to get $100\% = 300$ in 3 seconds." />,
      bn: <MathText text="$20\% = 60$ হলে সরাসরি $5$ দিয়ে গুণ করলে $100\% = 300$ পাওয়া যায়।" />,
    },
  },
  {
    id: "sample-lang",
    tabLabel: "Language",
    meta: "Language · Vocabulary",
    topic: "Synonyms & Usage",
    stem: (
      <MathText text="Choose the word closest in meaning to the underlined word: She was <u>averse</u> to taking unnecessary financial risks." />
    ),
    options: [
      { label: "A", content: "Reluctant" },
      { label: "B", content: "Eager" },
      { label: "C", content: "Indifferent" },
      { label: "D", content: "Accustomed" },
      { label: "E", content: "Oblivious" },
    ],
    accepted: ["A"],
    explanation: {
      en: "Averse means having a strong dislike of or opposition to something — closest to reluctant.",
      bn: "Averse অর্থ কোনো কিছুর প্রতি অনিচ্ছা বা অনাগ্রহ — যার সবচেয়ে কাছাকাছি অর্থ Reluctant (অনিচ্ছুক)।",
    },
    trap: {
      en: "Do not confuse averse (reluctant) with adverse (harmful or unfavorable).",
      bn: "Averse (অনিচ্ছুক) এবং Adverse (প্রতিকূল/ক্ষতিকর) শব্দ দুটি গুলিয়ে ফেলবেন না।",
    },
  },
  {
    id: "sample-analytical",
    tabLabel: "Analytical",
    meta: "Analytical · Data Sufficiency",
    topic: "Number Properties",
    instruction: (
      <MathText text="Decide whether the statements are sufficient to answer the question." />
    ),
    stem: (
      <MathText text="Is integer $x$ even?\n(1) $x + 3$ is odd.\n(2) $2x$ is even." />
    ),
    options: [
      { label: "A", content: "Statement (1) ALONE is sufficient, but (2) alone is not." },
      { label: "B", content: "Statement (2) ALONE is sufficient, but (1) alone is not." },
      { label: "C", content: "BOTH statements TOGETHER are sufficient." },
      { label: "D", content: "EACH statement ALONE is sufficient." },
      { label: "E", content: "Statements (1) and (2) TOGETHER are NOT sufficient." },
    ],
    accepted: ["A"],
    explanation: {
      en: (
        <MathText text="From (1): $x + 3$ is odd $\implies x$ must be even (sufficient). From (2): $2x$ is even for every integer $x$, whether even or odd (not sufficient). Hence (A)." />
      ),
      bn: (
        <MathText text="(1) থেকে: $x + 3$ বিজোড় হলে $x$ অবশ্যই জোড় (পর্যাপ্ত)। (2) থেকে: যেকোনো পূর্ণসংখ্যা $x$-এর জন্যই $2x$ জোড়, তাই $x$ জোড় নাকি বিজোড় তা বলা যায় না। উত্তর (A)।" />
      ),
    },
  },
];

export async function SampleQuestions() {
  const t = await getTranslations("landing.sample");

  return (
    <section id="try" aria-labelledby="try-heading" className="scroll-mt-20 py-16 sm:py-24">
      <Container>
        <SectionHeading id="try-heading" title={t("title")} subtitle={t("subtitle")} />
        <div className="mt-10">
          <SampleQuestionWidget items={PUBLIC_SHOWCASE} />
        </div>
        <div className="mt-6 text-center">
          <Link href="/papers" className={buttonVariants({ variant: "link" })}>
            {t("more")} <ArrowRight />
          </Link>
        </div>
      </Container>
    </section>
  );
}
