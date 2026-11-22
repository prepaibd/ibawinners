import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";
import { Logo } from "@/components/layout/logo";

export default function NotFound() {
  const t = useTranslations("notFound");
  return (
    <main id="main" className="flex min-h-dvh flex-col items-center justify-center px-4 text-center">
      <Logo />
      <p className="mt-10 font-display text-6xl font-extrabold text-primary">404</p>
      <h1 className="mt-3 text-2xl font-bold">{t("title")}</h1>
      <p className="mt-2 max-w-md text-muted">{t("desc")}</p>
      <Link href="/" className={buttonVariants({ className: "mt-6" })}>{t("back")}</Link>
    </main>
  );
}
