"use client";
import { Loader2, Search, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { BookmarkButton } from "@/components/shared/bookmark-button";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { listKeyTerms } from "@/lib/api/key-terms";
import type { KeyTermSummary, PaginatedResponse } from "@/types/api";

export function KeyTermsBrowser({ initial }: { initial: PaginatedResponse<KeyTermSummary> }) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<KeyTermSummary[]>(initial.items);
  const [total, setTotal] = useState(initial.total);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await listKeyTerms({ q: trimmed || undefined, limit: 60, offset: 0 });
        setItems(res.items);
        setTotal(res.total);
        setHasMore(res.hasMore);
      } catch {
        /* ignore */
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  const loadMore = async () => {
    if (loading || !hasMore) return;
    setLoading(true);
    try {
      const res = await listKeyTerms({
        q: query.trim() || undefined,
        limit: 60,
        offset: items.length,
      });
      setItems((prev) => [...prev, ...res.items]);
      setTotal(res.total);
      setHasMore(res.hasMore);
    } catch {
      /* ignore */
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search vocabulary words or idioms…"
          aria-label="Search key terms"
          className="h-11 w-full rounded-xl border border-border bg-surface pl-11 pr-11 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      <p className="text-sm text-muted tabular">
        {total.toLocaleString()} {total === 1 ? "term" : "terms"}
        {loading ? " · Loading…" : ""}
      </p>

      {items.length === 0 ? (
        <Card className="border-dashed p-8 text-center text-muted">
          No matching vocabulary terms found.
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((kt) => (
            <Card
              key={kt.id}
              className="group relative flex items-center justify-between gap-3 p-4 transition-shadow hover:border-primary/40 hover:shadow-sm"
            >
              <div className="min-w-0">
                <Link
                  href={`/study/vocabulary/${encodeURIComponent(kt.normalizedTerm)}`}
                  className="block truncate font-semibold after:absolute after:inset-0 group-hover:text-primary"
                >
                  {kt.term}
                </Link>
                <p className="text-xs text-muted tabular">
                  Tested in {kt.questionCount} {kt.questionCount === 1 ? "question" : "questions"}
                </p>
              </div>
              <div className="relative z-10 shrink-0">
                <BookmarkButton itemType="key_term" itemId={kt.id} compact />
              </div>
            </Card>
          ))}
        </div>
      )}

      {hasMore && (
        <div className="flex justify-center pt-2">
          <Button variant="outline" onClick={() => void loadMore()} disabled={loading}>
            {loading && <Loader2 className="animate-spin" aria-hidden="true" />}
            Load more terms
          </Button>
        </div>
      )}
    </div>
  );
}
