"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { LangToggle, ReviewCard, type Lang } from "@/components/results/review-card";
import type { ReviewQuestion, RunnerGroup } from "@/components/exam/payload";

export function WorkedExamples({ questions, groups }: { questions: ReviewQuestion[]; groups: Record<string, RunnerGroup> }) {
  const t = useTranslations("study.topic");
  const [lang, setLang] = useState<Lang>("en");
  if (!questions.length) return null;
  return (
    <section aria-labelledby="examples-h" className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="examples-h" className="text-xl font-bold">{t("examples")}</h2>
          <p className="text-sm text-muted">{t("examplesHint")}</p>
        </div>
        <LangToggle lang={lang} setLang={setLang} />
      </div>
      {questions.map((q) => (
        <ReviewCard key={q.id} q={q} group={groups[q.groupId]} lang={lang} showAttempt={false} defaultOpen={false} />
      ))}
    </section>
  );
}
