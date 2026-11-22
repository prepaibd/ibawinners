"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AI_ENABLED,
  AiError,
  askAi,
  deleteThread,
  fetchAiUsage,
  getQuestionThread,
  getThread,
  type AiChip,
  type AiContext,
  type AiErrorCode,
  type AiUsage,
  type ChatMessage,
  type ThreadDetail,
} from "@/lib/api/ai";
import { useAppState } from "@/lib/store/app-store";
import type { OptionLabel } from "@/types/content";

export type ChatTarget =
  | { kind: "question"; context: AiContext; chosen: OptionLabel | null }
  | { kind: "general"; threadId: string | null };

export type SendInput = { chip: AiChip } | { message: string };

const keyOf = (t: ChatTarget | null) => (!t ? "" : t.kind === "question" ? `q:${t.context.questionId}` : `g:${t.threadId ?? "new"}`);

/**
 * Loads and continues one saved tutor conversation. The server owns the history; this keeps a
 * local copy for display, with an optimistic user turn while the reply is on its way.
 */
export function useAiChat(
  target: ChatTarget | null,
  opts: {
    /** Already-fetched thread (the AI Tutor page loads it to know its kind); skips a fetch. */
    initial?: ThreadDetail | null;
    /** A new general chat got its id (so the page can put it in the URL). */
    onThreadCreated?: (id: string) => void;
    /** Any reply arrived (so a thread list can refresh). */
    onReply?: (threadId: string) => void;
  } = {},
) {
  const user = useAppState((s) => s.user);
  const ready = AI_ENABLED && !!user;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<AiErrorCode | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ code: AiErrorCode; retry: () => void } | null>(null);
  const [usage, setUsage] = useState<AiUsage | null>(null);
  const key = keyOf(target);
  // Which conversation the current `messages` belong to (guards sends before load finishes).
  const [loadedKey, setLoadedKey] = useState("");
  // A general chat we just created: its id arriving via the URL must not trigger a reload.
  const createdRef = useRef<string | null>(null);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  useEffect(() => {
    if (!ready) return;
    fetchAiUsage().then(setUsage).catch(() => undefined);
  }, [ready]);

  useEffect(() => {
    setError(null);
    setLoadError(null);
    if (!target || !ready) {
      setMessages([]);
      setThreadId(null);
      setTitle(null);
      setLoadedKey("");
      return;
    }
    if (target.kind === "general" && target.threadId && target.threadId === createdRef.current) {
      setLoadedKey(key);
      return;
    }
    createdRef.current = null;
    const initial = optsRef.current.initial;
    const matches =
      initial &&
      (target.kind === "question" ? initial.questionId === target.context.questionId : initial.id === target.threadId);
    if (matches) {
      setMessages(initial.messages);
      setThreadId(initial.id);
      setTitle(initial.title);
      setLoadedKey(key);
      return;
    }
    if (target.kind === "general" && !target.threadId) {
      setMessages([]);
      setThreadId(null);
      setTitle(null);
      setLoadedKey(key);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setMessages([]);
    const load = target.kind === "question" ? getQuestionThread(target.context.questionId) : getThread(target.threadId!);
    load
      .then((t) => {
        if (cancelled) return;
        setMessages(t?.messages ?? []);
        setThreadId(t?.id ?? null);
        setTitle(t?.title ?? null);
        setLoadedKey(key);
      })
      .catch((e) => !cancelled && setLoadError(e instanceof AiError ? e.code : "network"))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // `target` is captured via `key`: re-run only when the conversation identity changes.
  }, [key, ready]);

  const send = useCallback(
    async (input: SendInput, lang: "en" | "bn"): Promise<boolean> => {
      if (!target || pending || !ready || loadedKey !== key) return false;
      const temp: ChatMessage = {
        id: `temp-${Date.now()}`,
        role: "user",
        text: "chip" in input ? "" : input.message,
        chip: "chip" in input ? input.chip : null,
        createdAt: new Date().toISOString(),
      };
      setPending(true);
      setError(null);
      setMessages((m) => [...m, temp]);
      try {
        const res = await askAi({
          ...input,
          lang,
          ...(target.kind === "question" ? { context: target.context, chosen: target.chosen } : { threadId: threadId ?? target.threadId }),
        });
        setMessages((m) => [...m.filter((x) => x.id !== temp.id), ...res.messages]);
        setUsage(res.usage);
        if (target.kind === "general" && !(threadId ?? target.threadId)) {
          createdRef.current = res.threadId;
          optsRef.current.onThreadCreated?.(res.threadId);
        }
        setThreadId(res.threadId);
        setTitle(res.title);
        optsRef.current.onReply?.(res.threadId);
        return true;
      } catch (e) {
        const code = e instanceof AiError ? e.code : "network";
        setMessages((m) => m.filter((x) => x.id !== temp.id));
        if (code === "ai_limit_reached") setUsage((u) => (u ? { ...u, messagesLeft: 0, messagesUsed: u.messagesLimit } : u));
        setError({ code, retry: () => void send(input, lang) });
        return false;
      } finally {
        setPending(false);
      }
    },
    [target, pending, ready, threadId, loadedKey, key],
  );

  const remove = useCallback(async () => {
    if (!threadId) return;
    await deleteThread(threadId);
    setMessages([]);
    setThreadId(null);
    setTitle(null);
  }, [threadId]);

  const loaded = !!key && loadedKey === key;
  return { ready, loaded, messages, threadId, title, loading, loadError, pending, error, usage, send, remove };
}
