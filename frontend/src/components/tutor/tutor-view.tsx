"use client";
import {
  BookOpenCheck,
  FileQuestion,
  MessageSquare,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { AiInline } from "@/components/ai/ai-reply";
import { ChatComposer, ChatGate, ChatMessages, ReplyLang } from "@/components/ai/chat-parts";
import { chipsFor } from "@/components/ai/chips";
import { useAiChat, type ChatTarget } from "@/components/ai/use-ai-chat";
import { AppWorkspaceShell } from "@/components/app/app-workspace-shell";
import { DataTable, WordBox } from "@/components/shared/question-stimulus";
import { RichMathText } from "@/components/shared/rich-math-text";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  AI_ENABLED,
  AiError,
  getThread,
  listThreads,
  type AiErrorCode,
  type ThreadDetail,
  type ThreadSummary,
} from "@/lib/api/ai";
import { formatDate } from "@/lib/format";
import { useAppState, useHydrated } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";

type Filter = "all" | "question" | "general";
const STARTERS = ["plan", "ds", "percent", "vocab"] as const;

type DateGroup = "Today" | "Yesterday" | "Previous 7 Days" | "Older";

function groupForIso(iso: string): DateGroup {
  const d = new Date(iso);
  const now = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff <= 7) return "Previous 7 Days";
  return "Older";
}

/** Full-height AI Tutor workspace with contextual Chat History sidebar + pinned Go Premium card. */
export function TutorView() {
  const t = useTranslations("tutor");
  const params = useSearchParams();
  const router = useRouter();
  const hydrated = useHydrated();
  const user = useAppState((s) => s.user);
  const ready = AI_ENABLED && !!user;
  const selectedId = params.get("thread");
  const isNew = params.get("new") === "1";

  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [threads, setThreads] = useState<ThreadSummary[] | null>(null);
  const [listError, setListError] = useState(false);

  const refresh = useCallback(() => {
    listThreads()
      .then((x) => {
        setThreads(x);
        setListError(false);
      })
      .catch(() => setListError(true));
  }, []);

  useEffect(() => {
    if (ready) refresh();
  }, [ready, refresh]);

  // Keep newly created general thread pane mounted when its id lands in the URL
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<ThreadDetail | null>(null);
  const [detailError, setDetailError] = useState<AiErrorCode | null>(null);

  useEffect(() => {
    setDetailError(null);
    if (!ready || !selectedId || selectedId === createdId) return;
    let cancelled = false;
    setDetail(null);
    getThread(selectedId)
      .then((d) => !cancelled && setDetail(d))
      .catch((e) => !cancelled && setDetailError(e instanceof AiError ? e.code : "network"));
    return () => {
      cancelled = true;
    };
  }, [ready, selectedId, createdId]);

  const [confirmDelete, setConfirmDelete] = useState<null | (() => Promise<void>)>(null);
  const afterDelete = () => {
    setConfirmDelete(null);
    refresh();
    router.push("/tutor");
  };

  const q = search.trim().toLowerCase();
  const shown = useMemo(
    () =>
      (threads ?? []).filter((x) => {
        if (filter !== "all" && x.kind !== filter) return false;
        if (!q) return true;
        return (
          x.title.toLowerCase().includes(q) ||
          (x.subtitle ?? "").toLowerCase().includes(q) ||
          (x.preview ?? "").toLowerCase().includes(q)
        );
      }),
    [threads, filter, q],
  );

  const grouped = useMemo(() => {
    const order: DateGroup[] = ["Today", "Yesterday", "Previous 7 Days", "Older"];
    const map = new Map<DateGroup, ThreadSummary[]>();
    for (const g of order) map.set(g, []);
    for (const th of shown) {
      map.get(groupForIso(th.updatedAt))?.push(th);
    }
    return order
      .map((g) => ({ group: g, items: map.get(g) ?? [] }))
      .filter((x) => x.items.length > 0);
  }, [shown]);

  const count = (k: Filter) => (threads ?? []).filter((x) => k === "all" || x.kind === k).length;
  const back = () => router.push("/tutor");
  const onDelete = (fn: () => Promise<void>) => setConfirmDelete(() => fn);

  const sidebarContent = !ready ? (
    <div className="space-y-3 p-1 text-xs text-muted">
      <p className="font-semibold text-foreground">{t("title")}</p>
      <p>{t("subtitle")}</p>
    </div>
  ) : (
    <div className="space-y-3">
      <Link href="/tutor?new=1" className={buttonVariants({ size: "sm", className: "h-9 w-full" })}>
        <Plus className="size-4" aria-hidden="true" /> {t("newChat")}
      </Link>

      <div
        role="group"
        aria-label={t("filter")}
        className="grid grid-cols-3 gap-0.5 rounded-lg bg-surface-2 p-1 text-[11px] font-semibold"
      >
        {(["all", "question", "general"] as const).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={cn(
              "rounded-md px-1.5 py-1 transition-colors",
              filter === f
                ? "bg-surface text-foreground shadow-xs"
                : "text-muted hover:text-foreground",
            )}
          >
            {t(`filters.${f}`)}{" "}
            <span className="opacity-70 telemetry">{threads ? count(f) : ""}</span>
          </button>
        ))}
      </div>

      <div className="relative">
        <Search
          className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search chat history…"
          aria-label="Search chat history"
          className="h-8 w-full rounded-lg border border-border bg-surface pl-8 pr-7 text-xs outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch("")}
            aria-label="Clear search"
            className="absolute right-1.5 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded text-muted hover:text-foreground"
          >
            <X className="size-3" />
          </button>
        )}
      </div>

      <div aria-label={t("listLabel")} className="space-y-3 pt-1">
        {threads === null && !listError && (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-14 animate-pulse rounded-lg bg-surface-2" />
            ))}
          </div>
        )}

        {listError && (
          <p className="p-4 text-center text-xs text-muted">
            {t("loadError")}{" "}
            <button type="button" className="font-semibold text-primary" onClick={refresh}>
              {t("retry")}
            </button>
          </p>
        )}

        {threads && shown.length === 0 && (
          <p className="p-5 text-center text-xs text-muted">
            {q ? "No matching chats." : t(`empty.${filter}`)}
          </p>
        )}

        {grouped.map(({ group, items }) => (
          <div key={group}>
            <p className="mb-1 px-1.5 text-[10px] font-bold uppercase tracking-wider text-muted">
              {group}
            </p>
            <ul className="space-y-0.5">
              {items.map((th) => {
                const active = th.id === selectedId;
                return (
                  <li key={th.id}>
                    <Link
                      href={`/tutor?thread=${th.id}`}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex gap-2.5 rounded-lg p-2 transition-colors",
                        active
                          ? "bg-primary-tint text-primary"
                          : "text-foreground hover:bg-surface-2",
                      )}
                    >
                      <span
                        className={cn(
                          "mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg",
                          th.kind === "question"
                            ? "bg-secondary-tint text-secondary"
                            : "bg-primary-tint text-primary",
                        )}
                        aria-hidden="true"
                      >
                        {th.kind === "question" ? (
                          <FileQuestion className="size-3.5" />
                        ) : (
                          <MessageSquare className="size-3.5" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-1.5">
                          <span className="truncate text-xs font-semibold">{th.title}</span>
                          <span className="ml-auto shrink-0 text-[10px] text-muted telemetry">
                            <When iso={th.updatedAt} />
                          </span>
                        </span>
                        <span className="block truncate text-[11px] text-muted">
                          {th.kind === "question" ? th.subtitle : t("generalChat")}
                        </span>
                        {th.preview && (
                          <span className="mt-0.5 block truncate text-[11px] text-muted/80">
                            {th.preview}
                          </span>
                        )}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );

  let pane: React.ReactNode;
  if (!hydrated) {
    pane = <div className="m-6 flex-1 animate-pulse rounded-xl bg-surface-2" />;
  } else if (!ready) {
    pane = (
      <div className="m-auto w-full max-w-md p-6">
        <ChatGate signedIn={!!user} />
      </div>
    );
  } else if (isNew || (selectedId && selectedId === createdId)) {
    pane = (
      <GeneralPane
        key="general"
        threadId={isNew ? null : selectedId}
        initial={null}
        onCreated={(id) => {
          setCreatedId(id);
          router.replace(`/tutor?thread=${id}`);
        }}
        onReply={refresh}
        onDelete={onDelete}
      />
    );
  } else if (selectedId && detail?.id === selectedId) {
    pane =
      detail.kind === "general" ? (
        <GeneralPane
          key={detail.id}
          threadId={selectedId}
          initial={detail}
          onReply={refresh}
          onDelete={onDelete}
        />
      ) : (
        <QuestionPane
          key={detail.id}
          detail={detail}
          onReply={refresh}
          onDelete={onDelete}
        />
      );
  } else if (selectedId && detailError) {
    pane = (
      <div className="m-auto max-w-xs p-6 text-center">
        <p className="font-semibold">
          {detailError === "not_found" ? t("notFound.title") : t("loadError")}
        </p>
        {detailError === "not_found" && (
          <p className="mt-1 text-sm text-muted">{t("notFound.desc")}</p>
        )}
        <Button className="mt-4" variant="outline" onClick={back}>
          {t("backToList")}
        </Button>
      </div>
    );
  } else if (selectedId) {
    pane = <div className="m-6 flex-1 animate-pulse rounded-xl bg-surface-2" />;
  } else {
    // Default open view: clean welcome + instant starter prompts
    pane = (
      <GeneralPane
        key="welcome-new"
        threadId={null}
        initial={null}
        onCreated={(id) => {
          setCreatedId(id);
          router.replace(`/tutor?thread=${id}`);
        }}
        onReply={refresh}
        onDelete={onDelete}
      />
    );
  }

  return (
    <AppWorkspaceShell
      sidebarTitle="AI Chat History"
      collapsedLabel="Chat History"
      sidebar={sidebarContent}
      fullHeight
      mainClassName="bg-surface"
    >
      <div className="flex min-h-0 flex-1 flex-col">{pane}</div>

      <Dialog
        open={!!confirmDelete}
        onClose={() => setConfirmDelete(null)}
        title={t("delete.title")}
        description={t("delete.desc")}
      >
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => setConfirmDelete(null)}>
            {t("delete.cancel")}
          </Button>
          <Button onClick={() => void confirmDelete?.().then(afterDelete)}>
            {t("delete.confirm")}
          </Button>
        </div>
      </Dialog>
    </AppWorkspaceShell>
  );
}

function When({ iso }: { iso: string }) {
  const t = useTranslations("tutor");
  const locale = useLocale();
  const d = new Date(iso);
  const now = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff === 0) {
    return (
      <>
        {d.toLocaleTimeString(locale === "bn" ? "bn-BD" : "en-GB", {
          hour: "2-digit",
          minute: "2-digit",
        })}
      </>
    );
  }
  if (diff === 1) return <>{t("yesterday")}</>;
  return <>{formatDate(iso, locale)}</>;
}

/* ------------------------------------------------------------------ panes */

type PaneProps = {
  onReply: () => void;
  onDelete: (fn: () => Promise<void>) => void;
};

function PaneHeader({
  icon,
  title,
  subtitle,
  lang,
  setLang,
  onDelete,
  canDelete,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  lang: "en" | "bn";
  setLang: (l: "en" | "bn") => void;
  onDelete: () => void;
  canDelete: boolean;
}) {
  const t = useTranslations("tutor");
  return (
    <header className="flex h-14 shrink-0 items-center gap-2.5 border-b border-border px-4 sm:px-6">
      <span className="shrink-0" aria-hidden="true">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-sm font-bold leading-tight">{title}</h1>
        <p className="truncate text-xs text-muted">{subtitle}</p>
      </div>
      <ReplyLang lang={lang} setLang={setLang} />
      {canDelete && (
        <Button
          variant="ghost"
          size="icon"
          aria-label={t("delete.cta")}
          title={t("delete.cta")}
          onClick={onDelete}
        >
          <Trash2 className="size-4" />
        </Button>
      )}
    </header>
  );
}

function useLang() {
  const locale = useLocale();
  return useState<"en" | "bn">(locale === "bn" ? "bn" : "en");
}

function GeneralPane({
  threadId,
  initial,
  onCreated,
  onReply,
  onDelete,
}: PaneProps & {
  threadId: string | null;
  initial: ThreadDetail | null;
  onCreated?: (id: string) => void;
}) {
  const t = useTranslations("tutor");
  const [lang, setLang] = useLang();
  const target = useMemo<ChatTarget>(() => ({ kind: "general", threadId }), [threadId]);
  const chat = useAiChat(target, { initial, onThreadCreated: onCreated, onReply });
  const title =
    chat.title ?? (chat.messages[0]?.role === "user" ? chat.messages[0].text : t("newChat"));

  return (
    <>
      <PaneHeader
        icon={<MessageSquare className="size-4 text-primary" />}
        title={title}
        subtitle={t("generalChat")}
        lang={lang}
        setLang={setLang}
        canDelete={!!chat.threadId}
        onDelete={() => onDelete(chat.remove)}
      />
      <div className="sidebar-scroll flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-5 sm:px-6">
          <ChatMessages
            className="flex-1 overflow-visible"
            messages={chat.messages}
            pending={chat.pending}
            loading={chat.loading}
            error={chat.error ?? (chat.loadError ? { code: chat.loadError, retry: () => undefined } : null)}
            lang={lang}
            empty={
              <div className="m-auto w-full max-w-lg py-6 text-center">
                <span className="mx-auto grid size-11 place-items-center rounded-2xl bg-primary-tint text-primary">
                  <Sparkles className="size-5" aria-hidden="true" />
                </span>
                <p className="mt-3 text-lg font-bold">{t("general.title")}</p>
                <p className="mt-1 text-sm text-muted">{t("general.desc")}</p>
                <div className="mt-6 grid gap-2.5 text-left sm:grid-cols-2">
                  {STARTERS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      disabled={chat.pending}
                      onClick={() => void chat.send({ message: t(`starters.${s}`) }, lang)}
                      className="rounded-xl border border-border bg-surface px-4 py-3 text-sm font-medium transition-colors hover:border-primary hover:bg-primary-tint/40 disabled:opacity-50"
                    >
                      {t(`starters.${s}`)}
                    </button>
                  ))}
                </div>
                <p className="mt-4 text-xs text-muted">{t("general.countsNote")}</p>
              </div>
            }
          />
        </div>
      </div>
      <footer className="shrink-0 border-t border-border px-4 py-3 sm:px-6">
        <div className="mx-auto w-full max-w-3xl">
          <ChatComposer
            pending={chat.pending || !chat.loaded}
            usage={chat.usage}
            onSend={(m) => chat.send({ message: m }, lang)}
            placeholder={t("general.placeholder")}
          />
        </div>
      </footer>
    </>
  );
}

function QuestionPane({
  detail,
  onReply,
  onDelete,
}: PaneProps & { detail: ThreadDetail }) {
  const t = useTranslations("tutor");
  const ta = useTranslations("ai");
  const [lang, setLang] = useLang();
  const q = detail.question;
  const questionRef = detail.questionId ?? q?.id ?? "";
  const target = useMemo<ChatTarget>(
    () => ({ kind: "question", questionId: questionRef, chosen: detail.chosen }),
    [questionRef, detail.chosen],
  );
  const chat = useAiChat(target, { initial: detail, onReply });
  const chosenParts = new Set(
    (detail.chosen ?? "")
      .split(",")
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean),
  );
  const canExplainWrong =
    Boolean(detail.chosen) &&
    q !== null &&
    q.status === "ok" &&
    q.answerType !== "open_ended" &&
    (q.correctOptions.length > 0
      ? !(
          chosenParts.size === q.correctOptions.length &&
          q.correctOptions.every((c) => chosenParts.has(c.toUpperCase()))
        )
      : (detail.chosen ?? "").trim().toLowerCase() !== (q.answerText ?? "").trim().toLowerCase());

  return (
    <>
      <PaneHeader
        icon={<FileQuestion className="size-4 text-secondary" />}
        title={detail.title}
        subtitle={detail.subtitle}
        lang={lang}
        setLang={setLang}
        canDelete
        onDelete={() => onDelete(chat.remove)}
      />
      <div className="sidebar-scroll flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-4 sm:px-6">
          {q && (
            <details className="group mb-4 rounded-xl border border-border bg-surface-2/70 text-sm">
              <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 font-semibold">
                <FileQuestion className="size-4 text-secondary" aria-hidden="true" />{" "}
                {t("question.show")}
                <Link
                  href={`/solve/question/${encodeURIComponent(q.slug)}`}
                  className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                  onClick={(e) => e.stopPropagation()}
                >
                  <BookOpenCheck className="size-3.5" aria-hidden="true" /> {t("question.open")}
                </Link>
              </summary>
              <div className="space-y-3 px-4 pb-4">
                {q.passage && (
                  <div className="max-h-48 overflow-y-auto rounded-lg bg-surface p-3 text-muted">
                    <RichMathText as="div" text={q.passage} />
                  </div>
                )}
                {q.instruction && (
                  <p className="italic text-muted">
                    <RichMathText text={q.instruction} />
                  </p>
                )}
                {q.wordBox && q.wordBox.length > 0 && <WordBox words={q.wordBox} />}
                {q.groupTable && <DataTable data={q.groupTable} />}
                {q.stem && (
                  <div className="font-medium leading-relaxed">
                    <RichMathText as="div" text={q.stem} />
                  </div>
                )}
                {q.table && <DataTable data={q.table} />}
                {q.options.length > 0 && (
                  <ul className="space-y-1.5">
                    {q.options.map((o) => {
                      const right = q.correctOptions.includes(o.label);
                      const mine = chosenParts.has(o.label.toUpperCase());
                      return (
                        <li
                          key={o.label}
                          className={cn(
                            "flex items-center gap-2 rounded-lg border px-3 py-2",
                            right
                              ? "border-success bg-success-tint"
                              : mine
                                ? "border-error bg-error-tint"
                                : "border-border bg-surface",
                          )}
                        >
                          <span className="font-bold">{o.label}.</span>
                          <span className="flex-1">
                            <AiInline text={o.text ?? ""} />
                          </span>
                          {mine && (
                            <Badge tone={right ? "success" : "error"}>{t("question.yours")}</Badge>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
                {q.options.length === 0 && q.answerText && (
                  <p className="text-xs font-semibold text-success">
                    Official answer: {q.answerText}
                  </p>
                )}
              </div>
            </details>
          )}
          <ChatMessages
            className="flex-1 overflow-visible"
            messages={chat.messages}
            pending={chat.pending}
            loading={chat.loading}
            error={chat.error}
            lang={lang}
          />
        </div>
      </div>
      <footer className="shrink-0 border-t border-border px-4 py-3 sm:px-6">
        <div className="mx-auto w-full max-w-3xl">
          <ChatComposer
            pending={chat.pending || !chat.loaded}
            usage={chat.usage}
            onSend={(m) => chat.send({ message: m }, lang)}
            chips={
              questionRef
                ? chipsFor({
                    chosen: detail.chosen,
                    canExplainWrong,
                    answerType: detail.question?.answerType,
                  }).map((c) => ({
                    key: c,
                    label: ta(`chips.${c}`),
                    onClick: () => void chat.send({ chip: c }, lang),
                  }))
                : []
            }
          />
        </div>
      </footer>
    </>
  );
}
