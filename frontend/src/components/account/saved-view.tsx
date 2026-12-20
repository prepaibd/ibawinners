"use client";
import { Bookmark, BookMarked, FileQuestion, Loader2, Tags, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { AppWorkspaceShell } from "@/components/app/app-workspace-shell";
import { RichMathText } from "@/components/shared/rich-math-text";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { googleLoginUrl } from "@/lib/api/auth";
import { useAppState, useHydrated } from "@/lib/store/app-store";
import { removeBookmarkById, useBookmarksStore } from "@/lib/store/bookmarks-store";
import { cn } from "@/lib/utils";
import type {
  BookmarkItemType,
  BookmarkKeyTermPreview,
  BookmarkOut,
  BookmarkQuestionPreview,
  BookmarkTopicPreview,
} from "@/types/api";

type Tab = "all" | BookmarkItemType;

export function SavedView() {
  const hydrated = useHydrated();
  const user = useAppState((s) => s.user);
  const { items, loading } = useBookmarksStore();
  const [tab, setTab] = useState<Tab>("all");
  const [removingId, setRemovingId] = useState<string | null>(null);

  const filtered = items.filter((b) => tab === "all" || b.itemType === tab);
  const counts: Record<Tab, number> = {
    all: items.length,
    question: items.filter((b) => b.itemType === "question").length,
    topic: items.filter((b) => b.itemType === "topic").length,
    key_term: items.filter((b) => b.itemType === "key_term").length,
  };

  const handleRemove = async (id: string) => {
    setRemovingId(id);
    try {
      await removeBookmarkById(id);
    } finally {
      setRemovingId(null);
    }
  };

  const sidebarContent = (
    <div className="space-y-1">
      <p className="px-1.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-muted">
        Collections
      </p>
      {(
        [
          { key: "all", label: "All Saved", Icon: Bookmark },
          { key: "question", label: "Questions", Icon: FileQuestion },
          { key: "topic", label: "Topics", Icon: Tags },
          { key: "key_term", label: "Vocabulary", Icon: BookMarked },
        ] as const
      ).map(({ key, label, Icon }) => (
        <button
          key={key}
          type="button"
          aria-pressed={tab === key}
          onClick={() => setTab(key)}
          className={cn(
            "flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors",
            tab === key ? "bg-primary-tint text-primary" : "text-foreground hover:bg-surface-2",
          )}
        >
          <span className="flex items-center gap-2">
            <Icon className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{label}</span>
          </span>
          <span className="text-[11px] telemetry">{counts[key]}</span>
        </button>
      ))}
    </div>
  );

  let mainContent: React.ReactNode;
  if (!hydrated) {
    mainContent = <div className="h-64 animate-pulse rounded-xl bg-surface-2" />;
  } else if (!user) {
    mainContent = (
      <Card className="mx-auto max-w-md p-8 text-center">
        <Bookmark className="mx-auto size-10 text-primary" aria-hidden="true" />
        <h2 className="mt-3 text-lg font-bold">Sign in to view your saved items</h2>
        <p className="mt-1 text-sm text-muted">
          Bookmark tricky questions, study topics, and vocabulary words to review across devices.
        </p>
        <a href={googleLoginUrl("/saved")} className={buttonVariants({ className: "mt-5" })}>
          Continue with Google
        </a>
      </Card>
    );
  } else {
    mainContent = (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Saved Items</h1>
          <p className="mt-1 text-sm text-muted">
            Questions, topics, and vocabulary you bookmarked for rapid revision.
          </p>
        </div>

        {loading && items.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-12 text-muted">
            <Loader2 className="size-5 animate-spin text-primary" />
            <span>Loading bookmarks…</span>
          </div>
        ) : filtered.length === 0 ? (
          <Card className="border-dashed p-10 text-center">
            <Bookmark className="mx-auto size-8 text-muted" aria-hidden="true" />
            <p className="mt-3 font-semibold">No saved items yet</p>
            <p className="mt-1 text-sm text-muted">
              Tap the Save button on any question, topic, or vocabulary term to keep it here.
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <Link href="/papers" className={buttonVariants({ variant: "outline", size: "sm" })}>
                Browse Past Questions
              </Link>
              <Link href="/study" className={buttonVariants({ size: "sm" })}>
                Study Syllabus
              </Link>
            </div>
          </Card>
        ) : (
          <div className="space-y-3">
            {filtered.map((b: BookmarkOut) => {
              if (b.itemType === "question") {
                const p = b.preview as BookmarkQuestionPreview | null;
                return (
                  <Card key={b.id} className="p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone="primary">
                            <FileQuestion className="size-3" aria-hidden="true" /> Question
                          </Badge>
                          {p && (
                            <>
                              <Badge tone="neutral">{p.examTitle}</Badge>
                              <Badge tone="secondary">{p.topicName}</Badge>
                              <Badge tone="neutral">{p.difficulty}</Badge>
                            </>
                          )}
                        </div>
                        <div className="mt-2.5 line-clamp-3 text-sm leading-relaxed">
                          {p?.stem ? (
                            <RichMathText text={p.stem} />
                          ) : (
                            <span className="italic text-muted">Shared-instruction question</span>
                          )}
                        </div>
                        {b.note && (
                          <p className="mt-2 rounded-lg bg-surface-2 px-3 py-1.5 text-xs text-muted">
                            Note: {b.note}
                          </p>
                        )}
                        {p && (
                          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold">
                            <Link
                              href={`/solve/question/${encodeURIComponent(p.slug)}`}
                              className="text-primary hover:underline"
                            >
                              Practise question →
                            </Link>
                            <Link
                              href={`/papers/${p.examSlug}`}
                              className="text-muted hover:text-foreground hover:underline"
                            >
                              Open {p.examTitle} →
                            </Link>
                          </div>
                        )}
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Remove bookmark"
                        disabled={removingId === b.id}
                        onClick={() => void handleRemove(b.id)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </Card>
                );
              }

              if (b.itemType === "topic") {
                const p = b.preview as BookmarkTopicPreview | null;
                return (
                  <Card key={b.id} className="flex items-center justify-between gap-3 p-4 sm:p-5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <Badge tone="secondary">
                          <Tags className="size-3" aria-hidden="true" /> Topic
                        </Badge>
                        {p && (
                          <span className="text-xs text-muted telemetry">
                            {p.questionCount} questions
                          </span>
                        )}
                      </div>
                      <Link
                        href={p ? `/study/${p.slug}` : "/study"}
                        className="mt-1.5 block font-bold hover:text-primary"
                      >
                        {p?.name ?? b.itemId}
                      </Link>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Remove bookmark"
                      disabled={removingId === b.id}
                      onClick={() => void handleRemove(b.id)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </Card>
                );
              }

              const p = b.preview as BookmarkKeyTermPreview | null;
              return (
                <Card key={b.id} className="flex items-center justify-between gap-3 p-4 sm:p-5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge tone="accent">
                        <BookMarked className="size-3" aria-hidden="true" /> Vocabulary
                      </Badge>
                      {p && (
                        <span className="text-xs text-muted telemetry">
                          {p.questionCount} questions
                        </span>
                      )}
                    </div>
                    <Link
                      href={
                        p
                          ? `/study/vocabulary/${encodeURIComponent(p.normalizedTerm)}`
                          : "/study/vocabulary"
                      }
                      className="mt-1.5 block font-bold hover:text-primary"
                    >
                      {p?.term ?? b.itemId}
                    </Link>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Remove bookmark"
                    disabled={removingId === b.id}
                    onClick={() => void handleRemove(b.id)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <AppWorkspaceShell
      sidebarTitle="Saved Collections"
      collapsedLabel="Saved"
      sidebar={sidebarContent}
    >
      {mainContent}
    </AppWorkspaceShell>
  );
}
