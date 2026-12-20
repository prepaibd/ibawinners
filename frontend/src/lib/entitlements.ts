"use client";
/**
 * One place for "what can this user do". Values are client-side for now (content is static),
 * so this is UX gating, not enforcement; the backend will enforce once it serves content.
 */
import { useAppState, useHydrated } from "@/lib/store/app-store";
import type { AccessTier as Access } from "@/types/api";

/** Questions of a premium paper a free user can practise before the upgrade card. */
export const PREVIEW_QUESTIONS = 5;

export function useEntitlements() {
  const hydrated = useHydrated();
  const user = useAppState((s) => s.user);
  const isPremium = user?.plan === "premium";
  return {
    hydrated,
    signedIn: !!user,
    isPremium,
    /** Timed tests of premium papers are premium-only. */
    canTakeTest: (access: Access) => access === "free" || isPremium,
    /** null = everything; otherwise the number of questions open in practice. */
    practiceLimit: (access: Access): number | null => (access === "free" || isPremium ? null : PREVIEW_QUESTIONS),
  };
}
