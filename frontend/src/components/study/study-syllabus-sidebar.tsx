"use client";
import {
  Bookmark,
  BookMarked,
  ChevronDown,
  ChevronRight,
  LayoutGrid,
  Search,
  X,
} from "lucide-react";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Link, usePathname } from "@/i18n/navigation";
import { AppWorkspaceShell } from "@/components/app/app-workspace-shell";
import { getTopicProgress } from "@/lib/api/progress";
import { getTaxonomyTree } from "@/lib/api/taxonomy";
import { useAppState } from "@/lib/store/app-store";
import { useBookmarksStore } from "@/lib/store/bookmarks-store";
import { cn } from "@/lib/utils";
import type {
  MasteryLevel,
  ModuleNodeOut,
  Program,
  TaxonomyTreeOut,
} from "@/types/api";
import { subjectMeta } from "./subject";

const MASTERY_DOT: Record<MasteryLevel, string> = {
  strong: "bg-success",
  developing: "bg-primary",
  needs_work: "bg-accent",
  unstarted: "border border-muted/60 bg-transparent",
};

const MASTERY_TITLE: Record<MasteryLevel, string> = {
  strong: "Strong mastery",
  developing: "Developing",
  needs_work: "Needs work",
  unstarted: "Not started",
};

export function StudyShell({
  initialTree,
  keyTermCount,
  children,
}: {
  initialTree: TaxonomyTreeOut;
  keyTermCount: number;
  children: React.ReactNode;
}) {
  return (
    <AppWorkspaceShell
      sidebarTitle="Study Syllabus"
      collapsedLabel="Syllabus"
      sidebar={
        <Suspense fallback={null}>
          <StudySyllabusSidebar initialTree={initialTree} keyTermCount={keyTermCount} />
        </Suspense>
      }
    >
      {children}
    </AppWorkspaceShell>
  );
}

function StudySyllabusSidebar({
  initialTree,
  keyTermCount,
}: {
  initialTree: TaxonomyTreeOut;
  keyTermCount: number;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlProgramRaw = searchParams.get("program");
  const urlProgram: Program | "all" =
    urlProgramRaw === "mba" || urlProgramRaw === "bba" ? urlProgramRaw : "all";
  const user = useAppState((s) => s.user);
  const { isBookmarked } = useBookmarksStore();

  const [tree, setTree] = useState<TaxonomyTreeOut>(initialTree);
  const [program, setProgram] = useState<Program | "all">(urlProgram);
  const [loadingProgram, setLoadingProgram] = useState(false);
  const loadedProgramRef = useRef<Program | "all">(initialTree.program ?? "all");
  const [query, setQuery] = useState("");
  const [savedOnly, setSavedOnly] = useState(false);
  const [expandedSubjects, setExpandedSubjects] = useState<Record<string, boolean>>({});
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});
  const [masteryByTopic, setMasteryByTopic] = useState<Record<string, MasteryLevel>>({});

  // Keep sidebar program filter in sync when navigating with ?program=mba|bba
  useEffect(() => {
    setProgram(urlProgram);
    if (loadedProgramRef.current === urlProgram) return;
    let cancelled = false;
    setLoadingProgram(true);
    getTaxonomyTree(urlProgram === "all" ? undefined : urlProgram)
      .then((updated) => {
        if (!cancelled) {
          loadedProgramRef.current = urlProgram;
          setTree(updated);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoadingProgram(false);
      });
    return () => {
      cancelled = true;
    };
  }, [urlProgram]);

  // Load mastery dots when signed in
  useEffect(() => {
    if (!user) {
      setMasteryByTopic({});
      return;
    }
    let cancelled = false;
    getTopicProgress({ program: program === "all" ? undefined : program })
      .then((list) => {
        if (cancelled) return;
        const map: Record<string, MasteryLevel> = {};
        for (const tp of list) map[tp.topicId] = tp.masteryLevel;
        setMasteryByTopic(map);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user, program]);

  // Extract active topic slug if on /study/[topicSlug] (not /study/vocabulary)
  const activeTopicSlug = useMemo(() => {
    if (!pathname.startsWith("/study/")) return null;
    const rest = pathname.slice("/study/".length).split("/")[0];
    if (!rest || rest === "vocabulary") return null;
    return decodeURIComponent(rest);
  }, [pathname]);

  // Auto-expand the subject & module containing the active topic
  useEffect(() => {
    if (!activeTopicSlug) return;
    for (const s of tree.subjects) {
      for (const m of s.modules) {
        if (m.topics.some((tp) => tp.slug === activeTopicSlug)) {
          setExpandedSubjects((prev) => (prev[s.id] === true ? prev : { ...prev, [s.id]: true }));
          setExpandedModules((prev) => (prev[m.id] === true ? prev : { ...prev, [m.id]: true }));
          return;
        }
      }
    }
  }, [activeTopicSlug, tree]);

  const switchProgram = async (next: Program | "all") => {
    setProgram(next);
    setLoadingProgram(true);
    try {
      const updated = await getTaxonomyTree(next === "all" ? undefined : next);
      loadedProgramRef.current = next;
      setTree(updated);
    } catch {
      /* keep current tree */
    } finally {
      setLoadingProgram(false);
    }
  };

  const totalTopics = useMemo(
    () =>
      tree.subjects.reduce(
        (sum, s) => sum + s.modules.reduce((ms, m) => ms + m.topics.length, 0),
        0,
      ),
    [tree],
  );

  const q = query.trim().toLowerCase();

  const filteredSubjects = useMemo(() => {
    return tree.subjects
      .map((s) => {
        const modules = s.modules
          .map((m) => {
            const topics = m.topics.filter((tp) => {
              if (savedOnly && !isBookmarked("topic", tp.id)) return false;
              if (!q) return true;
              return (
                tp.name.toLowerCase().includes(q) ||
                tp.slug.toLowerCase().includes(q) ||
                m.name.toLowerCase().includes(q) ||
                s.name.toLowerCase().includes(q) ||
                tp.subtopics.some((st) => st.name.toLowerCase().includes(q))
              );
            });
            return { ...m, topics };
          })
          .filter((m) => m.topics.length > 0);
        return { ...s, modules };
      })
      .filter((s) => s.modules.length > 0);
  }, [tree, q, savedOnly, isBookmarked]);

  const isSubjectOpen = (subjectId: string, idx: number) => {
    if (q || savedOnly) return true;
    if (subjectId in expandedSubjects) return expandedSubjects[subjectId];
    return idx === 0; // Expand first subject by default for clean density
  };

  const isModuleOpen = (mod: ModuleNodeOut, modIdx: number) => {
    if (q || savedOnly) return true;
    if (mod.id in expandedModules) return expandedModules[mod.id];
    if (mod.uiCollapsed) return false;
    return modIdx === 0;
  };

  const isHub = pathname === "/study";
  const isVocab = pathname === "/study/vocabulary" || pathname.startsWith("/study/vocabulary/");

  return (
    <div className="space-y-3">
      {/* Program Switch + Saved Filter Toggle */}
      <div className="flex items-center gap-1.5">
        <div
          role="group"
          aria-label="Filter syllabus by program"
          className="grid flex-1 grid-cols-3 gap-0.5 rounded-lg bg-surface-2 p-1 text-[11px] font-semibold"
        >
          {(["all", "mba", "bba"] as const).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={program === p}
              disabled={loadingProgram}
              onClick={() => void switchProgram(p)}
              className={cn(
                "rounded-md py-1 transition-colors",
                program === p
                  ? "bg-surface text-foreground shadow-xs"
                  : "text-muted hover:text-foreground",
              )}
            >
              {p === "all" ? "All" : p.toUpperCase()}
            </button>
          ))}
        </div>

        <button
          type="button"
          aria-pressed={savedOnly}
          onClick={() => setSavedOnly((v) => !v)}
          title="Filter saved topics only"
          aria-label="Filter saved topics only"
          className={cn(
            "grid size-8 shrink-0 place-items-center rounded-lg border transition-colors",
            savedOnly
              ? "border-primary/40 bg-primary-tint text-primary"
              : "border-border bg-surface text-muted hover:bg-surface-2 hover:text-foreground",
          )}
        >
          <Bookmark className={cn("size-3.5", savedOnly && "fill-current")} aria-hidden="true" />
        </button>
      </div>

      {/* Search Syllabus */}
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Jump to module or topic…"
          aria-label="Search study syllabus"
          className="h-8 w-full rounded-lg border border-border bg-surface pl-8 pr-7 text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear syllabus search"
            className="absolute right-1.5 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded text-muted hover:text-foreground"
          >
            <X className="size-3" />
          </button>
        )}
      </div>

      {/* Hub & Vocabulary Shortcuts */}
      <div className="space-y-1">
        <Link
          href={program === "all" ? "/study" : `/study?program=${program}`}
          aria-current={isHub ? "page" : undefined}
          className={cn(
            "flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors",
            isHub ? "bg-primary-tint text-primary" : "hover:bg-surface-2 text-foreground",
          )}
        >
          <span className="flex items-center gap-2">
            <LayoutGrid className="size-3.5 shrink-0" aria-hidden="true" />
            <span>Study Overview Hub</span>
          </span>
          <span className="text-[11px] text-muted telemetry">{totalTopics}</span>
        </Link>

        <Link
          href="/study/vocabulary"
          aria-current={isVocab ? "page" : undefined}
          className={cn(
            "flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors",
            isVocab ? "bg-secondary-tint text-secondary" : "hover:bg-surface-2 text-foreground",
          )}
        >
          <span className="flex items-center gap-2">
            <BookMarked className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
            <span>Vocabulary Index</span>
          </span>
          <span className="text-[11px] text-muted telemetry">
            {keyTermCount.toLocaleString()}
          </span>
        </Link>
      </div>

      {/* 3-Level Collapsible Syllabus Tree: Subject -> Module -> Topic */}
      <div className="space-y-2 border-t border-border pt-2.5">
        {filteredSubjects.length === 0 ? (
          <p className="px-2 py-4 text-center text-xs text-muted">
            {savedOnly ? "No saved topics yet." : "No matching modules or topics."}
          </p>
        ) : (
          filteredSubjects.map((subj, subjIdx) => {
            const openSubj = isSubjectOpen(subj.id, subjIdx);
            const meta = subjectMeta(subj.slug);
            const Icon = meta.Icon;

            return (
              <div key={subj.id} className="space-y-1">
                <button
                  type="button"
                  aria-expanded={openSubj}
                  onClick={() =>
                    setExpandedSubjects((prev) => ({ ...prev, [subj.id]: !openSubj }))
                  }
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs font-bold transition-colors hover:bg-surface-2"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    {openSubj ? (
                      <ChevronDown className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="size-3.5 shrink-0 text-muted" aria-hidden="true" />
                    )}
                    <Icon className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                    <span className="truncate">{subj.name}</span>
                  </span>
                  <span className="shrink-0 text-[11px] font-medium text-muted telemetry">
                    {subj.questionCount.toLocaleString()}
                  </span>
                </button>

                {openSubj && (
                  <div className="space-y-1 pl-2">
                    {subj.modules.map((mod, modIdx) => {
                      const openMod = isModuleOpen(mod, modIdx);
                      return (
                        <div key={mod.id}>
                          <button
                            type="button"
                            aria-expanded={openMod}
                            onClick={() =>
                              setExpandedModules((prev) => ({ ...prev, [mod.id]: !openMod }))
                            }
                            className="flex w-full items-center justify-between gap-1.5 rounded-md px-2 py-1.5 text-left text-xs font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              {openMod ? (
                                <ChevronDown className="size-3 shrink-0" aria-hidden="true" />
                              ) : (
                                <ChevronRight className="size-3 shrink-0" aria-hidden="true" />
                              )}
                              <span className="truncate">{mod.name}</span>
                            </span>
                            <span className="shrink-0 text-[11px] telemetry">
                              {mod.questionCount}
                            </span>
                          </button>

                          {openMod && (
                            <ul className="ml-3 mt-0.5 space-y-0.5 border-l border-border pl-2.5">
                              {mod.topics.map((tp) => {
                                const active = activeTopicSlug === tp.slug;
                                const mastery = masteryByTopic[tp.id] ?? "unstarted";
                                return (
                                  <li key={tp.id}>
                                    <Link
                                      href={
                                        program === "all"
                                          ? `/study/${tp.slug}`
                                          : `/study/${tp.slug}?program=${program}`
                                      }
                                      aria-current={active ? "page" : undefined}
                                      className={cn(
                                        "flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs transition-colors",
                                        active
                                          ? "bg-primary-tint font-semibold text-primary"
                                          : "text-foreground hover:bg-surface-2",
                                      )}
                                    >
                                      <span className="flex min-w-0 items-center gap-2">
                                        {user && (
                                          <span
                                            title={MASTERY_TITLE[mastery]}
                                            className={cn(
                                              "size-2 shrink-0 rounded-full",
                                              MASTERY_DOT[mastery],
                                            )}
                                          />
                                        )}
                                        <span className="truncate">{tp.name}</span>
                                      </span>
                                      <span className="shrink-0 text-[11px] text-muted telemetry">
                                        {tp.studyOnly ? "—" : tp.questionCount}
                                      </span>
                                    </Link>
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
