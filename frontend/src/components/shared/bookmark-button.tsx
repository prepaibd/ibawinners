"use client";
import { Bookmark, BookmarkCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { actions, useAppState } from "@/lib/store/app-store";

export function BookmarkButton({ itemType, itemId, compact }: { itemType: "question" | "topic"; itemId: string; compact?: boolean }) {
  const t = useTranslations("common");
  const saved = useAppState((s) => s.bookmarks.some((b) => b.itemType === itemType && b.itemId === itemId));
  return (
    <Button
      variant={saved ? "accent" : "outline"}
      size={compact ? "icon" : "sm"}
      aria-pressed={saved}
      aria-label={saved ? t("saved") : t("save")}
      onClick={() => actions.toggleBookmark(itemType, itemId)}
      className={compact ? "size-9" : undefined}
    >
      {saved ? <BookmarkCheck /> : <Bookmark />}
      {!compact && (saved ? t("saved") : t("save"))}
    </Button>
  );
}
