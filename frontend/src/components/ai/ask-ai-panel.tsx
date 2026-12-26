"use client";
import { Flag, MessagesSquare, Sparkles, Trash2, X } from "lucide-react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import type { AiChip } from "@/lib/api/ai";
import { ChatComposer, ChatGate, ChatMessages, ReplyLang } from "./chat-parts";
import { chipsFor, type AskAiTarget } from "./chips";
import { useAiChat, type ChatTarget } from "./use-ai-chat";

/**
 * Side panel (desktop) / bottom sheet (mobile) for chatting about one question.
 * The server loads authoritative question context by `questionId` and persists chat history.
 */
export function AskAiPanel({
  target,
  onClose,
  initialChip,
  onReport,
}: {
  target: AskAiTarget | null;
  onClose: () => void;
  initialChip?: AiChip | null;
  onReport?: () => void;
}) {
  const t = useTranslations("ai");
  const locale = useLocale();
  const id = useId();
  const [lang, setLang] = useState<"en" | "bn">(locale === "bn" ? "bn" : "en");
  const chatTarget = useMemo<ChatTarget | null>(
    () => (target ? { kind: "question", questionId: target.questionId, chosen: target.chosen } : null),
    [target],
  );
  const chat = useAiChat(chatTarget);
  const panelRef = useRef<HTMLDivElement>(null);
  const sentInitial = useRef<string | null>(null);
  const open = !!target;
  const qid = target?.questionId ?? "";

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    panelRef.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      prev?.focus();
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) {
      sentInitial.current = null;
      return;
    }
    if (!initialChip || !chat.ready || !chat.loaded) return;
    const k = `${qid}:${initialChip}`;
    if (sentInitial.current === k) return;
    sentInitial.current = k;
    const m = chat.messages;
    if (m.at(-2)?.chip === initialChip && m.at(-1)?.role === "model") return;
    void chat.send({ chip: initialChip }, lang);
  }, [open, initialChip, qid, chat, lang]);

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence>
        {target && (
          <motion.div
            key="ask-ai-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="fixed inset-0 z-[70] flex items-end justify-center bg-black/40 backdrop-blur-[1px] lg:items-stretch lg:justify-end"
            onMouseDown={(e) => e.target === e.currentTarget && onClose()}
          >
            <motion.div
              ref={panelRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby={`${id}-t`}
              initial={{ opacity: 0, y: 24, x: 0 }}
              animate={{ opacity: 1, y: 0, x: 0 }}
              exit={{ opacity: 0, y: 20, x: 0 }}
              transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="flex h-[88dvh] w-full flex-col rounded-t-2xl border border-border bg-background shadow-xl lg:h-dvh lg:w-[440px] lg:rounded-none lg:border-y-0 lg:border-r-0"
            >
              <header className="flex items-center gap-2 border-b border-border px-4 py-3">
                <Sparkles className="size-5 text-primary" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <h2 id={`${id}-t`} className="font-bold leading-tight">
                    {t("title")}
                  </h2>
                  <p className="truncate text-xs text-muted">{target.title}</p>
                </div>
                <ReplyLang lang={lang} setLang={setLang} />
                {chat.ready && (
                  <Link
                    href={chat.threadId ? `/tutor?thread=${chat.threadId}` : "/tutor"}
                    aria-label={t("allChats")}
                    title={t("allChats")}
                    className="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-foreground"
                  >
                    <MessagesSquare className="size-4" aria-hidden="true" />
                  </Link>
                )}
                {chat.messages.length > 0 && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t("clear")}
                    title={t("clear")}
                    onClick={() => void chat.remove()}
                    disabled={chat.pending}
                  >
                    <Trash2 />
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t("close")}
                  onClick={onClose}
                  data-autofocus
                >
                  <X />
                </Button>
              </header>

              {chat.ready ? (
                <>
                  <ChatMessages
                    className="flex-1 px-4 py-4"
                    messages={chat.messages}
                    pending={chat.pending}
                    loading={chat.loading}
                    error={
                      chat.error ??
                      (chat.loadError ? { code: chat.loadError, retry: () => undefined } : null)
                    }
                    lang={lang}
                    empty={
                      <div className="rounded-xl bg-surface-2 p-4 text-sm">
                        <p className="font-semibold">{t("intro.title")}</p>
                        <p className="mt-1 text-muted">{t("intro.desc")}</p>
                      </div>
                    }
                  />
                  <footer className="border-t border-border px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
                    <ChatComposer
                      pending={chat.pending || !chat.loaded}
                      usage={chat.usage}
                      onSend={(m) => chat.send({ message: m }, lang)}
                      chips={chipsFor(target).map((c) => ({
                        key: c,
                        label: t(`chips.${c}`),
                        onClick: () => void chat.send({ chip: c }, lang),
                      }))}
                      footer={
                        onReport && (
                          <button
                            type="button"
                            onClick={onReport}
                            className="inline-flex shrink-0 items-center gap-1 font-medium hover:text-foreground"
                          >
                            <Flag className="size-3" aria-hidden="true" /> {t("report")}
                          </button>
                        )
                      }
                    />
                  </footer>
                </>
              ) : (
                <div className="flex flex-1 px-4">
                  <ChatGate signedIn={chat.ready} />
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
