import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { SignedIn, SignedOut } from "@/components/auth/auth-gate";
import { AdminLink } from "@/components/app/admin-link";
import { UserMenu } from "@/components/app/user-menu";
import { Logo } from "./logo";
import { MobileMenu } from "./mobile-menu";
import { ThemeToggle } from "./theme-toggle";

export async function SiteHeader() {
  const t = await getTranslations("nav");
  const links = [
    { href: "/papers", label: t("pastPapers") },
    { href: "/study", label: t("study") },
    { href: "/practice", label: t("practice") },
    { href: "/pricing", label: t("pricing") },
  ];
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <Container className="flex h-16 items-center justify-between gap-4">
        <Logo />
        <nav aria-label={t("main")} className="hidden items-center gap-1 lg:flex">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-lg px-3 py-2 text-sm font-medium text-muted hover:bg-surface-2 hover:text-foreground">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <SignedOut>
            <Link href="/login" className={buttonVariants({ variant: "ghost", className: "hidden md:inline-flex" })}>
              {t("login")}
            </Link>
            <Link href="/signup" className={buttonVariants({ variant: "primary", className: "hidden md:inline-flex" })}>
              {t("signup")}
            </Link>
          </SignedOut>
          <SignedIn>
            <AdminLink className="mr-1" />
            <Link href="/dashboard" className={buttonVariants({ variant: "primary", size: "sm", className: "hidden md:inline-flex" })}>
              {t("dashboard")}
            </Link>
            <span className="hidden md:block">
              <UserMenu />
            </span>
          </SignedIn>
          <MobileMenu links={links} />
        </div>
      </Container>
    </header>
  );
}
