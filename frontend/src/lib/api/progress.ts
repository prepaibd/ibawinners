import type { Program, ProgressOverview, TopicProgress, TopicSort } from "@/types/api";
import { apiGet } from "./http";

export const getProgressOverview = () => apiGet<ProgressOverview>("/progress/overview");

export const getTopicProgress = (params?: {
  subject?: string;
  module?: string;
  program?: Program;
  includeStudyOnly?: boolean;
  attemptedOnly?: boolean;
  sort?: TopicSort;
}) => apiGet<TopicProgress[]>("/progress/topics", params);
