import type { SectionDetail } from "@/types/api";

export interface PartSectionGroup {
  partNo: number;
  partShort: string;
  partHeading: string;
  sidebarHeading: string;
  items: { sec: SectionDetail; index: number }[];
}

export function stripHtmlTags(text: string): string {
  return text.replace(/<[^>]+>/g, "").trim();
}

export function romanPart(partNo: number): string {
  if (partNo === 1) return "I";
  if (partNo === 2) return "II";
  if (partNo === 3) return "III";
  return String(partNo);
}

export function toTitleCaseIfUniform(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  const letters = trimmed.replace(/[^a-zA-Z]/g, "");
  if (!letters) return trimmed;
  if (letters === letters.toUpperCase() || letters === letters.toLowerCase()) {
    return trimmed.replace(/\b([a-zA-Z])([a-zA-Z]*)/g, (_, first: string, rest: string) => {
      return first.toUpperCase() + rest.toLowerCase();
    });
  }
  return trimmed;
}

export function cleanLabelText(raw: string): string {
  return stripHtmlTags(raw).replace(/[:\s]+$/, "").trim();
}

export function stripPartPrefix(raw: string): string {
  return cleanLabelText(raw).replace(/^part\s+(?:[ivx]+|\d+)\s*[:.\-–—]?\s*/i, "").trim();
}

export function formatPartHeading(partNo: number, rawPartLabel: string | null): string {
  const short = `Part ${romanPart(partNo)}`;
  if (!rawPartLabel?.trim()) return short;
  const cleaned = cleanLabelText(rawPartLabel);
  if (!cleaned) return short;
  const afterPart = stripPartPrefix(cleaned);
  if (!afterPart) return short;
  return `${short}: ${toTitleCaseIfUniform(afterPart)}`;
}

export function fullSectionTitle(sec: SectionDetail, inPartGroup: boolean): string {
  if (sec.label?.trim()) {
    return cleanLabelText(sec.label);
  }
  if (sec.partLabel?.trim()) {
    if (inPartGroup) {
      const withoutPart = toTitleCaseIfUniform(stripPartPrefix(sec.partLabel));
      if (withoutPart) return withoutPart;
    }
    return formatPartHeading(sec.partNo, sec.partLabel);
  }
  return `Section ${sec.sectionNo}`;
}

export function truncateLabel(text: string, max = 36): string {
  return text.length > max ? `${text.slice(0, max - 2)}…` : text;
}

/**
 * Strip leading "Section-1:", "Section 2 -", etc. for clean compact tab/legend labels
 * while keeping the meaningful subject name intact.
 */
export function shortSectionTitle(sec: SectionDetail, inPartGroup: boolean): string {
  const full = fullSectionTitle(sec, inPartGroup);
  const stripped = full.replace(/^section[\s\-–—]*\d+\s*[:.\-–—]?\s*/i, "").trim();
  return stripped || full;
}

/**
 * Concise label for paper items already nested inside a program group (MBA / BBA).
 * E.g. "IBA (DU) MBA December 2024" -> "December 2024".
 */
export function shortPaperLabel(title: string, program: string): string {
  const cleaned = title
    .replace(/^IBA\s*\(DU\)\s*/i, "")
    .replace(new RegExp(`^${program}\\s*[:\\-–—]?\\s*`, "i"), "")
    .trim();
  return cleaned || title;
}

/**
 * Largest-remainder (Hamilton) percentage distribution so rounded integer percentages
 * always sum to 100% (or 0% when all counts are zero), preventing 99%/101% drift.
 */
export function distributePercentages(counts: number[]): number[] {
  const total = counts.reduce((sum, n) => sum + Math.max(0, n), 0);
  if (total <= 0) return counts.map(() => 0);

  const exact = counts.map((n) => (Math.max(0, n) / total) * 100);
  const floored = exact.map((v) => Math.floor(v));
  let remainder = 100 - floored.reduce((sum, v) => sum + v, 0);

  const order = exact
    .map((v, idx) => ({ idx, frac: v - floored[idx], count: counts[idx] }))
    .sort((a, b) => b.frac - a.frac || b.count - a.count || a.idx - b.idx);

  for (let i = 0; i < order.length && remainder > 0; i++) {
    if (order[i].count > 0) {
      floored[order[i].idx] += 1;
      remainder -= 1;
    }
  }
  return floored;
}

export function areOptionsCompact(options: { label: string; text: string | null }[]): boolean {
  if (options.length === 0) return false;
  return options.every((opt) => {
    const txt = (opt.text ?? "").trim();
    return txt.length <= 36 && !txt.includes("\n");
  });
}

/**
 * Group an exam's sections by `partNo` while preserving original section order.
 * Avoids repeating e.g. "Part II: Writing Ability" directly above a single "Writing Ability" item.
 */
export function groupSectionsByPart(sections: SectionDetail[]): PartSectionGroup[] {
  const groups: PartSectionGroup[] = [];

  for (let i = 0; i < sections.length; i++) {
    const sec = sections[i];
    let grp = groups.find((g) => g.partNo === sec.partNo);
    if (!grp) {
      const rawPartLabel =
        sections.find((s) => s.partNo === sec.partNo && s.partLabel?.trim())?.partLabel ?? null;
      const partShort = `Part ${romanPart(sec.partNo)}`;
      const partHeading = formatPartHeading(sec.partNo, rawPartLabel);
      grp = {
        partNo: sec.partNo,
        partShort,
        partHeading,
        sidebarHeading: partHeading,
        items: [],
      };
      groups.push(grp);
    }
    grp.items.push({ sec, index: i });
  }

  for (const grp of groups) {
    if (grp.items.length === 1 && !grp.items[0].sec.label?.trim()) {
      grp.sidebarHeading = grp.partShort;
    }
  }

  return groups;
}
