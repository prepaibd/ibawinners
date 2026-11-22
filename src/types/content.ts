/**
 * Content models shared by the UI and (later) the REST API.
 * Every user-facing string is `Localized` so Bangla can be added without code changes.
 */

export type Locale = "en" | "bn";
export type Localized = { en: string; bn?: string };

export type Program = "bba" | "mba";
export type Subject = "english" | "math" | "analytical" | "writing";
export type Access = "free" | "premium";
export type OptionLabel = "A" | "B" | "C" | "D" | "E";

export interface MarkingScheme {
  correct: number;
  wrong: number; // negative, e.g. -0.25
  blank: number;
}

export interface Option {
  label: OptionLabel;
  text: string; // may contain $LaTeX$
}

export interface Stimulus {
  passage: string | null;
  image: string | null;
  table: unknown | null;
}

export type QuestionType =
  | "sentence-correction"
  | "fill-blank"
  | "error-identification"
  | "reading-comp"
  | "word-substitution"
  | "problem-solving"
  | "data-sufficiency"
  | "puzzle"
  | "essay";

export type QuestionStatus = "ok" | "defective" | "multipleValid";

export interface Solution {
  explanation: Localized | null;
  trick?: Localized;
  trap?: Localized;
  note?: string;
}

export interface Question {
  id: string; // "iba-mba-2015-dec:2-31"
  key: string; // "2-31"
  paperId: string;
  sectionId: string;
  groupId: string;
  number: number;
  label?: string; // "A" / "B" for writing prompts
  type: QuestionType;
  stem: string;
  options: Option[]; // empty when the group supplies sharedOptions, or for essays
  answer: OptionLabel | null;
  acceptedAnswers: OptionLabel[]; // usually [answer]; two for multipleValid; [] when not scorable
  marks: number;
  scored: boolean;
  status: QuestionStatus;
  statusReason?: Localized;
  topicId: string | null;
  conceptIds: string[];
  solution: Solution;
}

export interface QuestionGroup {
  id: string;
  sectionId: string;
  label: string | null;
  instruction: string | null;
  note?: Localized;
  stimulus: Stimulus;
  sharedOptions: Option[] | null; // e.g. data sufficiency A–E
  questionIds: string[];
}

export interface Section {
  id: string;
  no: number;
  part: "mcq" | "writing";
  subject: Subject;
  name: Localized;
  groupIds: string[];
  questionCount: number;
}

export interface PaperSummary {
  id: string;
  program: Program;
  year: number;
  month: number;
  title: Localized;
  access: Access;
  durationMin: number;
  marking: MarkingScheme;
  formatVerified: boolean;
  parts: { mcq: number; writing: number };
  questionCount: number;
  sections: { id: string; subject: Subject; name: Localized; questionCount: number }[];
}

export interface Paper extends PaperSummary {
  sectionsFull: Section[];
  groups: Record<string, QuestionGroup>;
  questions: Record<string, Question>;
}

export interface Topic {
  id: string;
  subject: Subject;
  name: Localized;
  questionCount: number;
}

export interface Concept {
  id: string;
  kind: "formula" | "rule" | "method";
  subject: Subject;
  name: Localized;
}

/* ---------- User-side models (mocked now, served by the API later) ---------- */

export interface User {
  id: string;
  name: string;
  email: string;
  authProvider: "password" | "google";
  program: Program;
  targetDate?: string;
  plan: "free" | "premium";
  preferences: { theme: "light" | "dark" | "system"; locale: Locale };
}

export interface Attempt {
  id: string;
  userId: string;
  paperId: string;
  mode: "full" | "section" | "topic" | "mock";
  sectionIds: string[];
  startedAt: string;
  submittedAt: string | null;
  answers: Record<string, OptionLabel | null>;
  flagged: string[];
  timeSpentSec: Record<string, number>;
  score?: { total: number; max: number; correct: number; wrong: number; blank: number };
}

export interface Bookmark {
  id: string;
  userId: string;
  itemType: "question" | "material";
  itemId: string;
  createdAt: string;
}
