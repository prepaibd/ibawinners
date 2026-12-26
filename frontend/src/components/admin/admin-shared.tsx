"use client";
import { ExternalLink, Loader2, StickyNote } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { RichMathText } from "@/components/shared/rich-math-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api/http";
import { formatDate, formatDifficulty } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { BookmarkQuestionPreview, Plan, StudentResult } from "@/types/api";

export interface AdminTabProps {
  /** Bumped after any admin edit, so lists refetch. */
  version: number;
  onChanged: () => void;
  onOpenUser: (userId: string) => void;
}

export const fieldClass =
  "h-10 rounded-lg border border-border bg-surface px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/25";

export function formatBillingPlan(plan: string): string {
  return plan === "halfyear" ? "6 Months (180d)" : "3 Months (90d)";
}

/** Server message, preferring the specific field problem over "Request validation failed." */
export function errorText(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) return fallback;
  const detail = err.details?.[0]?.message.replace(/^Value error, /, "");
  return detail ?? err.message;
}

/** End of the picked local day, so "until 5 Jan" includes 5 Jan. */
export function endOfDayIso(date: string): string {
  return new Date(`${date}T23:59:59`).toISOString();
}

/** Today as YYYY-MM-DD in local time, for `<input type="date" min>`. */
export function todayInputValue(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

export function useDebounced<T>(value: T, ms = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

/**
 * Paged list with "load more". `load` must be memoized: a new `load` or `version` refetches from
 * the start, and responses from superseded requests are dropped.
 */
export function usePagedList<I, P extends { items: I[]; total: number; hasMore: boolean }>(
  load: (offset: number) => Promise<P>,
  version: number,
) {
  const [page, setPage] = useState<P | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);

  const run = useCallback(
    async (offset: number, previous: I[]) => {
      const id = ++request.current;
      setLoading(true);
      setError(null);
      try {
        const next = await load(offset);
        if (id === request.current) setPage({ ...next, items: [...previous, ...next.items] });
      } catch (err) {
        if (id === request.current) setError(errorText(err, "Could not load this list."));
      } finally {
        if (id === request.current) setLoading(false);
      }
    },
    [load],
  );

  useEffect(() => {
    void run(0, []);
    return () => {
      request.current++;
    };
  }, [run, version]);

  const loadMore = () => {
    if (page) void run(page.items.length, page.items);
  };
  return { page, loading, error, loadMore };
}

export function ErrorNote({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-lg bg-error-tint px-4 py-3 text-sm text-error">
      {children}
    </p>
  );
}

/** Loading skeleton, error, empty state, then the list and its "Load more" button. */
export function PagedList({
  list,
  empty,
  children,
}: {
  list: {
    page: { items: unknown[]; total: number; hasMore: boolean } | null;
    loading: boolean;
    error: string | null;
    loadMore: () => void;
  };
  empty: string;
  children: React.ReactNode;
}) {
  const { page, loading, error, loadMore } = list;
  return (
    <div className="space-y-3" aria-busy={loading}>
      <ErrorNote>{error}</ErrorNote>
      {!page && loading && <div className="h-48 animate-pulse rounded-xl bg-surface-2" />}
      {page && page.items.length === 0 && (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted">
          {empty}
        </p>
      )}
      {page && page.items.length > 0 && (
        <>
          <div className={cn("transition-opacity", loading && "opacity-60")}>{children}</div>
          <div className="flex items-center justify-between gap-3 text-xs text-muted">
            <span className="tabular">
              Showing {page.items.length} of {page.total}
            </span>
            {page.hasMore && (
              <Button size="sm" variant="outline" disabled={loading} onClick={loadMore}>
                {loading && <Loader2 className="animate-spin" />}
                Load more
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export function Pills<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: React.ReactNode }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors",
            value === o.value
              ? "border-primary bg-primary-tint text-primary"
              : "border-border bg-surface text-muted hover:bg-surface-2 hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** First click arms the button, second click runs it. Disarms on blur. */
export function ConfirmButton({
  onConfirm,
  confirmLabel,
  children,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "onClick"> & {
  onConfirm: () => void;
  confirmLabel: string;
}) {
  const [armed, setArmed] = useState(false);
  return (
    <Button
      {...props}
      className={cn(props.className, armed && "border-error text-error")}
      onBlur={() => setArmed(false)}
      onClick={() => {
        if (armed) onConfirm();
        setArmed(!armed);
      }}
    >
      {armed ? confirmLabel : children}
    </Button>
  );
}

export function PlanBadge({
  user,
}: {
  user: { plan: Plan; effectivePlan: Plan; planRenewsAt: string | null };
}) {
  if (user.effectivePlan === "premium") {
    return (
      <Badge tone="accent">
        Premium · {user.planRenewsAt ? `until ${formatDate(user.planRenewsAt)}` : "Lifetime"}
      </Badge>
    );
  }
  if (user.planRenewsAt) {
    return <Badge tone="error">Expired {formatDate(user.planRenewsAt)}</Badge>;
  }
  return <Badge tone="neutral">Free</Badge>;
}

export function VerdictBadge({ result }: { result: StudentResult }) {
  if (result === "wrong") return <Badge tone="error">Got wrong</Badge>;
  if (result === "correct") return <Badge tone="success">Got right</Badge>;
  return <Badge tone="neutral">Not attempted</Badge>;
}

export function StudentNote({ note }: { note: string | null }) {
  if (!note) return null;
  return (
    <p className="flex gap-2 rounded-lg bg-accent-tint px-3 py-2 text-xs text-foreground">
      <StickyNote className="mt-0.5 size-3.5 shrink-0 text-warning" aria-hidden="true" />
      <span className="min-w-0 whitespace-pre-line break-words">{note}</span>
    </p>
  );
}

export function QuestionPreview({ question: q }: { question: BookmarkQuestionPreview }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        <Badge tone="primary">{q.examTitle}</Badge>
        <Badge tone="neutral" className="capitalize">
          {q.subjectSlug}
        </Badge>
        <Badge tone="secondary">{q.topicName}</Badge>
        <Badge tone="neutral">{formatDifficulty(q.difficulty)}</Badge>
      </div>
      <div className="line-clamp-4 break-words text-sm leading-relaxed">
        {q.stem ? (
          <RichMathText text={q.stem} />
        ) : (
          <span className="italic text-muted">Shared-instruction question</span>
        )}
      </div>
      <Link
        href={`/solve/question/${encodeURIComponent(q.slug)}`}
        target="_blank"
        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
      >
        Open question
        <ExternalLink className="size-3" aria-hidden="true" />
        <span className="sr-only">(opens in a new tab)</span>
      </Link>
    </div>
  );
}

export function StudentButton({
  name,
  email,
  onClick,
}: {
  name: string;
  email: string;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="group min-w-0 text-left">
      <span className="font-semibold group-hover:text-primary group-hover:underline">{name}</span>{" "}
      <span className="break-all text-xs text-muted">{email}</span>
    </button>
  );
}
