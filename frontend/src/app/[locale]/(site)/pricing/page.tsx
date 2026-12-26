import type { Metadata } from "next";
import { Check, Minus } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { SectionHeading } from "@/components/landing/section-heading";
import { Faq } from "@/components/landing/faq";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { cn } from "@/lib/utils";
import { PAYMENTS_ENABLED } from "@/components/site/plans";
import { SignedIn, SignedOut } from "@/components/auth/auth-gate";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pricingPage");
  return { title: t("metaTitle") };
}

export default async function PricingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("pricingPage");
  const tn = await getTranslations("nav");
  const tc = await getTranslations("common");
  const plans = [
    { key: "free", href: "/signup", highlight: false },
    { key: "quarterly", href: "/checkout/quarterly", highlight: false },
    { key: "halfyear", href: "/checkout/halfyear", highlight: true },
  ] as const;
  const rows = ["r1", "r2", "r3", "r4", "r5", "r6"] as const;
  const freeHas: Record<(typeof rows)[number], boolean | string> = {
    r1: t("rows.r1free"),
    r2: t("rows.r2free"),
    r3: true,
    r4: t("rows.r4free"),
    r5: true,
    r6: t("rows.r6free"),
  };
  const premiumHas: Record<(typeof rows)[number], boolean | string> = {
    r1: t("rows.r1premium"),
    r2: t("rows.r2premium"),
    r3: true,
    r4: t("rows.r4premium"),
    r5: true,
    r6: t("rows.r6premium"),
  };

  return (
    <>
      <Container className="py-14 sm:py-20">
        <SectionHeading title={t("title")} subtitle={t("subtitle")} />
        <div className="mx-auto mt-10 grid max-w-5xl gap-5 lg:grid-cols-3">
          {plans.map(({ key, href, highlight }) => (
            <Card key={key} className={cn("relative flex flex-col p-6", highlight && "border-2 border-primary")}>
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold">{t(`${key}.name`)}</h2>
                {highlight && <Badge tone="accent">{t("best")}</Badge>}
              </div>
              <p className="mt-4">
                <span className="font-display text-4xl font-extrabold tabular">{t(`${key}.price`)}</span>
                <span className="ml-1.5 text-muted">{t(`${key}.period`)}</span>
              </p>
              <p className="mt-1 min-h-5 text-sm font-medium text-secondary">{t(`${key}.note`)}</p>
              <ul className="mt-6 flex-1 space-y-2.5 text-sm">
                {(["f1", "f2", "f3"] as const).map((f) => (
                  <li key={f} className="flex gap-2"><Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />{t(`${key}.${f}`)}</li>
                ))}
              </ul>
              {key === "free" ? (
                <>
                  <SignedOut>
                    <Link href={href} className={buttonVariants({ variant: "outline", size: "lg", className: "mt-6" })}>
                      {t(`${key}.cta`)}
                    </Link>
                  </SignedOut>
                  <SignedIn plan="free">
                    <span aria-disabled="true" className={buttonVariants({ variant: "outline", size: "lg", className: "pointer-events-none mt-6 opacity-70" })}>
                      {tn("currentPlan")}
                    </span>
                  </SignedIn>
                  <SignedIn plan="premium">
                    <Link href="/dashboard" className={buttonVariants({ variant: "outline", size: "lg", className: "mt-6" })}>
                      {tn("goDashboard")}
                    </Link>
                  </SignedIn>
                </>
              ) : !PAYMENTS_ENABLED ? (
                <span aria-disabled="true" className={buttonVariants({ variant: "outline", size: "lg", className: "pointer-events-none mt-6 opacity-70" })}>
                  {tc("comingSoon")}
                </span>
              ) : (
                <Link href={href} className={buttonVariants({ variant: highlight ? "primary" : "outline", size: "lg", className: "mt-6" })}>
                  {t(`${key}.cta`)}
                </Link>
              )}
            </Card>
          ))}
        </div>
        <p className="mt-6 text-center text-sm text-muted">{t("payNote")}</p>

        <Card className="mx-auto mt-14 max-w-4xl overflow-x-auto p-2 sm:p-4">
          <table className="w-full min-w-[480px] text-sm">
            <caption className="p-3 text-left text-lg font-bold">{t("compare")}</caption>
            <thead>
              <tr className="border-b border-border text-left">
                <th className="p-3 font-medium text-muted">{t("feature")}</th>
                <th className="p-3 text-center font-semibold">{t("free.name")}</th>
                <th className="p-3 text-center font-semibold">{t("premium")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => {
                const f = freeHas[r];
                const p = premiumHas[r];
                return (
                  <tr key={r}>
                    <td className="p-3">{t(`rows.${r}`)}</td>
                    <td className="p-3 text-center">
                      {typeof f === "string" ? <span className="text-muted">{f}</span> : f ? <Check className="mx-auto size-4 text-success" aria-label={t("yes")} /> : <Minus className="mx-auto size-4 text-muted" aria-label={t("no")} />}
                    </td>
                    <td className="p-3 text-center">
                      {typeof p === "string" ? <span className="font-medium text-foreground">{p}</span> : p ? <Check className="mx-auto size-4 text-success" aria-label={t("yes")} /> : <Minus className="mx-auto size-4 text-muted" aria-label={t("no")} />}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      </Container>
      <Faq />
    </>
  );
}
