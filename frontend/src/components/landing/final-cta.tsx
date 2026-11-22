import { ArrowRight } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { SignedIn, SignedOut } from "@/components/auth/auth-gate";

export async function FinalCta() {
  const t = await getTranslations("landing.cta");
  const tn = await getTranslations("nav");
  return (
    <section className="py-16 sm:py-24">
      <Container>
        <div className="relative overflow-hidden rounded-2xl bg-primary px-6 py-12 text-center text-primary-foreground sm:px-12 sm:py-16 dark:border dark:border-border dark:bg-primary-tint dark:text-foreground">
          <div aria-hidden="true" className="absolute -right-16 -top-16 size-56 rounded-full bg-accent/30 blur-2xl" />
          <h2 className="relative text-3xl font-bold sm:text-4xl">{t("title")}</h2>
          <p className="relative mx-auto mt-3 max-w-xl text-lg opacity-90">{t("subtitle")}</p>
          <SignedOut>
            <Link href="/signup" className={buttonVariants({ variant: "accent", size: "lg", className: "relative mt-8" })}>
              {t("button")} <ArrowRight />
            </Link>
          </SignedOut>
          <SignedIn>
            <Link href="/dashboard" className={buttonVariants({ variant: "accent", size: "lg", className: "relative mt-8" })}>
              {tn("goDashboard")} <ArrowRight />
            </Link>
          </SignedIn>
        </div>
      </Container>
    </section>
  );
}
