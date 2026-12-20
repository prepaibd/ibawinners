import type { KeyTermDetail, KeyTermSummary, PaginatedResponse } from "@/types/api";
import { apiGet } from "./http";

export const listKeyTerms = (params?: {
  q?: string;
  minCount?: number;
  limit?: number;
  offset?: number;
}) => apiGet<PaginatedResponse<KeyTermSummary>>("/key-terms", params);

export const getKeyTermDetail = (termRef: string) =>
  apiGet<KeyTermDetail>(`/key-terms/${encodeURIComponent(termRef)}`);
