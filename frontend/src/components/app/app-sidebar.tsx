"use client";
import { Crown } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { Logo } from "@/components/layout/logo";
import { buttonVariants } from "@/components/ui/button";
import { useAppState } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import { isActive, primaryNav, secondaryNav } from "./nav-items";

export function AppSidebar() {
  const t = useTranslations("app.nav");
  const tp = useTranslations("app");
  const pathname = usePathname();
  const plan = useAppState((s) => s.user?.plan);
  const item = (href: string, label: string, Icon: React.ComponentType<{ className?: string }>) => {
    const active = isActive(pathname, href);
    return (
      <Link
        key={href}
        href={href}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
          active ? "bg-primary-tint text-primary" : "text-muted hover:bg-surface-2 hover:text-foreground",
        )}
      >
        <Icon className="size-5" />
        {label}
      </Link>
    );
  };
  return (
    <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-border bg-surface px-4 py-5 lg:flex">
      <Logo className="px-2" />
      <nav aria-label={t("label")} className="mt-8 flex flex-col gap-1">
        {primaryNav.map((n) => item(n.href, t(n.key), n.Icon))}
      </nav>
      <div className="my-4 h-px bg-border" />
      <nav aria-label={t("account")} className="flex flex-col gap-1">
        {secondaryNav.map((n) => item(n.href, t(n.key), n.Icon))}
      </nav>
      {plan !== "premium" && (
        <div className="mt-auto rounded-xl bg-accent-tint p-4">
          <p className="flex items-center gap-2 text-sm font-bold">
            <Crown className="size-4 text-warning" aria-hidden="true" /> {tp("upgradeTitle")}
          </p>
          <p className="mt-1 text-xs text-muted">{tp("upgradeDesc")}</p>
          <Link href="/pricing" className={buttonVariants({ variant: "accent", size: "sm", className: "mt-3 w-full" })}>
            {tp("upgradeCta")}
          </Link>
        </div>
      )}
    </aside>
  );
}
