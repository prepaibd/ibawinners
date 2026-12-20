/**
 * Ask AI + question reports, served by the FastAPI backend (Phase 4: canonical questionId
 * UUID/slug; context is loaded authoritatively from PostgreSQL on the server).
 */
import type { AiChip, AiQuestionContext, ReportReason } from "@/types/api";
import { ApiError, apiDelete, apiGet, apiPost } from "./http";

export type { AiChip, AiQuestionContext, ReportReason };

export interface AiUsage {
  available: boolean;
  plan: "free" | "premium";
  messagesUsed: number;
  messagesLimit: number;
  messagesLeft: number;
}

export type AiErrorCode =
  | "not_configured"
  | "not_authenticated"
  | "premium_required"
  | "ai_limit_reached"
  | "ai_busy"
  | "ai_unavailable"
  | "ai_failed"
  | "rate_limited"
  | "not_found"
  | "network";

export class AiError extends Error {
  constructor(public code: AiErrorCode) {
    super(code);
  }
}

export const AI_ENABLED = true;

const KNOWN_CODES: AiErrorCode[] = [
  "not_authenticated",
  "premium_required",
  "ai_limit_reached",
  "ai_busy",
  "ai_unavailable",
  "ai_failed",
  "rate_limited",
  "not_found",
  "network",
];

function mapError(err: unknown): AiError {
  if (err instanceof AiError) return err;
  if (err instanceof ApiError) {
    if (err.status === 0) return new AiError("network");
    if (err.status === 401) return new AiError("not_authenticated");
    if (err.status === 403 && err.code === "premium_required") return new AiError("premium_required");
    if (err.status === 404) return new AiError("not_found");
    if (KNOWN_CODES.includes(err.code as AiErrorCode)) return new AiError(err.code as AiErrorCode);
    return new AiError("ai_unavailable");
  }
  return new AiError("network");
}

async function wrap<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw mapError(err);
  }
}

export interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  chip?: AiChip | null;
  createdAt: string;
}

export interface ThreadSummary {
  id: string;
  kind: "question" | "general";
  questionId: string | null;
  questionSlug: string | null;
  title: string;
  subtitle: string;
  preview: string;
  messageCount: number;
  updatedAt: string;
}

export interface ThreadDetail extends ThreadSummary {
  question: AiQuestionContext | null;
  chosen: string | null;
  messages: ChatMessage[];
}

export const fetchAiUsage = (): Promise<AiUsage> => wrap(() => apiGet<AiUsage>("/ai/usage"));

/**
 * Question chats send `questionId` (UUID or slug; server loads context from PostgreSQL);
 * general chats send `threadId` to continue or nothing to start one.
 */
export function askAi(req: {
  questionId?: string | null;
  threadId?: string | null;
  chip?: AiChip;
  message?: string;
  chosen?: string | null;
  lang: "en" | "bn";
}): Promise<{
  reply: string;
  cached: boolean;
  usage: AiUsage;
  threadId: string;
  title: string;
  messages: ChatMessage[];
}> {
  const { questionId, threadId, chosen, ...rest } = req;
  return wrap(() =>
    apiPost("/ai/ask", {
      ...rest,
      ...(questionId ? { questionId } : {}),
      ...(threadId ? { threadId } : {}),
      ...(chosen ? { chosen } : {}),
    }),
  );
}

export const listThreads = (kind?: ThreadSummary["kind"]): Promise<ThreadSummary[]> =>
  wrap(() => apiGet<ThreadSummary[]>("/ai/threads", { limit: 100, kind }));

export const getThread = (id: string): Promise<ThreadDetail> =>
  wrap(() => apiGet<ThreadDetail>(`/ai/threads/${encodeURIComponent(id)}`));

export const getQuestionThread = (questionId: string): Promise<ThreadDetail | null> =>
  wrap(() => apiGet<ThreadDetail | null>("/ai/threads/question", { questionId }));

export const deleteThread = (id: string): Promise<void> =>
  wrap(() => apiDelete<void>(`/ai/threads/${encodeURIComponent(id)}`));

export const reportQuestion = (
  questionId: string,
  reason: ReportReason,
  note: string,
): Promise<void> =>
  wrap(() => apiPost<void>("/reports", { questionId, reason, note: note.trim() || undefined }));
