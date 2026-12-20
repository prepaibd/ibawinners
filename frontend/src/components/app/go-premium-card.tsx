"use client";
import { Crown } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";
import { useAppState } from "@/lib/store/app-store";

/**
 * Consistent "Go Premium" anchor pinned to the bottom of the contextual left sidebar
 * on every authenticated app page (automatically hidden for active Premium subscribers).
 */
export function GoPremiumCard() {
  const t = useTranslations("app");
  const plan = useAppState((s) => s.user?.plan);

  if (plan === "premium") return null;

  return (
    <div className="shrink-0 border-t border-border p-3">
      <div className="rounded-xl border border-accent/30 bg-accent-tint p-3.5">
        <p className="flex items-center gap-2 text-sm font-bold text-foreground">
          <Crown className="size-4 shrink-0 text-warning" aria-hidden="true" />
          <span>{t("upgradeTitle")}</span>
        </p>
        <p className="mt-1 text-xs leading-snug text-muted">{t("upgradeDesc")}</p>
        <Link
          href="/pricing"
          className={buttonVariants({
            variant: "accent",
            size: "sm",
            className: "mt-2.5 h-8 w-full text-xs font-bold",
          })}
        >
          {t("upgradeCta")}
        </Link>
      </div>
    </div>
  );
}
