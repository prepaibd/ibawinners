import { apiDelete, apiGet, apiPatch, apiPost } from "./http";
import type {
  AccessTier,
  AdminCreateUserPayload,
  AdminExamItemOut,
  AdminPaymentListOut,
  AdminPaymentRequestOut,
  AdminQuestionReportListOut,
  AdminQuestionReportOut,
  AdminQuestionSaversOut,
  AdminSavedHotspotListOut,
  AdminSavedQuestionListOut,
  AdminUpdateUserPayload,
  AdminUserDetailOut,
  AdminUserListOut,
  Difficulty,
  PaymentStatus,
  Plan,
  Program,
  ReportStatus,
} from "@/types/api";

export function listAdminPayments(params?: {
  status?: PaymentStatus | "all";
  limit?: number;
  offset?: number;
}): Promise<AdminPaymentListOut> {
  return apiGet<AdminPaymentListOut>("/admin/payments", {
    status: params?.status ?? "pending",
    limit: params?.limit ?? 50,
    offset: params?.offset ?? 0,
  });
}

export function approveAdminPayment(
  paymentId: string,
  reviewNote?: string,
): Promise<AdminPaymentRequestOut> {
  return apiPost<AdminPaymentRequestOut>(
    `/admin/payments/${encodeURIComponent(paymentId)}/approve`,
    reviewNote ? { reviewNote } : {},
  );
}

export function rejectAdminPayment(
  paymentId: string,
  reviewNote?: string,
): Promise<AdminPaymentRequestOut> {
  return apiPost<AdminPaymentRequestOut>(
    `/admin/payments/${encodeURIComponent(paymentId)}/reject`,
    reviewNote ? { reviewNote } : {},
  );
}

export function listAdminExams(): Promise<AdminExamItemOut[]> {
  return apiGet<AdminExamItemOut[]>("/admin/exams");
}

export function updateAdminExamAccess(
  examId: string,
  access: AccessTier,
): Promise<AdminExamItemOut> {
  return apiPatch<AdminExamItemOut>(`/admin/exams/${encodeURIComponent(examId)}`, { access });
}

export interface AdminPageParams {
  limit?: number;
  offset?: number;
}

/** Subject, topic and exam accept an id or a slug. */
export interface AdminQuestionFilters {
  q?: string;
  subject?: string;
  topic?: string;
  exam?: string;
  difficulty?: Difficulty;
}

export type AdminUserSort = "newest" | "last_login" | "name" | "saved" | "attempts";

export interface AdminUserFilters {
  q?: string;
  plan?: Plan;
  status?: "active" | "inactive";
  program?: Program;
  sort?: AdminUserSort;
}

const userPath = (id: string) => `/admin/users/${encodeURIComponent(id)}`;

export const listAdminUsers = (params: AdminUserFilters & AdminPageParams) =>
  apiGet<AdminUserListOut>("/admin/users", { ...params });

export const createAdminUser = (body: AdminCreateUserPayload) =>
  apiPost<AdminUserDetailOut>("/admin/users", body);

export const getAdminUserDetail = (userId: string) => apiGet<AdminUserDetailOut>(userPath(userId));

export const updateAdminUser = (userId: string, body: AdminUpdateUserPayload) =>
  apiPatch<AdminUserDetailOut>(userPath(userId), body);

export const deleteAdminUser = (userId: string) => apiDelete(userPath(userId));

export const listAdminUserSavedQuestions = (
  userId: string,
  params: AdminQuestionFilters & AdminPageParams & { hasNote?: boolean },
) => apiGet<AdminSavedQuestionListOut>(`${userPath(userId)}/saved-questions`, { ...params });

export const listAdminSavedQuestions = (
  params: AdminQuestionFilters & AdminPageParams & { hasNote?: boolean },
) => apiGet<AdminSavedQuestionListOut>("/admin/saved-questions", { ...params });

export const listAdminSavedHotspots = (
  params: AdminQuestionFilters & AdminPageParams & { days?: number },
) => apiGet<AdminSavedHotspotListOut>("/admin/saved-questions/hotspots", { ...params });

export const listAdminQuestionSavers = (questionId: string, days?: number) =>
  apiGet<AdminQuestionSaversOut>(
    `/admin/saved-questions/hotspots/${encodeURIComponent(questionId)}/savers`,
    { days },
  );

export const listAdminReports = (params: { status?: ReportStatus | "all" } & AdminPageParams) =>
  apiGet<AdminQuestionReportListOut>("/admin/reports", { ...params });

export const updateAdminReport = (
  reportId: string,
  body: { status: ReportStatus; adminNote?: string },
) => apiPatch<AdminQuestionReportOut>(`/admin/reports/${encodeURIComponent(reportId)}`, body);
