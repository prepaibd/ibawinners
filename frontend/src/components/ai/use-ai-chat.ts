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
  type AiErrorCode,
  type AiUsage,
  type ChatMessage,
  type ThreadDetail,
} from "@/lib/api/ai";
import { useAppState } from "@/lib/store/app-store";

export type ChatTarget =
  | { kind: "question"; questionId: string; chosen: string | null }
  | { kind: "general"; threadId: string | null };

export type SendInput = { chip: AiChip } | { message: string };

const keyOf = (t: ChatTarget | null) =>
  !t ? "" : t.kind === "question" ? `q:${t.questionId}` : `g:${t.threadId ?? "new"}`;

/**
 * Loads and continues one saved tutor conversation. The server owns both question context
 * and chat history; this keeps a local copy with an optimistic user turn while pending.
 */
export function useAiChat(
  target: ChatTarget | null,
  opts: {
    initial?: ThreadDetail | null;
    onThreadCreated?: (id: string) => void;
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
  const [loadedKey, setLoadedKey] = useState("");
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
      (target.kind === "question"
        ? initial.questionId === target.questionId || initial.questionSlug === target.questionId
        : initial.id === target.threadId);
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
    const load =
      target.kind === "question"
        ? getQuestionThread(target.questionId)
        : getThread(target.threadId!);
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
          ...(target.kind === "question"
            ? { questionId: target.questionId, chosen: target.chosen }
            : { threadId: threadId ?? target.threadId }),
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
        if (code === "ai_limit_reached") {
          setUsage((u) => (u ? { ...u, messagesLeft: 0, messagesUsed: u.messagesLimit } : u));
        }
        setError({ code, retry: () => void send(input, lang) });
        return false;
      } finally {
        setPending(false);
      }
    },
    [target, pending, ready, threadId, loadedKey, key],
  );

  const remove = useCallback(async () => {
    if (!threadId || pending) return;
    setPending(true);
    try {
      await deleteThread(threadId);
      setMessages([]);
      setThreadId(null);
      setTitle(null);
      setError(null);
    } finally {
      setPending(false);
    }
  }, [threadId, pending]);

  return {
    ready,
    messages,
    threadId,
    title,
    loading,
    loadError,
    loaded: loadedKey === key,
    pending,
    error,
    usage,
    send,
    remove,
  };
}
