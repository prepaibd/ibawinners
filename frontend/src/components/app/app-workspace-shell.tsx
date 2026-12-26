"use client";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect } from "react";
import { cn } from "@/lib/utils";
import { GoPremiumCard } from "./go-premium-card";
import { useSidebarDrawer } from "./sidebar-drawer-context";

export interface AppWorkspaceShellProps {
  /** Short uppercase/section title displayed in the contextual sidebar header (e.g. "Past Questions · 44") */
  sidebarTitle: string;
  /** Short label shown vertically when desktop sidebar is collapsed */
  collapsedLabel?: string;
  /** Optional right-side header action in the sidebar header */
  sidebarHeaderAction?: React.ReactNode;
  /** Scrollable domain-specific sidebar content (papers list, syllabus tree, chat history, filters, etc.) */
  sidebar: React.ReactNode;
  /** Main workspace content */
  children: React.ReactNode;
  /** Full-height edge-to-edge workspace mode (used by AI Tutor) */
  fullHeight?: boolean;
  /** Optional className override for the main content container */
  mainClassName?: string;
}

export function AppWorkspaceShell({
  sidebarTitle,
  collapsedLabel,
  sidebarHeaderAction,
  sidebar,
  children,
  fullHeight = false,
  mainClassName,
}: AppWorkspaceShellProps) {
  const { drawerOpen, setDrawerOpen, desktopCollapsed, toggleDesktopCollapsed } = useSidebarDrawer();

  // Lock background page scroll while mobile slide-over drawer is open.
  useEffect(() => {
    if (!drawerOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [drawerOpen]);

  return (
    <div className="relative flex min-h-[calc(100dvh-4rem)] flex-1">
      {/* Mobile / Tablet Drawer Backdrop */}
      {drawerOpen && (
        <div
          aria-hidden="true"
          onClick={() => setDrawerOpen(false)}
          className="fixed inset-0 z-40 bg-black/45 backdrop-blur-[1px] lg:hidden"
        />
      )}

      {/* Left Contextual Sidebar (sticky desktop rail + slide-over mobile drawer) */}
      <aside
        aria-label={sidebarTitle}
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-[292px] shrink-0 flex-col border-r border-border bg-surface transition-transform duration-150 ease-out lg:sticky lg:top-16 lg:z-20 lg:h-[calc(100dvh-4rem)] lg:w-[288px]",
          drawerOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
          desktopCollapsed && "lg:hidden",
        )}
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border px-3.5 py-3">
          <p className="truncate text-[11px] font-bold uppercase tracking-wider text-muted">
            {sidebarTitle}
          </p>
          <div className="flex items-center gap-1">
            {sidebarHeaderAction}
            <button
              type="button"
              onClick={toggleDesktopCollapsed}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              className="hidden size-7 place-items-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-foreground lg:grid"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              title="Close sidebar"
              aria-label="Close sidebar"
              className="grid size-10 place-items-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-foreground lg:hidden"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="sidebar-scroll min-h-0 flex-1 overflow-y-auto p-3">{sidebar}</div>

        {/* Pinned Go Premium Card — consistent bottom-left slot on every page */}
        <GoPremiumCard />
      </aside>

      {/* Desktop Collapsed Rail */}
      {desktopCollapsed && (
        <div className="sticky top-16 hidden h-[calc(100dvh-4rem)] w-11 shrink-0 flex-col items-center gap-3 border-r border-border bg-surface py-3 lg:flex">
          <button
            type="button"
            onClick={toggleDesktopCollapsed}
            title={`Expand ${sidebarTitle}`}
            aria-label={`Expand ${sidebarTitle}`}
            className="grid size-8 place-items-center rounded-lg bg-surface-2 text-muted transition-colors hover:text-foreground"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </button>
          <span
            className="select-none text-[11px] font-bold uppercase tracking-widest text-muted"
            style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
          >
            {collapsedLabel ?? sidebarTitle}
          </span>
        </div>
      )}

      {/* Main Content Canvas */}
      <main
        id="main"
        className={cn(
          "min-w-0 flex-1",
          fullHeight
            ? "flex h-[calc(100dvh-4rem-4rem)] flex-col overflow-hidden lg:h-[calc(100dvh-4rem)]"
            : "mx-auto w-full max-w-5xl px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-12",
          mainClassName,
        )}
      >
        {children}
      </main>
    </div>
  );
}
