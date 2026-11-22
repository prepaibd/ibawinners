"use client";
import { useAppState, useHydrated } from "@/lib/store/app-store";

/**
 * Server-rendered pages are static, so they can't know who is signed in. These wrappers swap
 * pieces of a page once the client knows. SSR and first paint show the signed-out version
 * (what a visitor sees), then signed-in users get theirs after hydration.
 */
export function SignedOut({ children }: { children: React.ReactNode }) {
  const user = useAppState((s) => s.user);
  const hydrated = useHydrated();
  return hydrated && user ? null : <>{children}</>;
}

/** `plan` restricts the content to users on that plan (e.g. a "Your current plan" button). */
export function SignedIn({ children, plan }: { children: React.ReactNode; plan?: "free" | "premium" }) {
  const user = useAppState((s) => s.user);
  const hydrated = useHydrated();
  if (!hydrated || !user) return null;
  if (plan && user.plan !== plan) return null;
  return <>{children}</>;
}
