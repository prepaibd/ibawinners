"use client";
import { BookMarked, ChevronDown, ChevronRight, Search, Sparkles, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { BookmarkButton } from "@/components/shared/bookmark-button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { getTaxonomyTree } from "@/lib/api/taxonomy";
import { useBookmarksStore } from "@/lib/store/bookmarks-store";
import { cn } from "@/lib/utils";
import type { ModuleNodeOut, Program, SubjectNodeOut, TaxonomyTreeOut } from "@/types/api";
import { subjectMeta } from "./subject";

export function StudyBrowser({
  initialTree,
  initialProgram = "all",
  keyTermCount,
}: {
  initialTree: TaxonomyTreeOut;
  initialProgram?: Program | "all";
  keyTermCount: number;
}) {
  const t = useTranslations("study");
  const [tree, setTree] = useState<TaxonomyTreeOut>(initialTree);
  const [program, setProgram] = useState<Program | "all">(initialProgram);
  const [loadingProgram, setLoadingProgram] = useState(false);
  const [subject, setSubject] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});
  const { isBookmarked, items: bookmarks } = useBookmarksStore();

  const savedTopicCount = useMemo(
    () => bookmarks.filter((b) => b.itemType === "topic").length,
    [bookmarks],
  );

  const switchProgram = async (next: Program | "all") => {
    setProgram(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (next === "all") url.searchParams.delete("program");
      else url.searchParams.set("program", next);
      window.history.replaceState(null, "", url.pathname + url.search);
    }
    setLoadingProgram(true);
    try {
      const updated = await getTaxonomyTree(next === "all" ? undefined : next);
      setTree(updated);
    } catch {
      /* keep current tree */
    } finally {
      setLoadingProgram(false);
    }
  };

  const q = query.trim().toLowerCase();

  const filteredSubjects = useMemo(() => {
    return tree.subjects
      .filter((s) => subject === "all" || subject === "saved" || s.slug === subject)
      .map((s) => {
        const modules = s.modules
          .map((m) => {
            const topics = m.topics.filter((tp) => {
              if (subject === "saved" && !isBookmarked("topic", tp.id)) return false;
              if (!q) return true;
              return (
                tp.name.toLowerCase().includes(q) ||
                tp.slug.toLowerCase().includes(q) ||
                m.name.toLowerCase().includes(q) ||
                tp.subtopics.some((st) => st.name.toLowerCase().includes(q))
              );
            });
            return { ...m, topics };
          })
          .filter((m) => m.topics.length > 0);
        return { ...s, modules };
      })
      .filter((s) => s.modules.length > 0);
  }, [tree, subject, q, isBookmarked]);

  const totalTopicsShown = filteredSubjects.reduce(
    (sum, s) => sum + s.modules.reduce((ms, m) => ms + m.topics.length, 0),
    0,
  );

  const isModuleOpen = (m: ModuleNodeOut) => {
    if (q) return true;
    if (m.id in expandedModules) return expandedModules[m.id];
    return !m.uiCollapsed;
  };

  const toggleModule = (m: ModuleNodeOut) => {
    const currentlyOpen = isModuleOpen(m);
    setExpandedModules((prev) => ({ ...prev, [m.id]: !currentlyOpen }));
  };

  return (
    <div className="space-y-6">
      {/* 4 Subject Overview Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tree.subjects.map((s) => {
          const meta = subjectMeta(s.slug);
          const Icon = meta.Icon;
          const topicCount = s.modules.reduce((sum, m) => sum + m.topics.length, 0);
          const active = subject === s.slug;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setSubject(active ? "all" : s.slug)}
              className={cn(
                "flex flex-col justify-between rounded-[var(--radius-card)] border bg-surface p-4 text-left transition-colors",
                active
                  ? "border-primary bg-primary-tint/30"
                  : "border-border hover:border-primary/40",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className={cn("grid size-8 place-items-center rounded-lg", meta.tone)}>
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <span className="rounded-md bg-surface-2 px-2 py-0.5 text-xs font-bold text-foreground telemetry">
                  {s.questionCount.toLocaleString()} Qs
                </span>
              </div>
              <div className="mt-3">
                <p className="text-sm font-bold">{s.name}</p>
                <p className="mt-0.5 text-xs text-muted telemetry">
                  {s.modules.length} modules · {topicCount} topics
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Compact Vocabulary Spotlight */}
      <Card className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
        <div className="flex items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-secondary-tint text-secondary">
            <BookMarked className="size-4" aria-hidden="true" />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-bold">IBA Vocabulary &amp; Key Terms Index</p>
              <Badge tone="secondary" className="telemetry">
                {keyTermCount.toLocaleString()} terms
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-muted">
              Real vocabulary words and idioms linked directly to the past IBA questions where they appeared.
            </p>
          </div>
        </div>
        <Link
          href="/study/vocabulary"
          className="inline-flex h-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface px-3.5 text-xs font-semibold transition-colors hover:border-primary hover:text-primary"
        >
          Explore vocabulary →
        </Link>
      </Card>

      {/* Search + Program Filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
            aria-hidden="true"
          />
          <label htmlFor="study-search" className="sr-only">
            {t("search")}
          </label>
          <input
            id="study-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search modules, topics, or subtopics…"
            className="h-10 w-full rounded-xl border border-border bg-surface pl-10 pr-10 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
          />
          {query && (
            <button
              type="button"
              aria-label={t("clearSearch")}
              onClick={() => setQuery("")}
              className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          )}
        </div>

        <div
          role="group"
          aria-label="Program filter"
          className="inline-flex h-10 shrink-0 rounded-xl border border-border bg-surface p-1 text-xs font-semibold"
        >
          {(["all", "mba", "bba"] as const).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={program === p}
              disabled={loadingProgram}
              onClick={() => void switchProgram(p)}
              className={cn(
                "rounded-lg px-3 transition-colors",
                program === p
                  ? "bg-primary text-primary-foreground"
                  : "text-muted hover:text-foreground",
              )}
            >
              {p === "all" ? "All" : p.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      {/* Subject Pills */}
      <div
        role="group"
        aria-label={t("filter")}
        className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
      >
        <button
          type="button"
          aria-pressed={subject === "all"}
          onClick={() => setSubject("all")}
          className={cn(
            "h-8 shrink-0 rounded-full border px-3.5 text-xs font-semibold",
            subject === "all"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-surface hover:bg-surface-2",
          )}
        >
          {t("all")}
        </button>
        {tree.subjects.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={subject === s.slug}
            onClick={() => setSubject(s.slug)}
            className={cn(
              "h-8 shrink-0 rounded-full border px-3.5 text-xs font-semibold",
              subject === s.slug
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-surface hover:bg-surface-2",
            )}
          >
            {s.name} <span className="telemetry opacity-80">({s.questionCount})</span>
          </button>
        ))}
        <button
          type="button"
          aria-pressed={subject === "saved"}
          onClick={() => setSubject("saved")}
          className={cn(
            "h-8 shrink-0 rounded-full border px-3.5 text-xs font-semibold",
            subject === "saved"
              ? "border-primary bg-primary text-primary-foreground"
              : "border-border bg-surface hover:bg-surface-2",
          )}
        >
          {t("savedFilter", { n: savedTopicCount })}
        </button>
      </div>

      <p className="text-xs text-muted telemetry" aria-live="polite">
        {t("results", { n: totalTopicsShown })}
        {loadingProgram ? " · Updating counts…" : ""}
      </p>

      {filteredSubjects.length === 0 ? (
        <Card className="border-dashed p-8 text-center text-muted">
          {subject === "saved" ? t("noSaved") : t("noResults")}
        </Card>
      ) : (
        <div className="space-y-8">
          {filteredSubjects.map((subj: SubjectNodeOut) => {
            const meta = subjectMeta(subj.slug);
            const Icon = meta.Icon;
            return (
              <section key={subj.id} aria-labelledby={`subj-${subj.slug}`} className="space-y-3.5">
                <div className="flex items-center gap-3">
                  <span className={cn("grid size-8 place-items-center rounded-lg", meta.tone)}>
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 id={`subj-${subj.slug}`} className="text-lg font-bold">
                      {subj.name}
                    </h2>
                    <p className="text-xs text-muted telemetry">
                      {subj.modules.length} modules · {subj.questionCount.toLocaleString()} Qs
                    </p>
                  </div>
                </div>

                <div className="space-y-3">
                  {subj.modules.map((mod) => {
                    const open = isModuleOpen(mod);
                    return (
                      <Card key={mod.id} className="overflow-hidden">
                        <button
                          type="button"
                          aria-expanded={open}
                          onClick={() => toggleModule(mod)}
                          className="flex w-full items-center justify-between gap-3 bg-surface-2/50 px-4 py-3 text-left transition-colors hover:bg-surface-2 sm:px-5"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            {open ? (
                              <ChevronDown className="size-4 text-muted" aria-hidden="true" />
                            ) : (
                              <ChevronRight className="size-4 text-muted" aria-hidden="true" />
                            )}
                            <span className="text-sm font-bold">{mod.name}</span>
                            {mod.era && <Badge tone="neutral">Era {mod.era}</Badge>}
                            {mod.programFocus !== "all" && (
                              <Badge tone="primary">
                                {mod.programFocus.replace("_", " ").toUpperCase()}
                              </Badge>
                            )}
                            {mod.studyOnly && (
                              <Badge tone="accent">
                                <Sparkles className="size-3" aria-hidden="true" /> Study only
                              </Badge>
                            )}
                          </div>
                          <span className="shrink-0 text-xs font-medium text-muted telemetry">
                            {mod.topics.length} topics · {mod.questionCount} Qs
                          </span>
                        </button>

                        {open && (
                          <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
                            {mod.topics.map((tp) => (
                              <div
                                key={tp.id}
                                className="group relative flex flex-col justify-between rounded-xl border border-border bg-surface p-4 transition-colors hover:border-primary/50"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <Link
                                      href={
                                        program === "all"
                                          ? `/study/${tp.slug}`
                                          : `/study/${tp.slug}?program=${program}`
                                      }
                                      className="block text-sm font-semibold after:absolute after:inset-0 group-hover:text-primary"
                                    >
                                      {tp.name}
                                    </Link>
                                    <p className="mt-1 text-xs text-muted telemetry">
                                      {tp.studyOnly ? (
                                        "Study guide coming soon"
                                      ) : (
                                        <>
                                          {tp.questionCount} Qs
                                          {tp.secondaryCount > 0 ? ` (+${tp.secondaryCount})` : ""}
                                          {tp.subtopics.length > 0
                                            ? ` · ${tp.subtopics.length} subtopics`
                                            : ""}
                                        </>
                                      )}
                                    </p>
                                  </div>
                                  <div className="relative z-10 shrink-0">
                                    <BookmarkButton itemType="topic" itemId={tp.id} compact />
                                  </div>
                                </div>

                                {tp.subtopics.length > 0 && (
                                  <div className="mt-3 flex flex-wrap gap-1">
                                    {tp.subtopics.slice(0, 3).map((st) => (
                                      <span
                                        key={st.id}
                                        className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] text-muted"
                                      >
                                        {st.name}
                                      </span>
                                    ))}
                                    {tp.subtopics.length > 3 && (
                                      <span className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] text-muted telemetry">
                                        +{tp.subtopics.length - 3}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </Card>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
