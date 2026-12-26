"use client";
import { Bookmark, PanelLeft, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { LogoMark } from "@/components/layout/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { useBookmarksStore } from "@/lib/store/bookmarks-store";
import { cn } from "@/lib/utils";
import { AdminLink } from "./admin-link";
import { drawerLabelForPath, isActive, primaryNav } from "./nav-items";
import { QuickJumpDialog } from "./quick-jump-dialog";
import { useSidebarDrawer } from "./sidebar-drawer-context";
import { UserMenu } from "./user-menu";

export function AppTopBar() {
  const t = useTranslations("app.nav");
  const pathname = usePathname();
  const { toggleDrawer } = useSidebarDrawer();
  const { items: savedItems } = useBookmarksStore();
  const savedCount = savedItems.length;
  const [quickJumpOpen, setQuickJumpOpen] = useState(false);

  // Global Cmd+K / Ctrl+K shortcut for Quick Jump
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQuickJumpOpen((prev) => !prev);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const drawerLabel = drawerLabelForPath(pathname);
  const savedActive = isActive(pathname, "/saved");

  return (
    <>
      <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-1.5 border-b border-border bg-surface/95 px-2.5 backdrop-blur sm:gap-2 sm:px-5">
        {/* Left: Mobile Contextual Sidebar Trigger + Brand */}
        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          <button
            type="button"
            onClick={toggleDrawer}
            aria-label={`Open ${drawerLabel} sidebar`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-2 text-xs font-semibold text-foreground transition-colors hover:bg-surface-2 sm:px-2.5 lg:hidden"
          >
            <PanelLeft className="size-4 text-muted" aria-hidden="true" />
            <span>{drawerLabel}</span>
          </button>

          <Link
            href="/dashboard"
            className="inline-flex shrink-0 items-center gap-2 font-display text-base font-bold tracking-tight"
            aria-label="IBA Winners Home"
          >
            <LogoMark className="size-8" />
            <span className="hidden sm:inline">
              IBA <span className="text-primary">Winners</span>
            </span>
          </Link>
        </div>

        {/* Center: Primary Navigation (Desktop lg+) */}
        <nav aria-label={t("label")} className="hidden items-center gap-1 lg:flex">
          {primaryNav.map(({ href, key, Icon }) => {
            const active =
              isActive(pathname, href) || (href === "/papers" && isActive(pathname, "/results"));
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors",
                  active
                    ? "bg-primary-tint text-primary"
                    : "text-muted hover:bg-surface-2 hover:text-foreground",
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span>{t(key)}</span>
              </Link>
            );
          })}
        </nav>

        {/* Right Utility Cluster: Quick Jump, Saved, Theme, User Menu */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            onClick={() => setQuickJumpOpen(true)}
            aria-label="Quick jump (Command K)"
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-surface-2/70 px-2 text-xs font-medium text-muted transition-colors hover:border-primary/40 hover:text-foreground sm:px-2.5"
          >
            <Search className="size-3.5" aria-hidden="true" />
            <span className="hidden xl:inline">Jump…</span>
            <kbd className="hidden rounded border border-border bg-surface px-1.5 py-0.5 text-[11px] font-semibold telemetry sm:inline">
              ⌘K
            </kbd>
          </button>

          <Link
            href="/saved"
            aria-label={t("saved")}
            aria-current={savedActive ? "page" : undefined}
            title={t("saved")}
            className={cn(
              "hidden h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors sm:inline-flex",
              savedActive
                ? "border-primary/30 bg-primary-tint text-primary"
                : "border-border bg-surface text-muted hover:bg-surface-2 hover:text-foreground",
            )}
          >
            <Bookmark className="size-4" aria-hidden="true" />
            {savedCount > 0 && (
              <span className="rounded-full bg-primary-tint px-1.5 py-0.5 text-[11px] font-bold text-primary telemetry">
                {savedCount}
              </span>
            )}
          </Link>

          <AdminLink />
          <ThemeToggle />
          <UserMenu />
        </div>
      </header>

      <QuickJumpDialog open={quickJumpOpen} onClose={() => setQuickJumpOpen(false)} />
    </>
  );
}
