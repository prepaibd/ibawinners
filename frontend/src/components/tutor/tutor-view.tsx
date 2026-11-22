"use client";
import { ArrowLeft, BookOpenCheck, FileQuestion, MessageSquare, Plus, Sparkles, Trash2 } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useRouter } from "@/i18n/navigation";
import { AiInline } from "@/components/ai/ai-reply";
import { ChatComposer, ChatGate, ChatMessages, ReplyLang } from "@/components/ai/chat-parts";
import { chipsFor } from "@/components/ai/chips";
import { useAiChat, type ChatTarget } from "@/components/ai/use-ai-chat";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { AI_ENABLED, AiError, getThread, listThreads, type AiErrorCode, type ThreadDetail, type ThreadSummary } from "@/lib/api/ai";
import { formatDate } from "@/lib/format";
import { useAppState, useHydrated } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";

type Filter = "all" | "question" | "general";
const STARTERS = ["plan", "ds", "percent", "vocab"] as const;

/** Chat list + conversation. On phones the list and the conversation are separate screens. */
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

  // A general chat started on this page: keep its pane mounted when its id lands in the URL.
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

  if (!hydrated) return <div className="h-[70dvh] animate-pulse rounded-xl bg-surface-2" />;
  if (!ready) {
    return (
      <div className="space-y-4">
        <Header />
        <Card className="flex min-h-80 p-6"><ChatGate signedIn={!!user} /></Card>
      </div>
    );
  }

  const shown = (threads ?? []).filter((x) => filter === "all" || x.kind === filter);
  const count = (k: Filter) => (threads ?? []).filter((x) => k === "all" || x.kind === k).length;
  const open = isNew || !!selectedId;
  const back = () => router.push("/tutor");
  const onDelete = (fn: () => Promise<void>) => setConfirmDelete(() => fn);

  let pane: React.ReactNode;
  if (isNew || (selectedId && selectedId === createdId)) {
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
        onBack={back}
        onDelete={onDelete}
      />
    );
  } else if (selectedId && detail?.id === selectedId) {
    pane =
      detail.kind === "general" ? (
        <GeneralPane key="general" threadId={selectedId} initial={detail} onReply={refresh} onBack={back} onDelete={onDelete} />
      ) : (
        <QuestionPane key={detail.id} detail={detail} onReply={refresh} onBack={back} onDelete={onDelete} />
      );
  } else if (selectedId && detailError) {
    pane = (
      <div className="m-auto max-w-xs p-6 text-center">
        <p className="font-semibold">{detailError === "not_found" ? t("notFound.title") : t("loadError")}</p>
        {detailError === "not_found" && <p className="mt-1 text-sm text-muted">{t("notFound.desc")}</p>}
        <Button className="mt-4" variant="outline" onClick={back}>{t("backToList")}</Button>
      </div>
    );
  } else if (selectedId) {
    pane = <div className="m-4 flex-1 animate-pulse rounded-xl bg-surface-2" />;
  } else {
    pane = (
      <div className="m-auto max-w-sm p-6 text-center">
        <Sparkles className="mx-auto size-9 text-primary" aria-hidden="true" />
        <p className="mt-3 font-semibold">{t("welcome.title")}</p>
        <p className="mt-1 text-sm text-muted">{t("welcome.desc")}</p>
        <Link href="/tutor?new=1" className={buttonVariants({ className: "mt-5" })}><Plus /> {t("newChat")}</Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className={cn(open && "hidden lg:block")}><Header /></div>
      <Card className="grid h-[calc(100dvh-12.5rem)] min-h-[420px] grid-cols-[minmax(0,1fr)] overflow-hidden p-0 lg:h-[calc(100dvh-13.5rem)] lg:grid-cols-[320px_minmax(0,1fr)]">
        {/* List */}
        <div className={cn("flex min-h-0 flex-col border-border lg:border-r", open && "hidden lg:flex")}>
          <div className="space-y-3 border-b border-border p-3">
            <Link href="/tutor?new=1" className={buttonVariants({ className: "w-full" })}><Plus /> {t("newChat")}</Link>
            <div role="group" aria-label={t("filter")} className="grid grid-cols-3 gap-1 rounded-lg bg-surface-2 p-1 text-xs font-semibold">
              {(["all", "question", "general"] as const).map((f) => (
                <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={cn("rounded-md px-2 py-1.5", filter === f ? "bg-surface text-foreground shadow-sm" : "text-muted hover:text-foreground")}>
                  {t(`filters.${f}`)} <span className="tabular opacity-70">{threads ? count(f) : ""}</span>
                </button>
              ))}
            </div>
          </div>
          <ul className="flex-1 overflow-y-auto p-2" aria-label={t("listLabel")}>
            {threads === null && !listError && [0, 1, 2].map((i) => <li key={i} className="m-1 h-16 animate-pulse rounded-lg bg-surface-2" />)}
            {listError && (
              <li className="p-4 text-center text-sm text-muted">
                {t("loadError")} <button type="button" className="font-semibold text-primary" onClick={refresh}>{t("retry")}</button>
              </li>
            )}
            {threads && shown.length === 0 && <li className="p-6 text-center text-sm text-muted">{t(`empty.${filter}`)}</li>}
            {shown.map((th) => (
              <li key={th.id}>
                <Link
                  href={`/tutor?thread=${th.id}`}
                  aria-current={th.id === selectedId ? "page" : undefined}
                  className={cn("flex gap-3 rounded-lg p-2.5 hover:bg-surface-2", th.id === selectedId && "bg-primary-tint hover:bg-primary-tint")}
                >
                  <span className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg", th.kind === "question" ? "bg-secondary-tint text-secondary" : "bg-primary-tint text-primary")} aria-hidden="true">
                    {th.kind === "question" ? <FileQuestion className="size-4" /> : <MessageSquare className="size-4" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="truncate text-sm font-semibold">{th.title}</span>
                      <span className="ml-auto shrink-0 text-[11px] text-muted tabular"><When iso={th.updatedAt} /></span>
                    </span>
                    <span className="block truncate text-xs text-muted">{th.kind === "question" ? th.subtitle : t("generalChat")}</span>
                    {th.preview && <span className="mt-0.5 block truncate text-xs text-muted/80">{th.preview}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>

        {/* Conversation */}
        <div className={cn("flex min-h-0 flex-col", !open && "hidden lg:flex")}>{pane}</div>
      </Card>

      <Dialog open={!!confirmDelete} onClose={() => setConfirmDelete(null)} title={t("delete.title")} description={t("delete.desc")}>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => setConfirmDelete(null)}>{t("delete.cancel")}</Button>
          <Button onClick={() => void confirmDelete?.().then(afterDelete)}>{t("delete.confirm")}</Button>
        </div>
      </Dialog>
    </div>
  );
}

function Header() {
  const t = useTranslations("tutor");
  return (
    <div>
      <h1 className="text-2xl font-bold sm:text-3xl">{t("title")}</h1>
      <p className="mt-1 text-muted">{t("subtitle")}</p>
    </div>
  );
}

function When({ iso }: { iso: string }) {
  const t = useTranslations("tutor");
  const locale = useLocale();
  const d = new Date(iso);
  const now = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff === 0) return <>{d.toLocaleTimeString(locale === "bn" ? "bn-BD" : "en-GB", { hour: "2-digit", minute: "2-digit" })}</>;
  if (diff === 1) return <>{t("yesterday")}</>;
  return <>{formatDate(iso, locale)}</>;
}

/* ------------------------------------------------------------------ panes */

type PaneProps = {
  onReply: () => void;
  onBack: () => void;
  onDelete: (fn: () => Promise<void>) => void;
};

function PaneHeader({ icon, title, subtitle, lang, setLang, onBack, onDelete, canDelete }: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  lang: "en" | "bn";
  setLang: (l: "en" | "bn") => void;
  onBack: () => void;
  onDelete: () => void;
  canDelete: boolean;
}) {
  const t = useTranslations("tutor");
  return (
    <header className="flex items-center gap-2 border-b border-border px-3 py-2.5 sm:px-4">
      <Button variant="ghost" size="icon" className="lg:hidden" aria-label={t("backToList")} onClick={onBack}>
        <ArrowLeft />
      </Button>
      <span className="hidden lg:block" aria-hidden="true">{icon}</span>
      <div className="min-w-0 flex-1">
        <h2 className="truncate font-bold leading-tight">{title}</h2>
        <p className="truncate text-xs text-muted">{subtitle}</p>
      </div>
      <ReplyLang lang={lang} setLang={setLang} />
      {canDelete && (
        <Button variant="ghost" size="icon" aria-label={t("delete.cta")} title={t("delete.cta")} onClick={onDelete}>
          <Trash2 />
        </Button>
      )}
    </header>
  );
}

function useLang() {
  const locale = useLocale();
  return useState<"en" | "bn">(locale === "bn" ? "bn" : "en");
}

function GeneralPane({ threadId, initial, onCreated, onReply, onBack, onDelete }: PaneProps & {
  threadId: string | null;
  initial: ThreadDetail | null;
  onCreated?: (id: string) => void;
}) {
  const t = useTranslations("tutor");
  const [lang, setLang] = useLang();
  const target = useMemo<ChatTarget>(() => ({ kind: "general", threadId }), [threadId]);
  const chat = useAiChat(target, { initial, onThreadCreated: onCreated, onReply });
  // The server's title (AI-generated for new chats) once the first reply is in.
  const title = chat.title ?? (chat.messages[0]?.role === "user" ? chat.messages[0].text : t("newChat"));

  return (
    <>
      <PaneHeader
        icon={<MessageSquare className="size-5 text-primary" />}
        title={title}
        subtitle={t("generalChat")}
        lang={lang}
        setLang={setLang}
        onBack={onBack}
        canDelete={!!chat.threadId}
        onDelete={() => onDelete(chat.remove)}
      />
      <ChatMessages
        className="flex-1 px-4 py-4"
        messages={chat.messages}
        pending={chat.pending}
        loading={chat.loading}
        error={chat.error ?? (chat.loadError ? { code: chat.loadError, retry: () => undefined } : null)}
        lang={lang}
        empty={
          <div className="m-auto w-full max-w-md py-4 text-center">
            <Sparkles className="mx-auto size-8 text-primary" aria-hidden="true" />
            <p className="mt-3 font-semibold">{t("general.title")}</p>
            <p className="mt-1 text-sm text-muted">{t("general.desc")}</p>
            <div className="mt-5 grid gap-2 text-left">
              {STARTERS.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={chat.pending}
                  onClick={() => void chat.send({ message: t(`starters.${s}`) }, lang)}
                  className="rounded-xl border border-border bg-surface px-4 py-3 text-sm font-medium hover:border-primary hover:bg-primary-tint disabled:opacity-50"
                >
                  {t(`starters.${s}`)}
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted">{t("general.countsNote")}</p>
          </div>
        }
      />
      <footer className="border-t border-border px-4 pb-3 pt-3">
        <ChatComposer pending={chat.pending || !chat.loaded} usage={chat.usage} onSend={(m) => chat.send({ message: m }, lang)} placeholder={t("general.placeholder")} />
      </footer>
    </>
  );
}

function QuestionPane({ detail, onReply, onBack, onDelete }: PaneProps & { detail: ThreadDetail }) {
  const t = useTranslations("tutor");
  const ta = useTranslations("ai");
  const [lang, setLang] = useLang();
  const ctx = detail.context!;
  const target = useMemo<ChatTarget>(() => ({ kind: "question", context: ctx, chosen: detail.chosen }), [ctx, detail.chosen]);
  const chat = useAiChat(target, { initial: detail, onReply });
  const paperId = ctx.questionId.split(":")[0];

  return (
    <>
      <PaneHeader
        icon={<FileQuestion className="size-5 text-secondary" />}
        title={detail.title}
        subtitle={detail.subtitle}
        lang={lang}
        setLang={setLang}
        onBack={onBack}
        canDelete
        onDelete={() => onDelete(chat.remove)}
      />
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <details className="group mx-4 mt-4 rounded-xl border border-border bg-surface-2 text-sm">
          <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 font-semibold">
            <FileQuestion className="size-4 text-secondary" aria-hidden="true" /> {t("question.show")}
            <Link href={`/solve/paper-${paperId}?q=${encodeURIComponent(ctx.questionId)}`} className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline" onClick={(e) => e.stopPropagation()}>
              <BookOpenCheck className="size-3.5" aria-hidden="true" /> {t("question.open")}
            </Link>
          </summary>
          <div className="space-y-3 px-4 pb-4">
            {ctx.passage && <p className="max-h-48 overflow-y-auto whitespace-pre-line rounded-lg bg-surface p-3 text-muted"><AiInline text={ctx.passage} /></p>}
            {ctx.instruction && <p className="italic text-muted"><AiInline text={ctx.instruction} /></p>}
            <p className="font-medium leading-relaxed"><AiInline text={ctx.stem} /></p>
            <ul className="space-y-1.5">
              {ctx.options.map((o) => {
                const right = ctx.accepted.includes(o.label);
                const mine = detail.chosen === o.label;
                return (
                  <li key={o.label} className={cn("flex items-center gap-2 rounded-lg border px-3 py-2", right ? "border-success bg-success-tint" : mine ? "border-error bg-error-tint" : "border-border bg-surface")}>
                    <span className="font-bold">{o.label}.</span>
                    <span className="flex-1"><AiInline text={o.text} /></span>
                    {mine && <Badge tone={right ? "success" : "error"}>{t("question.yours")}</Badge>}
                  </li>
                );
              })}
            </ul>
          </div>
        </details>
        <ChatMessages
          className="flex-1 overflow-visible px-4 py-4"
          messages={chat.messages}
          pending={chat.pending}
          loading={chat.loading}
          error={chat.error}
          lang={lang}
        />
      </div>
      <footer className="border-t border-border px-4 pb-3 pt-3">
        <ChatComposer
          pending={chat.pending || !chat.loaded}
          usage={chat.usage}
          onSend={(m) => chat.send({ message: m }, lang)}
          chips={chipsFor({ context: ctx, chosen: detail.chosen }).map((c) => ({ key: c, label: ta(`chips.${c}`), onClick: () => void chat.send({ chip: c }, lang) }))}
        />
      </footer>
    </>
  );
}
