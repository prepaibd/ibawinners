import type {
  PracticeCheckResponse,
  PracticeSessionDetail,
  PracticeSessionSummary,
} from "@/types/api";
import { apiDelete, apiGet, apiPost, apiPut } from "./http";

function encodeScopePath(scopeKey: string): string {
  return scopeKey
    .split("/")
    .map((seg) => encodeURIComponent(seg))
    .join("/");
}

export const checkPracticeAnswer = (body: {
  questionId: string;
  selectedOptions?: string[];
  answerText?: string | null;
  reveal?: boolean;
  scopeKey?: string | null;
  sessionTitle?: string | null;
}) => {
  sessionsCache = null;
  return apiPost<PracticeCheckResponse>("/practice/check", body);
};

// Share one request across sibling components (sidebar + main grid) during a page view.
let sessionsCache: { at: number; promise: Promise<PracticeSessionSummary[]> } | null = null;

export function listPracticeSessions(): Promise<PracticeSessionSummary[]> {
  if (sessionsCache && Date.now() - sessionsCache.at < 3000) {
    return sessionsCache.promise;
  }
  const promise = apiGet<PracticeSessionSummary[]>("/practice/sessions");
  sessionsCache = { at: Date.now(), promise };
  promise.catch(() => {
    if (sessionsCache?.promise === promise) sessionsCache = null;
  });
  return promise;
}

/** The user's session for a scope, or `null` if they haven't started it yet. */
export const getPracticeSession = (scopeKey: string) =>
  apiGet<PracticeSessionDetail | null>(`/practice/sessions/${encodeScopePath(scopeKey)}`);

export const upsertPracticeSession = (
  scopeKey: string,
  body: {
    title: string;
    questionIds: string[];
    currentIndex: number;
    /** Drafts only: outcomes are recorded by checkPracticeAnswer, never by this call. */
    entries?: {
      questionId: string;
      selectedOptions?: string[];
      answerText?: string | null;
    }[];
  },
) => {
  sessionsCache = null;
  return apiPut<PracticeSessionDetail>(`/practice/sessions/${encodeScopePath(scopeKey)}`, body);
};

export const deletePracticeSession = (scopeKey: string) => {
  sessionsCache = null;
  return apiDelete<void>(`/practice/sessions/${encodeScopePath(scopeKey)}`);
};
