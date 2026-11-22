"use client";
import { BarChart3, ChevronDown, Crown, LogOut, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";
import { actions, useAppState, useHydrated } from "@/lib/store/app-store";
import { useNav } from "@/lib/nav";
import { cn } from "@/lib/utils";

export function UserMenu() {
  const t = useTranslations("app.userMenu");
  const user = useAppState((s) => s.user);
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

  if (!hydrated) return <div className="size-10" />;
  if (!user)
    return (
      <div className="flex items-center gap-2">
        <Link href="/login" className={buttonVariants({ variant: "ghost", size: "sm", className: "hidden sm:inline-flex" })}>
          {t("login")}
        </Link>
        <Link href="/signup" className={buttonVariants({ size: "sm" })}>
          {t("signup")}
        </Link>
      </div>
    );

  const initials = user.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 rounded-full p-1 pr-2 hover:bg-surface-2"
      >
        <span className="grid size-9 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground">{initials}</span>
        <span className="hidden max-w-32 truncate text-sm font-semibold sm:block">{user.name}</span>
        <ChevronDown className="size-4 text-muted" aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-12 z-50 w-60 overflow-hidden rounded-xl border border-border bg-surface shadow-lg">
          <div className="border-b border-border px-4 py-3">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
            <p className={cn("mt-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold", user.plan === "premium" ? "bg-accent-tint text-warning" : "bg-surface-2 text-muted")}>
              {user.plan === "premium" && <Crown className="size-3" aria-hidden="true" />}
              {user.plan === "premium" ? t("premium") : t("free")}
            </p>
          </div>
          <Link role="menuitem" href="/progress" className="flex items-center gap-2 px-4 py-3 text-sm hover:bg-surface-2">
            <BarChart3 className="size-4" aria-hidden="true" /> {t("progress")}
          </Link>
          <Link role="menuitem" href="/profile" className="flex items-center gap-2 px-4 py-3 text-sm hover:bg-surface-2">
            <UserRound className="size-4" aria-hidden="true" /> {t("profile")}
          </Link>
          <button
            role="menuitem"
            type="button"
            onClick={() => {
              actions.signOut();
              nav("/");
            }}
            className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm text-error hover:bg-surface-2"
          >
            <LogOut className="size-4" aria-hidden="true" /> {t("logout")}
          </button>
        </div>
      )}
    </div>
  );
}
