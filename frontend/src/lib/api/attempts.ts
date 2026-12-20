import type {
  AttemptActive,
  AttemptAnswerUpsert,
  AttemptKind,
  AttemptReview,
  AttemptStatus,
  AttemptSummary,
  ExamAttemptSummary,
  PaginatedResponse,
  StartAttemptRequest,
} from "@/types/api";
import { apiGet, apiPatch, apiPost } from "./http";

export const startAttempt = (body: StartAttemptRequest) =>
  apiPost<AttemptActive>("/attempts", body);

export const listAttempts = (params?: {
  status?: AttemptStatus;
  kind?: AttemptKind;
  exam?: string;
  limit?: number;
  offset?: number;
}) => apiGet<PaginatedResponse<AttemptSummary>>("/attempts", params);

// One request per page view even when several components (sidebar, grid, actions) ask at once.
let summaryCache: { at: number; exam: string; promise: Promise<ExamAttemptSummary[]> } | null =
  null;

/** Per-paper best score, attempt count, active attempt and recent results (server-computed). */
export function getExamAttemptSummaries(exam?: string): Promise<ExamAttemptSummary[]> {
  const key = exam ?? "";
  if (summaryCache && summaryCache.exam === key && Date.now() - summaryCache.at < 3000) {
    return summaryCache.promise;
  }
  const promise = apiGet<ExamAttemptSummary[]>("/attempts/exam-summary", exam ? { exam } : undefined);
  summaryCache = { at: Date.now(), exam: key, promise };
  promise.catch(() => {
    if (summaryCache?.promise === promise) summaryCache = null;
  });
  return promise;
}

export const getAttempt = (attemptId: string) =>
  apiGet<AttemptActive>(`/attempts/${encodeURIComponent(attemptId)}`);

export const saveAttemptAnswers = (
  attemptId: string,
  body: { currentIndex?: number; answers?: AttemptAnswerUpsert[] },
  opts?: { keepalive?: boolean },
) =>
  apiPatch<{
    attemptId: string;
    savedCount: number;
    currentIndex: number;
    updatedAt: string;
  }>(`/attempts/${encodeURIComponent(attemptId)}/answers`, body, opts);

export const submitAttempt = (
  attemptId: string,
  body?: { answers?: AttemptAnswerUpsert[] },
) => apiPost<AttemptReview>(`/attempts/${encodeURIComponent(attemptId)}/submit`, body);

export const getAttemptReview = (attemptId: string) =>
  apiGet<AttemptReview>(`/attempts/${encodeURIComponent(attemptId)}/review`);

export const abandonAttempt = (attemptId: string) =>
  apiPost<AttemptSummary>(`/attempts/${encodeURIComponent(attemptId)}/abandon`);
