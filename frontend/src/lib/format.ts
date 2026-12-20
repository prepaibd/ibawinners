export function formatDuration(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${pad(h)}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
}

export function formatMinutes(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
}

export function formatDate(iso: string, locale = "en") {
  return new Date(iso).toLocaleDateString(locale === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export const fmtScore = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ""));

const QUESTION_TYPE_LABELS: Record<string, string> = {
  "fill-blank": "Fill in the Blank",
  "reading-comp": "Reading Comprehension",
  "bangla-descriptive": "Bangla Descriptive",
};

export function formatQuestionType(raw: string | null | undefined): string {
  const cleaned = (raw ?? "").trim().toLowerCase();
  if (!cleaned) return "";
  if (QUESTION_TYPE_LABELS[cleaned]) return QUESTION_TYPE_LABELS[cleaned];
  return cleaned
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function formatDifficulty(difficulty: string): string {
  if (!difficulty) return "";
  return difficulty.charAt(0).toUpperCase() + difficulty.slice(1);
}
