"use client";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { BookmarkButton } from "@/components/shared/bookmark-button";
import { LangToggle, ReviewCard, type Lang } from "@/components/results/review-card";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAppState, useHydrated } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import type { ReviewQuestion, RunnerGroup } from "@/components/exam/payload";

export function SavedView({ questions, groups, topics }: { questions: ReviewQuestion[]; groups: Record<string, RunnerGroup>; topics: { id: string; name: string; subject: string }[] }) {
  const t = useTranslations("saved");
  const hydrated = useHydrated();
  const bookmarks = useAppState((s) => s.bookmarks);
  const [tab, setTab] = useState<"questions" | "topics">("questions");
  const [lang, setLang] = useState<Lang>("en");
  const qmap = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);
  const tmap = useMemo(() => new Map(topics.map((x) => [x.id, x])), [topics]);
  const savedQ = bookmarks.filter((b) => b.itemType === "question" && qmap.has(b.itemId));
  const savedT = bookmarks.filter((b) => b.itemType === "topic" && tmap.has(b.itemId));

  if (!hydrated) return <div className="h-64 animate-pulse rounded-xl bg-surface-2" />;
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="tablist" aria-label={t("tabs")} className="inline-flex rounded-lg border border-border bg-surface p-1">
          {(["questions", "topics"] as const).map((k) => (
            <button
              key={k}
              role="tab"
              type="button"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={cn("rounded-md px-4 py-2 text-sm font-semibold", tab === k ? "bg-primary text-primary-foreground" : "text-muted hover:text-foreground")}
            >
              {t(k, { n: k === "questions" ? savedQ.length : savedT.length })}
            </button>
          ))}
        </div>
        {tab === "questions" && savedQ.length > 0 && <LangToggle lang={lang} setLang={setLang} />}
      </div>

      {tab === "questions" ? (
        savedQ.length === 0 ? (
          <Card className="border-dashed p-8 text-center">
            <p className="font-semibold">{t("emptyQuestions")}</p>
            <p className="mt-1 text-sm text-muted">{t("emptyQuestionsHint")}</p>
            <Link href="/papers" className={buttonVariants({ variant: "outline", className: "mt-5" })}>{t("browsePapers")}</Link>
          </Card>
        ) : (
          savedQ.map((b) => {
            const q = qmap.get(b.itemId)!;
            return <ReviewCard key={b.id} q={q} group={groups[q.groupId]} lang={lang} showAttempt={false} defaultOpen />;
          })
        )
      ) : savedT.length === 0 ? (
        <Card className="border-dashed p-8 text-center">
          <p className="font-semibold">{t("emptyTopics")}</p>
          <Link href="/study" className={buttonVariants({ variant: "outline", className: "mt-5" })}>{t("browseStudy")}</Link>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {savedT.map((b) => {
            const tp = tmap.get(b.itemId)!;
            return (
              <Card key={b.id} className="flex items-center justify-between gap-3 p-4">
                <div>
                  <p className="text-xs text-muted">{tp.subject}</p>
                  <Link href={`/study/${tp.id}`} className="font-semibold hover:text-primary">{tp.name}</Link>
                </div>
                <BookmarkButton itemType="topic" itemId={tp.id} compact />
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
