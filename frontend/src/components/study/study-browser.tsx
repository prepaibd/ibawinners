"use client";
import { Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { BookmarkButton } from "@/components/shared/bookmark-button";
import { Card } from "@/components/ui/card";
import { useAppState } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import type { Subject } from "@/types/content";

export interface BrowserTopic {
  id: string;
  subject: Subject;
  name: string;
  concepts: string[];
  questionCount: number;
}

export function StudyBrowser({ topics, subjectNames }: { topics: BrowserTopic[]; subjectNames: Record<Subject, string> }) {
  const t = useTranslations("study");
  const [query, setQuery] = useState("");
  const [subject, setSubject] = useState<Subject | "all" | "saved">("all");
  const bookmarks = useAppState((s) => s.bookmarks);
  const savedIds = useMemo(() => new Set(bookmarks.filter((b) => b.itemType === "topic").map((b) => b.itemId)), [bookmarks]);
  const q = query.trim().toLowerCase();
  const list = topics.filter(
    (tp) =>
      (subject === "all" || (subject === "saved" ? savedIds.has(tp.id) : tp.subject === subject)) &&
      (!q || tp.name.toLowerCase().includes(q) || tp.concepts.some((c) => c.toLowerCase().includes(q))),
  );
  const subjects = (Object.keys(subjectNames) as Subject[]).filter((s) => topics.some((tp) => tp.subject === s));

  return (
    <div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted" aria-hidden="true" />
        <label htmlFor="study-search" className="sr-only">{t("search")}</label>
        <input
          id="study-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("searchPlaceholder")}
          className="h-12 w-full rounded-xl border border-border bg-surface pl-11 pr-11 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
        />
        {query && (
          <button type="button" aria-label={t("clearSearch")} onClick={() => setQuery("")} className="absolute right-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-md text-muted hover:text-foreground">
            <X className="size-4" />
          </button>
        )}
      </div>
      <div role="group" aria-label={t("filter")} className="-mx-1 mt-4 flex gap-2 overflow-x-auto px-1 pb-1">
        {(["all", ...subjects, "saved"] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={subject === s}
            onClick={() => setSubject(s)}
            className={cn("h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium", subject === s ? "border-primary bg-primary text-primary-foreground" : "border-border bg-surface hover:bg-surface-2")}
          >
            {s === "all" ? t("all") : s === "saved" ? t("savedFilter", { n: savedIds.size }) : subjectNames[s]}
          </button>
        ))}
      </div>

      <p className="mt-4 text-sm text-muted" aria-live="polite">{t("results", { n: list.length })}</p>
      {list.length === 0 ? (
        <Card className="mt-3 border-dashed p-8 text-center text-muted">{subject === "saved" ? t("noSaved") : t("noResults")}</Card>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((tp) => (
            <Card key={tp.id} className="group relative flex flex-col p-4 transition-shadow hover:shadow-md">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-muted">{subjectNames[tp.subject]}</p>
                  <Link href={`/study/${tp.id}`} className="mt-0.5 block font-semibold after:absolute after:inset-0 group-hover:text-primary">
                    {tp.name}
                  </Link>
                </div>
                <span className="relative z-10"><BookmarkButton itemType="topic" itemId={tp.id} compact /></span>
              </div>
              <p className="mt-2 line-clamp-2 text-sm text-muted">{tp.concepts.join(" · ")}</p>
              <p className="mt-auto pt-3 text-xs text-muted">{t("topicMeta", { concepts: tp.concepts.length, questions: tp.questionCount })}</p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
