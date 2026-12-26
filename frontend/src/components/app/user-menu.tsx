"use client";
import { BarChart3, Bookmark, ChevronDown, Crown, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";
import { actions, useAppState, useHydrated } from "@/lib/store/app-store";
import { useBookmarksStore } from "@/lib/store/bookmarks-store";
import { useNav } from "@/lib/nav";
import { cn } from "@/lib/utils";

export function UserMenu() {
  const t = useTranslations("app.userMenu");
  const ta = useTranslations("app");
  const user = useAppState((s) => s.user);
  const { items: savedItems } = useBookmarksStore();
  const savedCount = savedItems.length;
  const hydrated = useHydrated();
  const nav = useNav();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!hydrated) return <div className="size-9" />;
  if (!user)
    return (
      <div className="flex items-center gap-1.5 sm:gap-2">
        <Link
          href="/login"
          className={buttonVariants({
            variant: "ghost",
            size: "sm",
            className: "px-2 sm:px-3",
          })}
        >
          {t("login")}
        </Link>
        <Link href="/signup" className={buttonVariants({ size: "sm", className: "px-2.5 sm:px-3" })}>
          {t("signup")}
        </Link>
      </div>
    );

  const initials = user.name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((o) => !o)}
        className="flex h-9 items-center gap-2 rounded-full bg-surface-2/80 p-1 pr-2 transition-colors hover:bg-surface-2"
      >
        <span className="grid size-7 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
          {initials}
        </span>
        <span className="hidden max-w-28 truncate text-xs font-semibold sm:block">
          {user.name.split(" ")[0]}
        </span>
        <ChevronDown className="size-3.5 text-muted" aria-hidden="true" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-11 z-50 w-60 overflow-hidden rounded-xl border border-border bg-surface shadow-lg"
        >
          <div className="border-b border-border px-4 py-3">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
            <p
              className={cn(
                "mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold",
                user.plan === "premium" ? "bg-accent-tint text-warning" : "bg-surface-2 text-muted",
              )}
            >
              {user.plan === "premium" && <Crown className="size-3" aria-hidden="true" />}
              {user.plan === "premium" ? t("premium") : t("free")}
            </p>
          </div>
          <Link
            role="menuitem"
            href="/progress"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-surface-2"
          >
            <BarChart3 className="size-4 text-muted" aria-hidden="true" /> {t("progress")}
          </Link>
          <Link
            role="menuitem"
            href="/saved"
            onClick={() => setOpen(false)}
            className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm hover:bg-surface-2"
          >
            <span className="flex items-center gap-2">
              <Bookmark className="size-4 text-muted" aria-hidden="true" /> {t("saved")}
            </span>
            {savedCount > 0 && <span className="text-xs text-muted telemetry">{savedCount}</span>}
          </Link>
          <Link
            role="menuitem"
            href="/profile"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 px-4 py-2.5 text-sm hover:bg-surface-2"
          >
            <UserRound className="size-4 text-muted" aria-hidden="true" /> {t("profile")}
          </Link>
          {user.isAdmin && (
            <Link
              role="menuitem"
              href="/admin"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 border-t border-border px-4 py-2.5 text-sm font-semibold text-primary hover:bg-surface-2"
            >
              <ShieldCheck className="size-4" aria-hidden="true" /> Admin panel
            </Link>
          )}
          {user.plan !== "premium" && (
            <Link
              role="menuitem"
              href="/pricing"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 border-t border-border bg-accent-tint/50 px-4 py-2.5 text-sm font-semibold text-warning hover:bg-accent-tint"
            >
              <Crown className="size-4" aria-hidden="true" /> {ta("upgradeTitle")}
            </Link>
          )}
          <button
            role="menuitem"
            type="button"
            onClick={() => {
              setOpen(false);
              actions.signOut();
              nav("/");
            }}
            className="flex w-full items-center gap-2 border-t border-border px-4 py-2.5 text-left text-sm text-error hover:bg-surface-2"
          >
            <LogOut className="size-4" aria-hidden="true" /> {t("logout")}
          </button>
        </div>
      )}
    </div>
  );
}
