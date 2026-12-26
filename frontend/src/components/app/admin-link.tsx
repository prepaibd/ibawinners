"use client";
import { ShieldCheck } from "lucide-react";
import { Link, usePathname } from "@/i18n/navigation";
import { useAppState, useHydrated } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import { isActive } from "./nav-items";

/** Header shortcut to /admin. Renders only for administrators; the API enforces access. */
export function AdminLink({ className }: { className?: string }) {
  const hydrated = useHydrated();
  const isAdmin = useAppState((s) => s.user?.isAdmin ?? false);
  const active = isActive(usePathname(), "/admin");
  if (!hydrated || !isAdmin) return null;
  return (
    <Link
      href="/admin"
      aria-label="Admin panel"
      title="Admin panel"
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-primary/30 px-2 text-xs font-semibold text-primary transition-colors hover:bg-primary-tint sm:px-2.5",
        active && "bg-primary-tint",
        className,
      )}
    >
      <ShieldCheck className="size-4" aria-hidden="true" />
      <span className="hidden sm:inline">Admin</span>
    </Link>
  );
}
