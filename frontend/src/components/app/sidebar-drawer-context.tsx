"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { usePathname } from "@/i18n/navigation";

interface SidebarDrawerContextValue {
  drawerOpen: boolean;
  setDrawerOpen: (open: boolean) => void;
  toggleDrawer: () => void;
  desktopCollapsed: boolean;
  toggleDesktopCollapsed: () => void;
  setDesktopCollapsed: (collapsed: boolean) => void;
}

const SidebarDrawerContext = createContext<SidebarDrawerContextValue | null>(null);

const STORAGE_KEY = "iba-winners:sidebar-collapsed";

export function SidebarDrawerProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsedState] = useState(false);

  // Hydrate collapsed preference on mount
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "1") setDesktopCollapsedState(true);
    } catch {
      /* ignore storage errors */
    }
  }, []);

  // Close mobile drawer automatically on route change
  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  const setDesktopCollapsed = useCallback((collapsed: boolean) => {
    setDesktopCollapsedState(collapsed);
    try {
      window.localStorage.setItem(STORAGE_KEY, collapsed ? "1" : "0");
    } catch {
      /* ignore */
    }
  }, []);

  const toggleDesktopCollapsed = useCallback(() => {
    setDesktopCollapsedState((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const toggleDrawer = useCallback(() => setDrawerOpen((prev) => !prev), []);

  return (
    <SidebarDrawerContext.Provider
      value={{
        drawerOpen,
        setDrawerOpen,
        toggleDrawer,
        desktopCollapsed,
        toggleDesktopCollapsed,
        setDesktopCollapsed,
      }}
    >
      {children}
    </SidebarDrawerContext.Provider>
  );
}

export function useSidebarDrawer() {
  const ctx = useContext(SidebarDrawerContext);
  if (!ctx) {
    return {
      drawerOpen: false,
      setDrawerOpen: () => undefined,
      toggleDrawer: () => undefined,
      desktopCollapsed: false,
      toggleDesktopCollapsed: () => undefined,
      setDesktopCollapsed: () => undefined,
    };
  }
  return ctx;
}
