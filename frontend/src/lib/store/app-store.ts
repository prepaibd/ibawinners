"use client";
/**
 * Client-side auth user & UI preference store.
 * All learning data (attempts, practice sessions, bookmarks, progress, AI threads)
 * lives on the FastAPI backend.
 */
import { useSyncExternalStore } from "react";
import { USE_REAL_AUTH, serverLogout, serverUpdateProfile } from "@/lib/api/auth";
import type { Program } from "@/types/api";

export interface MockUser {
  id: string;
  name: string;
  email: string;
  authProvider: "password" | "google";
  program: Program;
  targetDate?: string;
  plan: "free" | "premium";
  planRenewsAt?: string;
}

export interface AppState {
  user: MockUser | null;
  prefs: { showPracticeClock?: boolean };
}

const KEY = "iba-winners:v2";
const INITIAL: AppState = { user: null, prefs: {} };

let state: AppState = INITIAL;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<AppState>;
      state = { ...INITIAL, ...saved };
    }
  } catch {
    /* storage unavailable */
  }
}

export function getState(): AppState {
  load();
  return state;
}

export function setState(update: (s: AppState) => AppState) {
  load();
  state = update(state);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      loaded = false;
      load();
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useAppState<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(
    subscribe,
    () => selector(getState()),
    () => selector(INITIAL),
  );
}

// Whether the signed-in state is known yet: true once the session check has settled, or straight
// away with a cached user (or with mock auth). Until then `user === null` may just mean "not yet".
let authChecked = !USE_REAL_AUTH;

export function markAuthChecked() {
  if (authChecked) return;
  authChecked = true;
  listeners.forEach((l) => l());
}

export function useAuthKnown() {
  return useSyncExternalStore(
    subscribe,
    () => authChecked || getState().user !== null,
    () => false,
  );
}

export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export const actions = {
  signIn(user: Omit<MockUser, "id" | "plan"> & Partial<Pick<MockUser, "plan">>) {
    setState((s) => ({
      ...s,
      user: { id: s.user?.id ?? uid(), plan: s.user?.plan ?? "free", ...s.user, ...user },
    }));
  },
  setUser(user: MockUser | null) {
    setState((s) => ({ ...s, user }));
  },
  updateUser(patch: Partial<MockUser>) {
    setState((s) => (s.user ? { ...s, user: { ...s.user, ...patch } } : s));
    if (USE_REAL_AUTH) {
      const { name, program, targetDate } = patch;
      if (name !== undefined || program !== undefined || "targetDate" in patch) {
        void serverUpdateProfile({ name, program, targetDate });
      }
    }
  },
  signOut() {
    setState((s) => ({ ...s, user: null }));
    if (USE_REAL_AUTH) void serverLogout();
  },
  setPref(patch: Partial<AppState["prefs"]>) {
    setState((s) => ({ ...s, prefs: { ...s.prefs, ...patch } }));
  },
  resetAll() {
    setState(() => INITIAL);
  },
};
