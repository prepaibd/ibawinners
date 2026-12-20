"use client";
import { ArrowUp, LogIn, RotateCcw, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { AI_ENABLED, type AiErrorCode, type AiUsage, type ChatMessage } from "@/lib/api/ai";
import { googleLoginUrl } from "@/lib/api/auth";
import { cn } from "@/lib/utils";
import { AiReply } from "./ai-reply";

const signInHref = () =>
  googleLoginUrl(typeof window !== "undefined" ? window.location.pathname + window.location.search : "/tutor");

/** Shown instead of a chat when AI can't be used: preview build, or signed out. */
export function ChatGate({ signedIn }: { signedIn: boolean }) {
  const t = useTranslations("ai");
  if (!AI_ENABLED) return <Notice title={t("offline.title")} desc={t("offline.desc")} />;
  if (signedIn) return null;
  return (
    <Notice title={t("signIn.title")} desc={t("signIn.desc")}>
      <a href={signInHref()} className={buttonVariants({ className: "mt-4" })}>
        <LogIn /> {t("signIn.cta")}
      </a>
    </Notice>
  );
}

export function Notice({ title, desc, children }: { title: string; desc: string; children?: React.ReactNode }) {
  return (
    <div className="m-auto max-w-xs py-8 text-center">
      <Sparkles className="mx-auto size-8 text-primary" aria-hidden="true" />
      <p className="mt-3 font-semibold">{title}</p>
      <p className="mt-1 text-sm text-muted">{desc}</p>
      {children}
    </div>
  );
}

/** Message list for a conversation. Scrolls itself to the newest message. */
export function ChatMessages({
  messages,
  pending,
  loading,
  error,
  lang,
  empty,
  className,
}: {
  messages: ChatMessage[];
  pending: boolean;
  loading?: boolean;
  error: { code: AiErrorCode; retry: () => void } | null;
  lang: "en" | "bn";
  /** Shown when there are no messages yet. */
  empty?: React.ReactNode;
  className?: string;
}) {
  const t = useTranslations("ai");
  // Scroll the nearest scrolling ancestor (the list itself, or a wrapper) to the end marker.
  // Not scrollIntoView: that would also scroll the page.
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let el = end.current?.parentElement ?? null;
    while (el && !/(auto|scroll)/.test(getComputedStyle(el).overflowY)) el = el.parentElement;
    if (el && el !== document.body && el !== document.documentElement) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages.length, pending, error]);

  return (
    <div className={cn("flex flex-col gap-3 overflow-y-auto", className)} aria-live="polite">
      {loading && (
        <div className="space-y-3" aria-label={t("loading")}>
          <div className="ml-auto h-9 w-1/2 animate-pulse rounded-2xl bg-surface-2" />
          <div className="h-28 animate-pulse rounded-2xl bg-surface-2" />
        </div>
      )}
      {!loading && messages.length === 0 && !pending && empty}
      {messages.map((m) =>
        m.role === "user" ? (
          <div key={m.id} className="ml-auto max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-sm text-primary-foreground">
            {m.chip ? t(`chips.${m.chip}`) : m.text}
          </div>
        ) : (
          <div key={m.id} data-role="model" className="max-w-full rounded-2xl rounded-bl-md border border-border bg-surface px-3.5 py-3 text-[15px]" lang={lang}>
            <AiReply text={m.text} />
          </div>
        ),
      )}
      {pending && (
        <div className="flex w-fit items-center gap-1.5 rounded-2xl rounded-bl-md border border-border px-4 py-3" role="status" aria-label={t("thinking")}>
          {[0, 1, 2].map((d) => (
            <span key={d} className="size-2 animate-bounce rounded-full bg-muted" style={{ animationDelay: `${d * 150}ms` }} />
          ))}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-error/40 bg-error-tint p-3 text-sm">
          <p>{t(`errors.${error.code}`)}</p>
          {["ai_unavailable", "ai_failed", "network", "rate_limited"].includes(error.code) && (
            <Button size="sm" variant="outline" className="mt-2" onClick={error.retry}>
              <RotateCcw /> {t("retry")}
            </Button>
          )}
          {error.code === "not_authenticated" && (
            <a href={signInHref()} className={buttonVariants({ size: "sm", className: "mt-2" })}>{t("signIn.cta")}</a>
          )}
        </div>
      )}
      <div ref={end} aria-hidden="true" />
    </div>
  );
}

/** Suggestion chips + text box, or the "limit reached" card when typed messages are used up. */
export function ChatComposer({
  onSend,
  pending,
  usage,
  chips,
  footer,
  placeholder,
  autoFocus,
}: {
  /** Resolves false if sending failed, so the text is put back. */
  onSend: (text: string) => Promise<boolean>;
  pending: boolean;
  usage: AiUsage | null;
  chips?: { key: string; label: string; onClick: () => void }[];
  /** Right side of the small footer line (e.g. a Report link). */
  footer?: React.ReactNode;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const t = useTranslations("ai");
  const id = useId();
  const [input, setInput] = useState("");
  const out = usage !== null && usage.messagesLeft <= 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const m = input.trim();
    if (!m || out || pending) return;
    setInput("");
    if (!(await onSend(m))) setInput(m);
  };

  return (
    <div>
      {chips && chips.length > 0 && (
        <div className="-mx-4 mb-2.5 flex gap-2 overflow-x-auto px-4 pb-0.5">
          {chips.map((c) => (
            <button
              key={c.key}
              type="button"
              disabled={pending}
              onClick={c.onClick}
              className="h-8 shrink-0 rounded-full border border-primary/40 bg-primary-tint px-3 text-xs font-semibold text-primary hover:border-primary disabled:opacity-50"
            >
              {c.label}
            </button>
          ))}
        </div>
      )}
      {out ? (
        <div className="rounded-xl bg-surface-2 p-3 text-sm">
          <p className="font-semibold">{t("limit.title")}</p>
          <p className="mt-0.5 text-muted">
            {chips?.length
              ? usage?.plan === "premium" ? t("limit.premium") : t("limit.free")
              : usage?.plan === "premium" ? t("limit.premiumNoChips") : t("limit.freeNoChips")}
          </p>
          {usage?.plan !== "premium" && <Link href="/pricing" className={buttonVariants({ size: "sm", className: "mt-2" })}>{t("limit.upgrade")}</Link>}
        </div>
      ) : (
        <form onSubmit={submit} className="flex items-end gap-2">
          <label htmlFor={`${id}-in`} className="sr-only">{t("inputLabel")}</label>
          <textarea
            id={`${id}-in`}
            value={input}
            autoFocus={autoFocus}
            onChange={(e) => setInput(e.target.value.slice(0, 1000))}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) void submit(e);
            }}
            rows={1}
            placeholder={placeholder ?? t("placeholder")}
            className="max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-border bg-surface px-3.5 py-2.5 text-[15px] outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
          />
          <Button type="submit" size="icon" aria-label={t("send")} disabled={pending || !input.trim()}>
            <ArrowUp />
          </Button>
        </form>
      )}
      <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-muted">
        <span>{usage && !out && usage.messagesLeft <= 2 ? t("left", { n: usage.messagesLeft }) : t("disclaimer")}</span>
        {footer}
      </div>
    </div>
  );
}

export function ReplyLang({ lang, setLang }: { lang: "en" | "bn"; setLang: (l: "en" | "bn") => void }) {
  const t = useTranslations("ai");
  return (
    <div role="group" aria-label={t("language")} className="inline-flex rounded-lg border border-border bg-surface p-0.5 text-xs font-semibold">
      {(["en", "bn"] as const).map((l) => (
        <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)} className={cn("rounded-md px-2 py-1", lang === l ? "bg-primary text-primary-foreground" : "text-muted hover:text-foreground")}>
          {l === "en" ? "EN" : "বাং"}
        </button>
      ))}
    </div>
  );
}
