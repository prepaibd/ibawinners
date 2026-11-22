"use client";
/**
 * Mock persistence for the frontend-only phase: user, attempts, bookmarks and in-progress tests
 * live in localStorage. Each mutation below maps to a future REST call (noted inline).
 */
import { useSyncExternalStore } from "react";
import type { OptionLabel, Program } from "@/types/content";
import type { ScoreSummary } from "@/lib/scoring";
import { USE_REAL_AUTH, serverLogout, serverUpdateProfile } from "@/lib/api/auth";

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

export interface AttemptRecord {
  id: string;
  testId: string;
  testTitle: string;
  kind: "paper" | "section" | "topic";
  startedAt: string;
  submittedAt: string;
  timeUsedSec: number;
  answers: Record<string, OptionLabel | null>;
  essays: Record<string, string>;
  flagged: string[];
  score: ScoreSummary;
  demo?: boolean;
}

export interface Draft {
  testId: string;
  startedAt: number;
  endsAt: number;
  current: number;
  answers: Record<string, OptionLabel | null>;
  essays: Record<string, string>;
  flagged: string[];
}

export interface BookmarkRecord {
  id: string;
  itemType: "question" | "topic";
  itemId: string;
  createdAt: string;
}

/** Practice (untimed) progress for one question. */
export interface PracticeEntry {
  chosen: OptionLabel | null;
  essay?: string;
  /** Unset until checked/revealed. "done" = an unscored question or essay whose solution was opened. */
  result?: "correct" | "wrong" | "revealed" | "done";
}

/** A practice session, keyed by scope: a test id, or `retry-<attemptId>` for "practise my mistakes". */
export interface PracticeSession {
  scope: string;
  testId: string;
  current: number;
  entries: Record<string, PracticeEntry>;
  updatedAt: string;
}

export interface AppState {
  user: MockUser | null;
  attempts: AttemptRecord[];
  bookmarks: BookmarkRecord[];
  drafts: Record<string, Draft>;
  practice: Record<string, PracticeSession>;
  prefs: { showPracticeClock?: boolean };
}

const KEY = "iba-winners:v1";
const INITIAL: AppState = { user: null, attempts: [], bookmarks: [], drafts: {}, practice: {}, prefs: {} };

let state: AppState = INITIAL;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) {
      // `aiThreads` was an early local-only chat store; chats now live on the server.
      const { aiThreads: _legacy, ...saved } = JSON.parse(raw) as Partial<AppState> & { aiThreads?: unknown };
      state = { ...INITIAL, ...saved };
    }
  } catch {
    /* storage unavailable: keep in-memory state */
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

/** Subscribe to a slice. Selectors must return existing references (no new objects). */
export function useAppState<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(getState()), () => selector(INITIAL));
}

/** True after the first client render, so pages can avoid flashing empty states during hydration. */
export function useHydrated() {
  return useSyncExternalStore(subscribe, () => true, () => false);
}

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export const actions = {
  // POST /auth/signup | POST /auth/login | GET /auth/google
  signIn(user: Omit<MockUser, "id" | "plan"> & Partial<Pick<MockUser, "plan">>) {
    setState((s) => ({ ...s, user: { id: s.user?.id ?? uid(), plan: s.user?.plan ?? "free", ...s.user, ...user } }));
  },
  /** Replace the user with the server's view (real-auth mode). */
  setUser(user: MockUser | null) {
    setState((s) => ({ ...s, user }));
  },
  // PATCH /me
  updateUser(patch: Partial<MockUser>) {
    setState((s) => (s.user ? { ...s, user: { ...s.user, ...patch } } : s));
    if (USE_REAL_AUTH) {
      const { name, program, targetDate } = patch;
      if (name !== undefined || program !== undefined || "targetDate" in patch) {
        void serverUpdateProfile({ name, program, targetDate });
      }
    }
  },
  // POST /auth/logout
  signOut() {
    setState((s) => ({ ...s, user: null }));
    if (USE_REAL_AUTH) void serverLogout();
  },
  // PUT /attempts/drafts/:testId
  saveDraft(draft: Draft) {
    setState((s) => ({ ...s, drafts: { ...s.drafts, [draft.testId]: draft } }));
  },
  discardDraft(testId: string) {
    setState((s) => {
      const { [testId]: _, ...rest } = s.drafts;
      return { ...s, drafts: rest };
    });
  },
  // POST /attempts
  addAttempt(a: Omit<AttemptRecord, "id">) {
    const rec = { ...a, id: uid() };
    setState((s) => {
      const { [a.testId]: _, ...drafts } = s.drafts;
      return { ...s, attempts: [rec, ...s.attempts], drafts };
    });
    return rec;
  },
  addAttempts(list: Omit<AttemptRecord, "id">[]) {
    setState((s) => ({ ...s, attempts: [...list.map((a) => ({ ...a, id: uid() })), ...s.attempts] }));
  },
  clearDemoAttempts() {
    setState((s) => ({ ...s, attempts: s.attempts.filter((a) => !a.demo) }));
  },
  // POST /bookmarks | DELETE /bookmarks/:id
  toggleBookmark(itemType: BookmarkRecord["itemType"], itemId: string) {
    setState((s) => {
      const exists = s.bookmarks.find((b) => b.itemType === itemType && b.itemId === itemId);
      return {
        ...s,
        bookmarks: exists
          ? s.bookmarks.filter((b) => b !== exists)
          : [{ id: uid(), itemType, itemId, createdAt: new Date().toISOString() }, ...s.bookmarks],
      };
    });
  },
  // PUT /practice/:scope (later)
  practiceUpdate(scope: string, testId: string, fn: (p: PracticeSession) => PracticeSession) {
    setState((s) => {
      const prev = s.practice[scope] ?? { scope, testId, current: 0, entries: {}, updatedAt: "" };
      return { ...s, practice: { ...s.practice, [scope]: { ...fn(prev), updatedAt: new Date().toISOString() } } };
    });
  },
  practiceReset(scope: string) {
    setState((s) => {
      const { [scope]: _, ...rest } = s.practice;
      return { ...s, practice: rest };
    });
  },
  setPref(patch: Partial<AppState["prefs"]>) {
    setState((s) => ({ ...s, prefs: { ...s.prefs, ...patch } }));
  },
  resetAll() {
    setState(() => INITIAL);
  },
};
