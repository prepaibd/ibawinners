"use client";
import { useSearchParams } from "next/navigation";
import { useCallback, useState, useSyncExternalStore } from "react";
import { usePathname } from "@/i18n/navigation";
import type { ExamSummary, Program } from "@/types/api";

export type ProgramFilter = Program | "all";
export type AccessFilter = "all" | "free";
export type LengthFilter = "all" | "full" | "partial";
export type StatusFilter = "all" | "unstarted" | "in_progress" | "completed";
export type SortOption = "newest" | "oldest" | "most_questions";

export const PARTIAL_PAPER_THRESHOLD = 50;

export function isPartialPaper(exam: Pick<ExamSummary, "questionCount">): boolean {
  return exam.questionCount < PARTIAL_PAPER_THRESHOLD;
}

export function hasWritingSection(exam: Pick<ExamSummary, "sections">): boolean {
  return exam.sections.some((s) => s.subjectSlug === "writing");
}

function parseProgram(v: string | null): ProgramFilter {
  return v === "mba" || v === "bba" ? v : "all";
}

function parseAccess(v: string | null): AccessFilter {
  return v === "free" ? "free" : "all";
}

function parseLength(v: string | null): LengthFilter {
  return v === "full" || v === "partial" ? v : "all";
}

function parseStatus(v: string | null): StatusFilter {
  return v === "unstarted" || v === "in_progress" || v === "completed" ? v : "all";
}

function parseSort(v: string | null): SortOption {
  return v === "oldest" || v === "most_questions" ? v : "newest";
}

/** Every word of the query must appear in the paper's text: "dec 2017" matches "MBA December 2017". */
export function matchesPaperQuery(e: ExamSummary, q: string): boolean {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const partialTokens = isPartialPaper(e) ? "partial recalled" : "full full-length";
  const haystack =
    `${e.title} ${e.session} ${e.program} ${e.year ?? ""} ${e.slug} ${e.access} ${partialTokens}`.toLowerCase();
  return words.every((w) => haystack.includes(w));
}

const EVENT = "papers-filter-change";

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener("popstate", onChange);
  };
}

const getSearch = () => window.location.search;

interface LocalFilterState {
  program: ProgramFilter;
  q: string;
  access: AccessFilter;
  length: LengthFilter;
  status: StatusFilter;
  sort: SortOption;
}

const DEFAULT_LOCAL: LocalFilterState = {
  program: "all",
  q: "",
  access: "all",
  length: "all",
  status: "all",
  sort: "newest",
};

/**
 * Shared filter + sort state for the papers archive (sidebar & main grid).
 *
 * On `/papers`, filters live in the URL (`?program=mba&q=2017&access=free&length=full&sort=oldest`)
 * via `history.replaceState` so they survive reloads and Back without server refetches per
 * keystroke. On a paper's own detail page the sidebar filter stays local.
 */
export function usePapersFilter() {
  const pathname = usePathname();
  const serverSearch = useSearchParams().toString();
  const inUrl = pathname === "/papers";

  const [local, setLocal] = useState<LocalFilterState>(DEFAULT_LOCAL);

  const search = useSyncExternalStore(subscribe, getSearch, () =>
    serverSearch ? `?${serverSearch}` : "",
  );
  const params = new URLSearchParams(search);

  const program = inUrl ? parseProgram(params.get("program")) : local.program;
  const query = inUrl ? (params.get("q") ?? "") : local.q;
  const access = inUrl ? parseAccess(params.get("access")) : local.access;
  const length = inUrl ? parseLength(params.get("length")) : local.length;
  const status = inUrl ? parseStatus(params.get("status")) : local.status;
  const sort = inUrl ? parseSort(params.get("sort")) : local.sort;

  const update = useCallback(
    (next: Partial<LocalFilterState>) => {
      if (!inUrl) {
        setLocal((cur) => ({ ...cur, ...next }));
        return;
      }
      const url = new URL(window.location.href);
      const setOrDelete = (key: string, val: string | undefined, def: string) => {
        if (val === undefined) return;
        if (!val || val === def) url.searchParams.delete(key);
        else url.searchParams.set(key, val);
      };
      setOrDelete("program", next.program, "all");
      setOrDelete("q", next.q, "");
      setOrDelete("access", next.access, "all");
      setOrDelete("length", next.length, "all");
      setOrDelete("status", next.status, "all");
      setOrDelete("sort", next.sort, "newest");

      window.history.replaceState(window.history.state, "", url.toString());
      window.dispatchEvent(new Event(EVENT));
    },
    [inUrl],
  );

  const setProgram = useCallback((p: ProgramFilter) => update({ program: p }), [update]);
  const setQuery = useCallback((q: string) => update({ q }), [update]);
  const setAccess = useCallback((a: AccessFilter) => update({ access: a }), [update]);
  const setLength = useCallback((l: LengthFilter) => update({ length: l }), [update]);
  const setStatus = useCallback((s: StatusFilter) => update({ status: s }), [update]);
  const setSort = useCallback((s: SortOption) => update({ sort: s }), [update]);
  const resetFilters = useCallback(() => update(DEFAULT_LOCAL), [update]);

  const hasActiveFilters =
    program !== "all" ||
    query.trim().length > 0 ||
    access !== "all" ||
    length !== "all" ||
    status !== "all" ||
    sort !== "newest";

  return {
    program,
    query,
    access,
    length,
    status,
    sort,
    hasActiveFilters,
    setProgram,
    setQuery,
    setAccess,
    setLength,
    setStatus,
    setSort,
    resetFilters,
  };
}
