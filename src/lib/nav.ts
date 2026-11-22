"use client";
import { useRouter } from "@/i18n/navigation";

/**
 * Programmatic navigation. In the static preview build a global hook maps routes to exported
 * files; in the real app this is a normal client-side router push.
 */
export function useNav() {
  const router = useRouter();
  return (href: string) => {
    const w = window as unknown as { __PREVIEW_NAV__?: (href: string) => void };
    if (w.__PREVIEW_NAV__) w.__PREVIEW_NAV__(href);
    else router.push(href);
  };
}
