"use client";
import { Menu, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SignedIn, SignedOut } from "@/components/auth/auth-gate";

export function MobileMenu({ links }: { links: { href: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const t = useTranslations("nav");

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="md:hidden">
      <Button
        variant="ghost"
        size="icon"
        aria-expanded={open}
        aria-controls="mobile-menu"
        aria-label={open ? t("closeMenu") : t("openMenu")}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? <X /> : <Menu />}
      </Button>
      {open && (
        <div id="mobile-menu" className="absolute inset-x-0 top-16 border-b border-border bg-surface shadow-lg">
          <nav className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-4">
            {links.map((l) => (
              <Link key={l.href} href={l.href} className="rounded-lg px-3 py-3 text-base font-medium hover:bg-surface-2">
                {l.label}
              </Link>
            ))}
            <SignedOut>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Link href="/login" className={cn(buttonVariants({ variant: "outline" }))}>
                  {t("login")}
                </Link>
                <Link href="/signup" className={cn(buttonVariants({ variant: "primary" }))}>
                  {t("signup")}
                </Link>
              </div>
            </SignedOut>
            <SignedIn>
              <div className="mt-3 grid grid-cols-2 gap-3">
                <Link href="/profile" className={cn(buttonVariants({ variant: "outline" }))}>
                  {t("profile")}
                </Link>
                <Link href="/dashboard" className={cn(buttonVariants({ variant: "primary" }))}>
                  {t("dashboard")}
                </Link>
              </div>
            </SignedIn>
          </nav>
        </div>
      )}
    </div>
  );
}
