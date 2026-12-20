"use client";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { isActive, primaryNav } from "./nav-items";

export function AppTabBar() {
  const t = useTranslations("app.nav");
  const pathname = usePathname();
  return (
    <nav
      aria-label={t("label")}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="grid grid-cols-5">
        {primaryNav
          .filter((n) => n.mobile)
          .map(({ href, mobileKey, Icon }) => {
            const active =
              isActive(pathname, href) || (href === "/papers" && isActive(pathname, "/results"));
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors",
                    active ? "text-primary" : "text-muted",
                  )}
                >
                  <Icon className="size-5" aria-hidden="true" />
                  <span className="truncate">{t(mobileKey)}</span>
                </Link>
              </li>
            );
          })}
      </ul>
    </nav>
  );
}
