/**
 * Canonical TypeScript contracts matching the FastAPI Pydantic CamelModel schemas
 * (migrations 0001–0006).
 */

export type Program = "bba" | "mba";
export type Plan = "free" | "premium";
export type AccessTier = "free" | "premium";
export type Difficulty = "easy" | "medium" | "hard";
export type AnswerType = "single_choice" | "multi_choice" | "free_response" | "open_ended";
export type QuestionStatus = "ok" | "question_error";
export type SubjectSlug = "mathematics" | "language" | "analytical" | "writing";

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

// ---------------------------------------------------------------------------
// Taxonomy
// ---------------------------------------------------------------------------

export interface SubtopicOut {
  id: string;
  slug: string;
  subjectId: string;
  moduleId: string;
  topicId: string;
  name: string;
  order: number;
  questionCount: number;
}

export interface TopicSummaryOut {
  id: string;
  slug: string;
  subjectId: string;
  moduleId: string;
  name: string;
  order: number;
  studyOnly: boolean;
  questionCount: number;
  secondaryCount: number;
}

export interface TopicNodeOut extends TopicSummaryOut {
  subtopics: SubtopicOut[];
}

export interface TopicDetailOut extends TopicSummaryOut {
  difficultyCounts: Record<Difficulty, number>;
  subtopics: SubtopicOut[];
}

export interface ModuleNodeOut {
  id: string;
  slug: string;
  subjectId: string;
  name: string;
  order: number;
  studyOnly: boolean;
  programFocus: string;
  era: string | null;
  uiCollapsed: boolean;
  questionCount: number;
  topics: TopicNodeOut[];
}

export interface SubjectSummaryOut {
  id: string;
  slug: SubjectSlug | string;
  name: string;
  order: number;
  taxonomyVersion: string;
  questionFormats: string[];
  questionCount: number;
}

export interface SubjectNodeOut extends SubjectSummaryOut {
  modules: ModuleNodeOut[];
}

export interface TaxonomyTreeOut {
  version: string;
  program: Program | null;
  subjects: SubjectNodeOut[];
}

export interface QuestionTaxonomyMap {
  topics: Record<string, { name: string; slug: string }>;
  subtopics: Record<string, { name: string; slug: string }>;
}

export interface TaxonomyEnumsOut {
  difficulties: Difficulty[];
  programs: Program[];
  answerTypes: AnswerType[];
  questionStatuses: QuestionStatus[];
  questionFormats: { id: string; subjectIds: string[] }[];
  questionTypes: { id: string; count: number }[];
}

// ---------------------------------------------------------------------------
// Content: Exams, Sections, Groups, Questions, Solutions, Key Terms
// ---------------------------------------------------------------------------

export interface MarkingScheme {
  correct: number;
  wrong: number;
  blank: number;
}

export interface TableData {
  rows: unknown[];
  header?: boolean | null;
}

export interface QuestionOption {
  label: string;
  text: string | null;
}

export interface QuestionImage {
  id?: string | null;
  role?: string | null;
  placement?: string | null;
  caption?: string | null;
  src: string;
  svg?: string | null;
}

export interface SolutionFigure {
  src: string;
  svg?: string | null;
}

export interface GroupSolution {
  bnMix: string;
  en: string;
}

export interface SectionSummary {
  id: string;
  slug: string;
  partNo: number;
  partLabel: string | null;
  sectionNo: number;
  label: string | null;
  marksDisplay: string | null;
  subjectId: string;
  subjectSlug: SubjectSlug | string;
  order: number;
  questionCount: number;
}

export interface SectionDetail extends SectionSummary {
  partMarksDisplay: string | null;
  partInstruction: string | null;
  groupIds: string[];
}

export interface ExamSummary {
  id: string;
  slug: string;
  code: string;
  program: Program;
  programName: string;
  institute: string | null;
  session: string;
  year: number | null;
  title: string;
  timeAllowed: string | null;
  totalMarks: string | null;
  questionCount: number;
  access: AccessTier;
  durationMin: number;
  markingScheme: MarkingScheme;
  sections: SectionSummary[];
}

export interface QuestionGroup {
  id: string;
  slug: string;
  examId: string;
  sectionId: string;
  order: number;
  label: string | null;
  marksDisplay: string | null;
  instruction: string | null;
  passage: string | null;
  table: TableData | null;
  wordBox: string[] | null;
  image: string | null;
  layout: string[];
  questionIds: string[];
}

export interface ReviewGroup extends QuestionGroup {
  solution: GroupSolution | null;
}

export interface Question {
  id: string;
  slug: string;
  examId: string;
  sectionId: string;
  groupId: string;
  order: number;
  number: number | null;
  label: string | null;
  questionType: string;
  questionFormat: string;
  stem: string;
  options: QuestionOption[];
  table: TableData | null;
  images: QuestionImage[];
  marks: number | null;
  marksDisplay: string | null;
  status: QuestionStatus;
  difficulty: Difficulty;
  answerType: AnswerType;
  subjectId: string;
  moduleId: string;
  topicId: string;
  subtopicId: string;
}

export interface ExamDetail extends ExamSummary {
  generalInstructions: string[] | null;
  sectionsDetail: SectionDetail[];
  groups: QuestionGroup[];
  questions: Question[];
}

export interface ExamQuestionStat {
  sectionId: string;
  difficulty: Difficulty;
  questionType: string;
  answerType: AnswerType;
  status: QuestionStatus;
  topicId: string;
  subtopicId: string;
}

export interface ExamAnalytics extends ExamSummary {
  generalInstructions: string[] | null;
  sectionsDetail: SectionDetail[];
  questionStats: ExamQuestionStat[];
}

export interface QuestionDetail extends Question {
  exam: {
    id: string;
    slug: string;
    title: string;
    program: Program;
    year: number | null;
    session: string;
  };
  sectionLabel: string | null;
  group: QuestionGroup;
  secondaryTopicIds: string[];
  secondaryTopicSlugs: string[];
  keyTerms: string[];
}

export interface Solution {
  id: string;
  questionId: string;
  questionSlug: string;
  answerType: AnswerType;
  correctOptions: string[];
  answerText: string | null;
  bnMix: string;
  en: string;
  shortcutBnMix: string | null;
  shortcutEn: string | null;
  figures: SolutionFigure[];
}

export interface QuestionSolutionResponse {
  solution: Solution;
  groupSolution: GroupSolution | null;
}

export interface KeyTermSummary {
  id: string;
  term: string;
  normalizedTerm: string;
  questionCount: number;
}

export interface KeyTermDetail extends KeyTermSummary {
  questions: Question[];
}

// ---------------------------------------------------------------------------
// Attempts (Timed Tests)
// ---------------------------------------------------------------------------

export type AttemptKind = "exam" | "section" | "topic" | "subtopic" | "custom" | "mistake_retry";
export type AttemptStatus = "in_progress" | "submitted" | "abandoned";
export type GradeOutcome = "correct" | "wrong" | "blank" | "unscored";

export interface CustomAttemptFilters {
  program?: Program;
  subject?: string;
  module?: string;
  topic?: string;
  subtopic?: string;
  difficulty?: Difficulty;
  questionFormat?: string;
  questionType?: string;
  answerType?: AnswerType;
  includeSecondary?: boolean;
}

export interface StartAttemptRequest {
  kind: AttemptKind;
  exam?: string;
  section?: string;
  topic?: string;
  subtopic?: string;
  sourceAttemptId?: string;
  questionIds?: string[];
  filters?: CustomAttemptFilters;
  title?: string;
  subtitle?: string;
  durationSec?: number;
  markingScheme?: MarkingScheme;
  limit?: number;
  shuffle?: boolean;
  includeSecondary?: boolean;
  resume?: boolean;
}

export interface AttemptAnswerState {
  questionId: string;
  selectedOptions: string[];
  answerText: string | null;
  isFlagged: boolean;
  timeSpentSec: number;
  updatedAt: string;
}

export interface AttemptAnswerUpsert {
  questionId: string;
  selectedOptions?: string[];
  answerText?: string | null;
  isFlagged?: boolean;
  timeSpentSec?: number;
}

/** Per-paper rollup of the user's timed full-paper attempts (GET /attempts/exam-summary). */
export interface ExamAttemptSummary {
  examId: string;
  submittedCount: number;
  best: AttemptSummary | null;
  active: AttemptSummary | null;
  /** Most recent submitted attempts, newest first (at most 5). */
  recent: AttemptSummary[];
}

export interface AttemptSummary {
  id: string;
  kind: AttemptKind;
  status: AttemptStatus;
  title: string;
  subtitle: string | null;
  examId: string | null;
  sectionId: string | null;
  topicId: string | null;
  subtopicId: string | null;
  sourceAttemptId: string | null;
  questionCount: number;
  durationSec: number | null;
  currentIndex: number;
  startedAt: string;
  expiresAt: string | null;
  submittedAt: string | null;
  timeUsedSec: number | null;
  scoreTotal: number | null;
  scoreMax: number | null;
  correctCount: number | null;
  wrongCount: number | null;
  blankCount: number | null;
  unscoredCount: number | null;
  accuracy: number | null;
}

export interface AttemptActive {
  id: string;
  kind: AttemptKind;
  status: AttemptStatus;
  title: string;
  subtitle: string | null;
  examId: string | null;
  sectionId: string | null;
  topicId: string | null;
  subtopicId: string | null;
  sourceAttemptId: string | null;
  questionIds: string[];
  markingScheme: MarkingScheme;
  durationSec: number | null;
  currentIndex: number;
  startedAt: string;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  groups: QuestionGroup[];
  questions: Question[];
  answers: Record<string, AttemptAnswerState>;
}

export interface AttemptAnswerReview {
  questionId: string;
  selectedOptions: string[];
  answerText: string | null;
  isFlagged: boolean;
  timeSpentSec: number;
  isCorrect: boolean | null;
  marksAwarded: number;
  outcome: GradeOutcome;
}

export interface AttemptReviewItem {
  question: Question;
  answer: AttemptAnswerReview;
  solution: Solution | null;
  groupSolution: GroupSolution | null;
}

export interface ScoreBreakdown {
  id: string;
  slug: string | null;
  name: string;
  total: number;
  correct: number;
  wrong: number;
  blank: number;
  unscored: number;
  score: number;
  maxScore: number;
  accuracy: number | null;
}

export interface AttemptReview extends AttemptSummary {
  questionIds: string[];
  markingScheme: MarkingScheme;
  groups: ReviewGroup[];
  items: AttemptReviewItem[];
  breakdowns: {
    bySubject: ScoreBreakdown[];
    bySection: ScoreBreakdown[];
    byTopic: ScoreBreakdown[];
  };
}

// ---------------------------------------------------------------------------
// Untimed Practice
// ---------------------------------------------------------------------------

export type PracticeResult = "correct" | "wrong" | "revealed" | "done";

export interface PracticeCheckResponse {
  questionId: string;
  questionSlug: string;
  /** Verdict for this check. */
  result: PracticeResult;
  /** Outcome stored for the session: the first one recorded; later checks don't change it. */
  recordedResult: PracticeResult;
  isCorrect: boolean | null;
  solution: Solution;
  groupSolution: GroupSolution | null;
  scopeKey: string | null;
}

export interface PracticeEntryOut {
  questionId: string;
  selectedOptions: string[];
  answerText: string | null;
  result: PracticeResult | null;
  checkedAt: string | null;
  updatedAt: string;
}

export interface PracticeSessionSummary {
  id: string;
  scopeKey: string;
  title: string;
  questionCount: number;
  answeredCount: number;
  correctCount: number;
  wrongCount: number;
  revealedCount: number;
  doneCount: number;
  currentIndex: number;
  createdAt: string;
  updatedAt: string;
}

export interface PracticeSessionDetail {
  id: string;
  scopeKey: string;
  title: string;
  questionIds: string[];
  currentIndex: number;
  createdAt: string;
  updatedAt: string;
  entries: Record<string, PracticeEntryOut>;
}

// ---------------------------------------------------------------------------
// Bookmarks
// ---------------------------------------------------------------------------

export type BookmarkItemType = "question" | "topic" | "key_term";

export interface BookmarkQuestionPreview {
  id: string;
  slug: string;
  stem: string;
  difficulty: Difficulty;
  answerType: AnswerType;
  examId: string;
  examSlug: string;
  examTitle: string;
  subjectSlug: string;
  topicId: string;
  topicSlug: string;
  topicName: string;
}

export interface BookmarkTopicPreview {
  id: string;
  slug: string;
  name: string;
  subjectId: string;
  subjectSlug: string;
  moduleId: string;
  moduleSlug: string;
  questionCount: number;
}

export interface BookmarkKeyTermPreview {
  id: string;
  term: string;
  normalizedTerm: string;
  questionCount: number;
}

export interface BookmarkOut {
  id: string;
  itemType: BookmarkItemType;
  itemId: string;
  note: string | null;
  createdAt: string;
  preview: BookmarkQuestionPreview | BookmarkTopicPreview | BookmarkKeyTermPreview | null;
}

// ---------------------------------------------------------------------------
// Progress Analytics
// ---------------------------------------------------------------------------

export type MasteryLevel = "unstarted" | "needs_work" | "developing" | "strong";
export type TopicSort = "order" | "accuracy_asc" | "accuracy_desc" | "attempted_desc" | "recent";

export interface SubjectProgress {
  subjectId: string;
  subjectSlug: SubjectSlug | string;
  subjectName: string;
  totalQuestions: number;
  attempted: number;
  uniqueAttempted: number;
  correct: number;
  wrong: number;
  accuracy: number | null;
}

export interface TopicProgress {
  topicId: string;
  topicSlug: string;
  topicName: string;
  subjectId: string;
  subjectSlug: SubjectSlug | string;
  moduleId: string;
  moduleSlug: string;
  studyOnly: boolean;
  totalQuestions: number;
  attempted: number;
  uniqueAttempted: number;
  uniqueCorrect: number;
  correct: number;
  wrong: number;
  accuracy: number | null;
  coverage: number;
  masteryLevel: MasteryLevel;
  lastPracticedAt: string | null;
}

export interface ProgressStreak {
  timezone: string;
  currentDays: number;
  longestDays: number;
  activeDaysLast30: number;
  lastActiveDate: string | null;
}

export interface ProgressOverview {
  totalAnswered: number;
  totalCorrect: number;
  totalWrong: number;
  uniqueQuestionsSolved: number;
  uniqueQuestionsCorrect: number;
  accuracy: number | null;
  submittedAttemptsCount: number;
  totalTimeSec: number;
  streak: ProgressStreak;
  bySubject: SubjectProgress[];
  weakTopics: TopicProgress[];
  recentAttempts: AttemptSummary[];
}

// ---------------------------------------------------------------------------
// AI Tutor (Phase 4)
// ---------------------------------------------------------------------------

export type AiChip = "explain" | "why_wrong" | "shortcut" | "similar";
export type ReportReason = "wrong_answer" | "typo" | "unclear_solution" | "ai_wrong" | "other";

export interface AiQuestionContext {
  id: string;
  slug: string;
  paperTitle: string;
  sectionName: string;
  subjectSlug: string;
  topicName: string;
  questionType: string;
  questionFormat: string;
  answerType: AnswerType;
  status: QuestionStatus;
  instruction: string | null;
  passage: string | null;
  wordBox: string[] | null;
  table: TableData | null;
  groupTable: TableData | null;
  stem: string;
  options: QuestionOption[];
  correctOptions: string[];
  answerText: string | null;
  explanationEn: string | null;
  explanationBnMix: string | null;
  shortcutEn: string | null;
  shortcutBnMix: string | null;
  groupSolution: GroupSolution | null;
}

// ---------------------------------------------------------------------------
// Manual bKash / Nagad Payments & Admin Moderation
// ---------------------------------------------------------------------------

export type BillingPlan = "quarterly" | "halfyear";
export type PaymentMethod = "bkash" | "nagad";
export type PaymentStatus = "pending" | "approved" | "rejected";

export interface PaymentPlanOut {
  id: BillingPlan;
  name: string;
  priceBdt: number;
  durationDays: number;
  durationMonths: number;
  badge: string | null;
}

export interface PaymentMethodConfigOut {
  method: PaymentMethod;
  label: string;
  number: string;
  accountType: string;
  enabled: boolean;
}

export interface PaymentConfigOut {
  currency: "BDT";
  plans: PaymentPlanOut[];
  methods: PaymentMethodConfigOut[];
}

export interface SubmitPaymentPayload {
  plan: BillingPlan;
  method: PaymentMethod;
  amountBdt: number;
  senderPhone: string;
  transactionId: string;
}

export interface PaymentRequestOut {
  id: string;
  plan: BillingPlan;
  method: PaymentMethod;
  expectedAmountBdt: number;
  amountBdt: number;
  senderPhone: string;
  transactionId: string;
  status: PaymentStatus;
  reviewNote: string | null;
  reviewedAt: string | null;
  grantedUntil: string | null;
  createdAt: string;
}

export interface AdminPaymentRequestOut extends PaymentRequestOut {
  userId: string;
  userName: string;
  userEmail: string;
  userPlan: Plan;
  userPlanRenewsAt: string | null;
}

export interface AdminPaymentListOut {
  items: AdminPaymentRequestOut[];
  total: number;
  pendingCount: number;
  approvedCount: number;
  rejectedCount: number;
}

export interface AdminExamItemOut {
  id: string;
  slug: string;
  title: string;
  program: Program;
  programName: string;
  session: string;
  year: number | null;
  questionCount: number;
  durationMin: number;
  access: AccessTier;
  isPublished: boolean;
}

export interface AdminUserSummaryOut {
  id: string;
  name: string;
  email: string;
  program: Program;
  plan: Plan;
  /** `plan`, but already "free" once planRenewsAt has passed. */
  effectivePlan: Plan;
  planRenewsAt: string | null;
  isActive: boolean;
  isAdmin: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  savedQuestionsCount: number;
  attemptsCount: number;
}

export interface AdminUserListOut {
  items: AdminUserSummaryOut[];
  total: number;
  hasMore: boolean;
  counts: { total: number; active: number; inactive: number; premium: number; free: number };
}

export interface AdminWeakTopicOut {
  topicId: string;
  topicName: string;
  subjectSlug: string;
  attempted: number;
  accuracy: number;
}

export interface AdminUserDetailOut extends AdminUserSummaryOut {
  savedTopicsCount: number;
  savedTermsCount: number;
  practiceSolvedCount: number;
  wrongAnswersCount: number;
  payments: PaymentRequestOut[];
  weakTopics: AdminWeakTopicOut[];
}

/** Premium with neither durationDays nor planRenewsAt means lifetime access. */
export interface AdminCreateUserPayload {
  name: string;
  email: string;
  program: Program;
  plan: Plan;
  durationDays?: number;
  planRenewsAt?: string;
}

/** Omitted fields are left alone. Any expiry field implies Premium. */
export interface AdminUpdateUserPayload {
  name?: string;
  program?: Program;
  isActive?: boolean;
  plan?: Plan;
  durationDays?: number;
  planRenewsAt?: string;
  clearPlanExpiry?: boolean;
}

export type StudentResult = "correct" | "wrong" | "unattempted";

export interface AdminQuestionSaverOut {
  bookmarkId: string;
  userId: string;
  userName: string;
  userEmail: string;
  userPlan: Plan;
  note: string | null;
  createdAt: string;
  studentLastResult: StudentResult;
}

export interface AdminSavedQuestionEntryOut extends AdminQuestionSaverOut {
  question: BookmarkQuestionPreview;
}

export interface AdminSavedQuestionListOut {
  items: AdminSavedQuestionEntryOut[];
  total: number;
  hasMore: boolean;
}

export interface AdminSavedHotspotItemOut {
  question: BookmarkQuestionPreview;
  saveCount: number;
  notesCount: number;
  lastSavedAt: string;
  /** % of all graded answers to this question that were wrong; null when never answered. */
  wrongRate: number | null;
  recentNotes: string[];
}

export interface AdminSavedHotspotListOut {
  items: AdminSavedHotspotItemOut[];
  total: number;
  hasMore: boolean;
}

export interface AdminQuestionSaversOut {
  question: BookmarkQuestionPreview;
  savers: AdminQuestionSaverOut[];
}

export type ReportStatus = "open" | "resolved";

export interface AdminQuestionReportOut {
  id: string;
  reason: ReportReason;
  note: string | null;
  status: ReportStatus;
  adminNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
  user: { id: string; name: string; email: string } | null;
  question: BookmarkQuestionPreview;
}

export interface AdminQuestionReportListOut {
  items: AdminQuestionReportOut[];
  total: number;
  hasMore: boolean;
  openCount: number;
  resolvedCount: number;
}
