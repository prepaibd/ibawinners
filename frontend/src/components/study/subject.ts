import { BookA, Calculator, PenLine, Puzzle } from "lucide-react";
import type { SubjectSlug } from "@/types/api";

export const SUBJECTS: { id: SubjectSlug; Icon: typeof BookA; tone: string }[] = [
  { id: "mathematics", Icon: Calculator, tone: "bg-secondary-tint text-secondary" },
  { id: "language", Icon: BookA, tone: "bg-primary-tint text-primary" },
  { id: "analytical", Icon: Puzzle, tone: "bg-accent-tint text-warning" },
  { id: "writing", Icon: PenLine, tone: "bg-success-tint text-success" },
];

export function subjectMeta(slug: string) {
  return (
    SUBJECTS.find((s) => s.id === slug) ??
    (slug === "math" ? SUBJECTS[0] : slug === "english" ? SUBJECTS[1] : SUBJECTS[0])
  );
}
