import { BookA, Calculator, PenLine, Puzzle } from "lucide-react";
import type { Subject } from "@/types/content";

export const SUBJECTS: { id: Subject; Icon: typeof BookA; tone: string }[] = [
  { id: "english", Icon: BookA, tone: "bg-primary-tint text-primary" },
  { id: "math", Icon: Calculator, tone: "bg-secondary-tint text-secondary" },
  { id: "analytical", Icon: Puzzle, tone: "bg-accent-tint text-warning" },
  { id: "writing", Icon: PenLine, tone: "bg-success-tint text-success" },
];
