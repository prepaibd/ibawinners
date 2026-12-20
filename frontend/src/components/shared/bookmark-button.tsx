"use client";
import { Bookmark, BookmarkCheck, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { usePathname } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { googleLoginUrl } from "@/lib/api/auth";
import { useAppState } from "@/lib/store/app-store";
import { toggleServerBookmark, useBookmarksStore } from "@/lib/store/bookmarks-store";
import type { BookmarkItemType } from "@/types/api";

export function BookmarkButton({
  itemType,
  itemId,
  compact,
}: {
  itemType: BookmarkItemType;
  itemId: string;
  compact?: boolean;
}) {
  const t = useTranslations("common");
  const pathname = usePathname();
  const user = useAppState((s) => s.user);
  const { isBookmarked } = useBookmarksStore();
  const [busy, setBusy] = useState(false);

  const saved = !!user && isBookmarked(itemType, itemId);

  const onClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (busy) return;
    if (!user) {
      window.location.href = googleLoginUrl(pathname || "/study");
      return;
    }
    setBusy(true);
    try {
      await toggleServerBookmark(itemType, itemId);
    } catch {
      /* ignore transient error */
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      variant={saved ? "accent" : "outline"}
      size={compact ? "icon" : "sm"}
      aria-pressed={saved}
      aria-label={saved ? t("saved") : t("save")}
      onClick={(e) => void onClick(e)}
      disabled={busy}
      className={compact ? "size-9" : undefined}
    >
      {busy ? (
        <Loader2 className="animate-spin" aria-hidden="true" />
      ) : saved ? (
        <BookmarkCheck aria-hidden="true" />
      ) : (
        <Bookmark aria-hidden="true" />
      )}
      {!compact && (saved ? t("saved") : t("save"))}
    </Button>
  );
}
