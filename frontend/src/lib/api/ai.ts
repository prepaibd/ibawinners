/**
 * Ask AI + question reports, served by the FastAPI backend (same base URL and cookie session
 * as auth). The Gemini key never reaches the browser.
 */
import { AUTH_API_URL, USE_REAL_AUTH } from "@/lib/api/auth";
import type { OptionLabel } from "@/types/content";

/** Plain-text question context sent with every request (see backend QuestionContext). */
export interface AiContext {
  questionId: string;
  paperTitle: string;
  sectionName: string;
  type: string;
  instruction: string | null;
  passage: string | null;
  stem: string;
  options: { label: OptionLabel; text: string }[];
  accepted: OptionLabel[];
  status: "ok" | "defective" | "multipleValid";
  statusReason: string | null;
  explanation: string | null;
  trick: string | null;
  trap: string | null;
}

export type AiChip = "explain" | "why_wrong" | "shortcut" | "similar";

export interface AiUsage {
  available: boolean;
  plan: "free" | "premium";
  messagesUsed: number;
  messagesLimit: number;
  messagesLeft: number;
}

/** Stable codes the UI switches on. */
export type AiErrorCode =
  | "not_configured" // frontend built without the backend URL
  | "not_authenticated"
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

export const AI_ENABLED = USE_REAL_AUTH;

async function call(method: "GET" | "POST" | "DELETE", path: string, body?: unknown, retried = false): Promise<Response> {
  if (!AI_ENABLED) throw new AiError("not_configured");
  let res: Response;
  try {
    res = await fetch(`${AUTH_API_URL}${path}`, {
      method,
      credentials: "include",
      headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new AiError("network");
  }
  if (res.status === 401 && !retried) {
    // Access token expired: refresh once, then retry.
    const r = await fetch(`${AUTH_API_URL}/auth/refresh`, { method: "POST", credentials: "include" }).catch(() => null);
    if (r?.ok) return call(method, path, body, true);
  }
  if (!res.ok) {
    const code = ((await res.json().catch(() => null)) as { error?: { code?: string } } | null)?.error?.code;
    if (res.status === 401) throw new AiError("not_authenticated");
    if (res.status === 404) throw new AiError("not_found");
    const known: AiErrorCode[] = ["ai_limit_reached", "ai_busy", "ai_unavailable", "ai_failed", "rate_limited"];
    throw new AiError(known.includes(code as AiErrorCode) ? (code as AiErrorCode) : "ai_unavailable");
  }
  return res;
}

export async function fetchAiUsage(): Promise<AiUsage> {
  return (await call("GET", "/ai/usage")).json();
}

export interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  /** Starter chip that produced this user turn (the UI shows its translated label). */
  chip?: AiChip | null;
  createdAt: string;
}

export interface ThreadSummary {
  id: string;
  kind: "question" | "general";
  questionId: string | null;
  title: string;
  subtitle: string;
  preview: string;
  messageCount: number;
  updatedAt: string;
}

export interface ThreadDetail extends ThreadSummary {
  context: AiContext | null;
  chosen: OptionLabel | null;
  messages: ChatMessage[];
}

/**
 * Question chats send `context` (the server finds the thread by question id); general chats
 * send `threadId` to continue or nothing to start one. History lives on the server.
 */
export async function askAi(req: {
  context?: AiContext;
  threadId?: string | null;
  chip?: AiChip;
  message?: string;
  chosen?: OptionLabel | null;
  lang: "en" | "bn";
}): Promise<{ reply: string; cached: boolean; usage: AiUsage; threadId: string; title: string; messages: ChatMessage[] }> {
  const { chosen, threadId, ...rest } = req;
  return (await call("POST", "/ai/ask", { ...rest, ...(chosen ? { chosen } : {}), ...(threadId ? { threadId } : {}) })).json();
}

export async function listThreads(kind?: ThreadSummary["kind"]): Promise<ThreadSummary[]> {
  return (await call("GET", `/ai/threads?limit=100${kind ? `&kind=${kind}` : ""}`)).json();
}

export async function getThread(id: string): Promise<ThreadDetail> {
  return (await call("GET", `/ai/threads/${encodeURIComponent(id)}`)).json();
}

/** The student's saved chat for a question, or null if they haven't asked about it yet. */
export async function getQuestionThread(questionId: string): Promise<ThreadDetail | null> {
  return (await call("GET", `/ai/threads/question?questionId=${encodeURIComponent(questionId)}`)).json();
}

export async function deleteThread(id: string): Promise<void> {
  await call("DELETE", `/ai/threads/${encodeURIComponent(id)}`);
}

export type ReportReason = "wrong_answer" | "typo" | "unclear_solution" | "ai_wrong" | "other";

export async function reportQuestion(questionId: string, reason: ReportReason, note: string): Promise<void> {
  await call("POST", "/reports", { questionId, reason, note: note.trim() || undefined });
}
