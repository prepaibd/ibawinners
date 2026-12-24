import { Check } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { cn } from "@/lib/utils";
import { PAYMENTS_ENABLED } from "@/components/site/plans";
import { SignedIn, SignedOut } from "@/components/auth/auth-gate";
import { SectionHeading } from "./section-heading";

export async function PricingPreview() {
  const t = await getTranslations("landing.pricing");
  const tn = await getTranslations("nav");
  const plans = [
    { key: "free" as const, href: "/signup", highlight: false },
    { key: "premium" as const, href: "/pricing", highlight: true },
  ];
  return (
    <section aria-labelledby="pricing" className="py-16 sm:py-24">
      <Container>
        <SectionHeading id="pricing" title={t("title")} subtitle={t("subtitle")} />
        <div className="mx-auto mt-10 grid max-w-4xl gap-5 md:grid-cols-2">
          {plans.map(({ key, href, highlight }) => (
            <Card key={key} className={cn("relative flex flex-col p-6 sm:p-8", highlight && "border-2 border-primary")}>
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-bold">{t(`${key}.name`)}</h3>
                {highlight && <Badge tone="accent">{t("premium.badge")}</Badge>}
              </div>
              <p className="mt-4">
                <span className="font-display text-4xl font-extrabold tabular">{t(`${key}.price`)}</span>
                <span className="ml-1.5 text-muted">{t(`${key}.period`)}</span>
              </p>
              {key === "premium" && <p className="mt-1 text-sm font-medium text-secondary">{t("premium.alt")}</p>}
              <ul className="mt-6 flex-1 space-y-3">
                {(["f1", "f2", "f3", "f4"] as const).map((f) => (
                  <li key={f} className="flex gap-2.5 text-sm">
                    <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />
                    {t(`${key}.${f}`)}
                  </li>
                ))}
              </ul>
              {key === "free" ? (
                <>
                  <SignedOut>
                    <Link href={href} className={buttonVariants({ variant: "outline", size: "lg", className: "mt-8" })}>
                      {t(`${key}.cta`)}
                    </Link>
                  </SignedOut>
                  <SignedIn plan="free">
                    <span aria-disabled="true" className={buttonVariants({ variant: "outline", size: "lg", className: "pointer-events-none mt-8 opacity-70" })}>
                      {tn("currentPlan")}
                    </span>
                  </SignedIn>
                  <SignedIn plan="premium">
                    <Link href="/dashboard" className={buttonVariants({ variant: "outline", size: "lg", className: "mt-8" })}>
                      {tn("goDashboard")}
                    </Link>
                  </SignedIn>
                </>
              ) : (
                <Link href={href} className={buttonVariants({ variant: highlight ? "primary" : "outline", size: "lg", className: "mt-8" })}>
                  {t(PAYMENTS_ENABLED ? "premium.cta" : "premium.see")}
                </Link>
              )}
            </Card>
          ))}
        </div>
        <p className="mt-6 text-center text-sm text-muted">{t("payWith")}</p>
      </Container>
    </section>
  );
}
