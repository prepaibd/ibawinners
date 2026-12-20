"use client";
import { useCallback, useEffect, useRef } from "react";
import { upsertPracticeSession } from "@/lib/api/practice";

export interface PracticeDraft {
  selectedOptions: string[];
  answerText: string;
}

/**
 * Debounced save of untimed-practice drafts (selected options and essay text that haven't been
 * checked yet), so they survive a reload or navigation. Outcomes are never sent here: the server
 * records them only through POST /practice/check.
 *
 * Returns `markDraft(questionId, draft)`; call it whenever a draft changes.
 */
export function useDraftSync({
  enabled,
  scopeKey,
  title,
  questionIds,
  getCurrentIndex,
}: {
  enabled: boolean;
  scopeKey: string;
  title: string;
  questionIds: string[];
  getCurrentIndex: () => number;
}) {
  const pending = useRef(new Map<string, PracticeDraft>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef({ enabled, scopeKey, title, questionIds, getCurrentIndex });
  latest.current = { enabled, scopeKey, title, questionIds, getCurrentIndex };

  const flush = useCallback(() => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const { enabled: on, scopeKey: key, title: t, questionIds: ids, getCurrentIndex: idx } =
      latest.current;
    if (!on || pending.current.size === 0 || ids.length === 0) return;
    const entries = [...pending.current.entries()].map(([questionId, d]) => ({
      questionId,
      selectedOptions: d.selectedOptions,
      answerText: d.answerText.trim() ? d.answerText : null,
    }));
    pending.current.clear();
    const currentIndex = Math.max(0, Math.min(idx(), ids.length - 1));
    void upsertPracticeSession(key, { title: t, questionIds: ids, currentIndex, entries }).catch(
      () => undefined,
    );
  }, []);

  const markDraft = useCallback(
    (questionId: string, draft: PracticeDraft) => {
      if (!latest.current.enabled) return;
      pending.current.set(questionId, draft);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, 1200);
    },
    [flush],
  );

  // Save what's pending when the tab is hidden or the runner unmounts.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      flush();
    };
  }, [flush]);

  return markDraft;
}
