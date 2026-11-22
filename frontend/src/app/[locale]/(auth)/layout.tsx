import { CheckCircle2 } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Logo } from "@/components/layout/logo";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { RedirectIfSignedIn } from "@/components/auth/redirect-if-signed-in";

export default async function AuthLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("auth.panel");
  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <RedirectIfSignedIn />
      <div className="flex flex-col px-4 py-6 sm:px-8">
        <div className="flex items-center justify-between">
          <Logo />
          <ThemeToggle />
        </div>
        <main id="main" className="flex flex-1 items-center justify-center py-10">
          {children}
        </main>
      </div>
      <div className="relative hidden overflow-hidden bg-primary p-12 text-primary-foreground lg:flex lg:flex-col lg:justify-center dark:bg-primary-tint dark:text-foreground">
        <div aria-hidden="true" className="absolute -right-24 -top-24 size-96 rounded-full bg-accent/25 blur-3xl" />
        <h2 className="relative max-w-md text-4xl font-bold leading-tight">{t("title")}</h2>
        <ul className="relative mt-8 space-y-4">
          {(["p1", "p2", "p3"] as const).map((k) => (
            <li key={k} className="flex items-start gap-3 text-lg">
              <CheckCircle2 className="mt-0.5 size-6 shrink-0 text-accent" aria-hidden="true" />
              {t(k)}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
