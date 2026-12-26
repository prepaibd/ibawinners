import { cache } from "react";
import type { ExamAnalytics, ExamDetail, ExamSummary, Program } from "@/types/api";
import { apiGet, ssrCookieHeaders } from "./http";

const listExamsCached = cache(
  (program?: Program, year?: number, q?: string) =>
    apiGet<ExamSummary[]>("/exams", { program, year, q }),
);

/**
 * List published exams. Deduplicated per server request via React `cache` so
 * `papers/layout.tsx`, `papers/page.tsx`, and `papers/[paperId]/page.tsx` share
 * a single backend fetch.
 */
export const listExams = (params?: { program?: Program; year?: number; q?: string }) =>
  listExamsCached(params?.program, params?.year, params?.q);

/**
 * Content-safe exam overview & topic/difficulty stats, publicly viewable for all papers
 * (never contains stems, options, passages, or solutions). Cached per server render.
 */
export const getExamAnalytics = cache(async (examRef: string): Promise<ExamAnalytics> => {
  return apiGet<ExamAnalytics>(`/exams/${encodeURIComponent(examRef)}/analytics`);
});

/**
 * Full paper (sections, groups, questions; never solutions). Wrapped in React `cache` so
 * `generateMetadata` and the page share one request per render on the server.
 */
export const getExamDetail = cache(async (examRef: string): Promise<ExamDetail> => {
  const headers = await ssrCookieHeaders();
  return apiGet<ExamDetail>(`/exams/${encodeURIComponent(examRef)}`, undefined, { headers });
});
