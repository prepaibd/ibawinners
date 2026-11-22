import type { Localized } from "@/types/content";

/** Pick a localized string, falling back to English. */
export function l(value: Localized | null | undefined, locale: string): string {
  if (!value) return "";
  return (value as Record<string, string | undefined>)[locale] ?? value.en;
}
