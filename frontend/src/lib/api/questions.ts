import type {
  AnswerType,
  Difficulty,
  PaginatedResponse,
  Program,
  Question,
  QuestionDetail,
  QuestionGroup,
  QuestionSolutionResponse,
  QuestionStatus,
} from "@/types/api";
import { apiGet, ssrCookieHeaders } from "./http";

export interface QuestionSearchParams {
  program?: Program;
  exam?: string;
  section?: string;
  subject?: string;
  module?: string;
  topic?: string;
  includeSecondary?: boolean;
  subtopic?: string;
  difficulty?: Difficulty;
  questionFormat?: string;
  questionType?: string;
  answerType?: AnswerType;
  status?: QuestionStatus;
  hasImage?: boolean;
  keyTerm?: string;
  q?: string;
  limit?: number;
  offset?: number;
}

export const searchQuestions = (params?: QuestionSearchParams) =>
  apiGet<PaginatedResponse<Question>>("/questions", { ...params });

export async function getQuestionDetail(questionRef: string): Promise<QuestionDetail> {
  const headers = await ssrCookieHeaders();
  return apiGet<QuestionDetail>(`/questions/${encodeURIComponent(questionRef)}`, undefined, {
    headers,
  });
}

/** Stimulus groups (passages, shared tables) by id, for practice sets spanning many papers. */
export async function getQuestionGroups(groupIds: string[]): Promise<QuestionGroup[]> {
  if (groupIds.length === 0) return [];
  const headers = await ssrCookieHeaders();
  const out: QuestionGroup[] = [];
  for (let i = 0; i < groupIds.length; i += 200) {
    const batch = await apiGet<QuestionGroup[]>(
      "/questions/groups",
      { ids: groupIds.slice(i, i + 200) },
      { headers },
    );
    out.push(...batch);
  }
  return out;
}

export const getQuestionSolution = (questionRef: string) =>
  apiGet<QuestionSolutionResponse>(`/questions/${encodeURIComponent(questionRef)}/solution`);
