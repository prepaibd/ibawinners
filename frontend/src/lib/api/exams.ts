import { cache } from "react";
import type { ExamDetail, ExamSummary, Program } from "@/types/api";
import { apiGet, ssrCookieHeaders } from "./http";

export const listExams = (params?: { program?: Program; year?: number; q?: string }) =>
  apiGet<ExamSummary[]>("/exams", params);

/**
 * Full paper (sections, groups, questions; never solutions). Wrapped in React `cache` so
 * `generateMetadata` and the page share one request per render on the server.
 */
export const getExamDetail = cache(async (examRef: string): Promise<ExamDetail> => {
  const headers = await ssrCookieHeaders();
  return apiGet<ExamDetail>(`/exams/${encodeURIComponent(examRef)}`, undefined, { headers });
});
