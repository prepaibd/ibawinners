import type {
  Program,
  SubjectSummaryOut,
  TaxonomyEnumsOut,
  TaxonomyTreeOut,
  TopicDetailOut,
  TopicSummaryOut,
} from "@/types/api";
import { apiGet } from "./http";

export const getTaxonomyTree = (program?: Program) =>
  apiGet<TaxonomyTreeOut>("/taxonomy/tree", { program });

export const listSubjects = (program?: Program) =>
  apiGet<SubjectSummaryOut[]>("/taxonomy/subjects", { program });

export const listTopics = (params?: {
  subject?: string;
  module?: string;
  program?: Program;
  includeStudyOnly?: boolean;
  q?: string;
}) => apiGet<TopicSummaryOut[]>("/taxonomy/topics", params);

export const getTopicDetail = (topicRef: string, program?: Program) =>
  apiGet<TopicDetailOut>(`/taxonomy/topics/${encodeURIComponent(topicRef)}`, { program });

export const getTaxonomyEnums = () => apiGet<TaxonomyEnumsOut>("/taxonomy/enums");
