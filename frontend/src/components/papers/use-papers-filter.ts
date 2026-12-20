"use client";
import { useSearchParams } from "next/navigation";
import { useCallback, useState, useSyncExternalStore } from "react";
import { usePathname } from "@/i18n/navigation";
import type { ExamSummary, Program } from "@/types/api";

export type ProgramFilter = Program | "all";

function parseProgram(v: string | null): ProgramFilter {
  return v === "mba" || v === "bba" ? v : "all";
}

/** Every word of the query must appear in the paper's text: "dec 2017" matches "MBA December 2017". */
export function matchesPaperQuery(e: ExamSummary, q: string): boolean {
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = `${e.title} ${e.session} ${e.program} ${e.year ?? ""} ${e.slug}`.toLowerCase();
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

/**
 * Program + search filter for the papers archive, shared by the sidebar and the main grid.
 *
 * On /papers it lives in the URL (`?program=mba&q=2017`), so it survives reloads and Back and both
 * panes stay in sync. The URL is written with `history.replaceState` (no server refetch per
 * keystroke) and read straight back from `window.location`: `useSearchParams` does not reliably
 * pick up `replaceState` behind the locale rewrite, which made each keystroke overwrite the last
 * (typing "2017" left `?q=7`). `useSearchParams` only seeds the server render. On a paper's own
 * page the sidebar filter stays local, so typing doesn't rewrite that page's URL.
 */
export function usePapersFilter() {
  const pathname = usePathname();
  const serverSearch = useSearchParams().toString();
  const inUrl = pathname === "/papers";

  const [local, setLocal] = useState<{ program: ProgramFilter; q: string }>({
    program: "all",
    q: "",
  });

  const search = useSyncExternalStore(subscribe, getSearch, () =>
    serverSearch ? `?${serverSearch}` : "",
  );
  const params = new URLSearchParams(search);

  const program = inUrl ? parseProgram(params.get("program")) : local.program;
  const query = inUrl ? (params.get("q") ?? "") : local.q;

  const update = useCallback(
    (next: { program?: ProgramFilter; q?: string }) => {
      if (!inUrl) {
        setLocal((cur) => ({ ...cur, ...next }));
        return;
      }
      const url = new URL(window.location.href);
      if (next.program !== undefined) {
        if (next.program === "all") url.searchParams.delete("program");
        else url.searchParams.set("program", next.program);
      }
      if (next.q !== undefined) {
        if (next.q) url.searchParams.set("q", next.q);
        else url.searchParams.delete("q");
      }
      window.history.replaceState(window.history.state, "", url.toString());
      window.dispatchEvent(new Event(EVENT));
    },
    [inUrl],
  );

  const setProgram = useCallback((p: ProgramFilter) => update({ program: p }), [update]);
  const setQuery = useCallback((q: string) => update({ q }), [update]);

  return { program, query, setProgram, setQuery };
}
