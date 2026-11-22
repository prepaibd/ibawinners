"use client";
import { useEffect } from "react";
import { useRouter } from "@/i18n/navigation";
import { USE_REAL_AUTH, fetchSession } from "@/lib/api/auth";
import { actions } from "@/lib/store/app-store";

/**
 * Login/signup/forgot-password make no sense for someone who already has a session, so send
 * them to the dashboard. The server session is checked (not just localStorage) so a stale
 * cached user never bounces a signed-out visitor.
 */
export function RedirectIfSignedIn() {
  const router = useRouter();
  useEffect(() => {
    if (!USE_REAL_AUTH) return;
    let cancelled = false;
    fetchSession()
      .then((user) => {
        if (cancelled) return;
        actions.setUser(user);
        if (user) router.replace("/dashboard");
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [router]);
  return null;
}
