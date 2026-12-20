"use client";
import { BookMarked, BookOpen, FileText, Loader2, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { listExams } from "@/lib/api/exams";
import { listKeyTerms } from "@/lib/api/key-terms";
import { listTopics } from "@/lib/api/taxonomy";
import type { ExamSummary, KeyTermSummary, TopicSummaryOut } from "@/types/api";

interface QuickJumpItem {
  id: string;
  kind: "paper" | "topic" | "vocab";
  title: string;
  subtitle: string;
  href: string;
}

export function QuickJumpDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [exams, setExams] = useState<ExamSummary[] | null>(null);
  const [topics, setTopics] = useState<TopicSummaryOut[] | null>(null);
  const [terms, setTerms] = useState<KeyTermSummary[]>([]);
  const [loading, setLoading] = useState(false);

  // Lazily load exams & topics once when first opened
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setTimeout(() => inputRef.current?.focus(), 20);
    if (exams !== null && topics !== null) return;
    let cancelled = false;
    setLoading(true);
    // A failed load stays `null` (not an empty list), so reopening the dialog tries again.
    Promise.all([
      listExams().catch(() => null),
      listTopics().catch(() => null),
      listKeyTerms({ limit: 20, offset: 0 })
        .then((r) => r.items)
        .catch(() => [] as KeyTermSummary[]),
    ])
      .then(([e, t, kt]) => {
        if (cancelled) return;
        if (e) setExams(e);
        if (t) setTopics(t);
        setTerms(kt);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, exams, topics]);

  // Search key terms remotely when typing 2+ chars
  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    const timer = setTimeout(() => {
      listKeyTerms({ q: trimmed, limit: 8, offset: 0 })
        .then((r) => setTerms(r.items))
        .catch(() => undefined);
    }, 180);
    return () => clearTimeout(timer);
  }, [open, query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const results = useMemo<QuickJumpItem[]>(() => {
    const q = query.trim().toLowerCase();
    // Every word must appear somewhere in the paper's text, so "mba 2017" or "dec 2017" match
    // "IBA (DU) MBA December 2017" even though no single field contains the whole query.
    const words = q.split(/\s+/).filter(Boolean);
    const out: QuickJumpItem[] = [];

    for (const e of exams ?? []) {
      const haystack =
        `${e.title} ${e.session} ${e.program} ${e.year ?? ""} ${e.slug}`.toLowerCase();
      if (words.every((w) => haystack.includes(w))) {
        out.push({
          id: `exam-${e.id}`,
          kind: "paper",
          title: e.title,
          subtitle: `${e.program.toUpperCase()} · ${e.questionCount} Qs · ${e.access === "free" ? "Free" : "Premium"}`,
          href: `/papers/${e.slug}`,
        });
      }
      if (out.length >= (q ? 6 : 4)) break;
    }

    let topicHits = 0;
    for (const tp of topics ?? []) {
      const topicText = `${tp.name} ${tp.slug}`.toLowerCase();
      if (words.every((w) => topicText.includes(w))) {
        out.push({
          id: `topic-${tp.id}`,
          kind: "topic",
          title: tp.name,
          subtitle: `${tp.questionCount} past questions`,
          href: `/study/${tp.slug}`,
        });
        topicHits++;
      }
      if (topicHits >= (q ? 6 : 4)) break;
    }

    let termHits = 0;
    for (const kt of terms) {
      if (!q || kt.term.toLowerCase().includes(q)) {
        out.push({
          id: `vocab-${kt.id}`,
          kind: "vocab",
          title: kt.term,
          subtitle: `Vocabulary · ${kt.questionCount} Qs`,
          href: `/study/vocabulary/${encodeURIComponent(kt.normalizedTerm)}`,
        });
        termHits++;
      }
      if (termHits >= (q ? 5 : 3)) break;
    }

    return out;
  }, [exams, topics, terms, query]);

  if (!open) return null;

  const jumpTo = (href: string) => {
    onClose();
    router.push(href);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quick jump"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-16 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-border px-4 py-3">
          <Search className="size-4 shrink-0 text-muted" aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to a past paper, study topic, or vocabulary word…"
            className="flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick jump"
            className="grid size-7 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="sidebar-scroll max-h-80 overflow-y-auto p-2">
          {loading && results.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted">
              <Loader2 className="size-4 animate-spin text-primary" />
              <span>Loading index…</span>
            </div>
          ) : results.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted">
              No matching past questions, topics, or vocabulary terms.
            </p>
          ) : (
            <ul className="space-y-0.5">
              {results.map((item) => {
                const Icon =
                  item.kind === "paper"
                    ? FileText
                    : item.kind === "topic"
                      ? BookOpen
                      : BookMarked;
                const badgeLabel =
                  item.kind === "paper"
                    ? "Past Question"
                    : item.kind === "topic"
                      ? "Topic"
                      : "Vocab";
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => jumpTo(item.href)}
                      className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-surface-2"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-surface-2 text-primary">
                          <Icon className="size-3.5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{item.title}</p>
                          <p className="truncate text-xs text-muted telemetry">{item.subtitle}</p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-md bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted">
                        {badgeLabel}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
