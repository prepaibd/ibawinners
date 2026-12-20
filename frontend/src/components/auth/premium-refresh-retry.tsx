"use client";
import { useEffect } from "react";
import { useRouter } from "@/i18n/navigation";
import { tryRefreshSession } from "@/lib/api/http";
import { useAppState } from "@/lib/store/app-store";

/**
 * Rendered next to a server-rendered "Premium paper" notice.
 *
 * The server sees only the 15-minute access cookie and cannot refresh it (the refresh cookie is
 * scoped to /api/v1/auth and rotates, so only the browser may use it). A signed-in Premium user
 * whose access token just expired would otherwise be shown the paywall. Refresh once from the
 * browser, then re-render the page with the new cookie.
 */
export function PremiumRefreshRetry() {
  const router = useRouter();
  const user = useAppState((s) => s.user);

  useEffect(() => {
    if (!user) return;
    const key = `premium-retry:${window.location.pathname}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    void tryRefreshSession().then((ok) => {
      if (ok) router.refresh();
    });
  }, [user, router]);

  return null;
}
