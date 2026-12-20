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
}) => apiPost<PracticeCheckResponse>("/practice/check", body);

export const listPracticeSessions = () =>
  apiGet<PracticeSessionSummary[]>("/practice/sessions");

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
) => apiPut<PracticeSessionDetail>(`/practice/sessions/${encodeScopePath(scopeKey)}`, body);

export const deletePracticeSession = (scopeKey: string) =>
  apiDelete<void>(`/practice/sessions/${encodeScopePath(scopeKey)}`);
