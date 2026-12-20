import type { BookmarkItemType, BookmarkOut, PaginatedResponse } from "@/types/api";
import { apiDelete, apiGet, apiPost } from "./http";

export const listBookmarks = (params?: {
  itemType?: BookmarkItemType;
  limit?: number;
  offset?: number;
}) => apiGet<PaginatedResponse<BookmarkOut>>("/bookmarks", params);

export const createBookmark = (body: {
  itemType: BookmarkItemType;
  itemId: string;
  note?: string | null;
}) => apiPost<BookmarkOut>("/bookmarks", body);

export const deleteBookmark = (bookmarkId: string) =>
  apiDelete<void>(`/bookmarks/${encodeURIComponent(bookmarkId)}`);

export const deleteBookmarkByItem = (itemType: BookmarkItemType, itemId: string) =>
  apiDelete<void>("/bookmarks/by-item", { itemType, itemId });
