import { defineRouting } from "next-intl/routing";

/**
 * English-first. To launch Bangla: add "bn" to `locales` and complete messages/bn.json.
 * With localePrefix "as-needed", English URLs stay prefix-free (/dashboard) and Bangla gets /bn/...
 */
export const routing = defineRouting({
  locales: ["en"],
  defaultLocale: "en",
  localePrefix: "as-needed",
});

export type AppLocale = (typeof routing.locales)[number];
