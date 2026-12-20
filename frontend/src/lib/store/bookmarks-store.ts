"use client";
import { useEffect, useSyncExternalStore } from "react";
import { createBookmark, deleteBookmark, deleteBookmarkByItem, listBookmarks } from "@/lib/api/bookmarks";
import { useAppState } from "@/lib/store/app-store";
import type { BookmarkItemType, BookmarkOut } from "@/types/api";

interface BookmarksState {
  loadedForUser: string | null;
  loading: boolean;
  items: BookmarkOut[];
}

const INITIAL: BookmarksState = { loadedForUser: null, loading: false, items: [] };
let state: BookmarksState = INITIAL;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function refreshBookmarks(userId: string) {
  state = { ...state, loading: true };
  emit();
  try {
    const res = await listBookmarks({ limit: 200 });
    state = { loadedForUser: userId, loading: false, items: res.items };
  } catch {
    state = { ...state, loading: false };
  }
  emit();
}

export function clearBookmarksStore() {
  state = INITIAL;
  emit();
}

function matchesItem(b: BookmarkOut, itemType: BookmarkItemType, itemId: string): boolean {
  if (b.itemType !== itemType) return false;
  if (b.itemId === itemId) return true;
  if (b.preview && "slug" in b.preview && b.preview.slug === itemId) return true;
  if (b.preview && "normalizedTerm" in b.preview && b.preview.normalizedTerm === itemId.toLowerCase()) {
    return true;
  }
  return false;
}

export async function toggleServerBookmark(
  itemType: BookmarkItemType,
  itemId: string,
  note?: string | null,
): Promise<boolean> {
  const existing = state.items.find((b) => matchesItem(b, itemType, itemId));
  if (existing) {
    // Optimistic remove
    const prev = state.items;
    state = { ...state, items: prev.filter((b) => b.id !== existing.id) };
    emit();
    try {
      await deleteBookmarkByItem(itemType, existing.itemId);
      return false;
    } catch {
      state = { ...state, items: prev };
      emit();
      throw new Error("Could not remove bookmark");
    }
  }

  const created = await createBookmark({ itemType, itemId, note });
  state = {
    ...state,
    items: [created, ...state.items.filter((b) => b.id !== created.id)],
  };
  emit();
  return true;
}

export async function removeBookmarkById(bookmarkId: string): Promise<void> {
  const prev = state.items;
  state = { ...state, items: prev.filter((b) => b.id !== bookmarkId) };
  emit();
  try {
    await deleteBookmark(bookmarkId);
  } catch {
    state = { ...state, items: prev };
    emit();
    throw new Error("Could not delete bookmark");
  }
}

export function useBookmarksStore() {
  const user = useAppState((s) => s.user);
  const snap = useSyncExternalStore(
    subscribe,
    () => state,
    () => INITIAL,
  );

  useEffect(() => {
    if (!user) {
      if (state.loadedForUser !== null || state.items.length > 0) {
        clearBookmarksStore();
      }
      return;
    }
    if (state.loadedForUser !== user.id && !state.loading) {
      void refreshBookmarks(user.id);
    }
  }, [user]);

  return {
    ...snap,
    isBookmarked: (itemType: BookmarkItemType, itemId: string) =>
      snap.items.some((b) => matchesItem(b, itemType, itemId)),
  };
}
