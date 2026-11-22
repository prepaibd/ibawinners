import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CheckoutView } from "@/components/site/checkout-view";
import { PLANS, type PlanId } from "@/components/site/plans";
import { Container } from "@/components/ui/container";
import { routing } from "@/i18n/routing";

export const dynamicParams = false;

export function generateStaticParams() {
  return routing.locales.flatMap((locale) => Object.keys(PLANS).map((plan) => ({ locale, plan })));
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("checkout");
  return { title: t("title"), robots: { index: false } };
}

export default async function CheckoutPage({ params }: { params: Promise<{ locale: string; plan: string }> }) {
  const { locale, plan } = await params;
  setRequestLocale(locale);
  if (!(plan in PLANS)) notFound();
  return (
    <Container className="py-10 sm:py-16">
      <CheckoutView plan={plan as PlanId} />
    </Container>
  );
}
