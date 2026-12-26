import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { CheckoutView } from "@/components/site/checkout-view";
import { isBillingPlan } from "@/components/site/plans";
import { getPaymentConfig } from "@/lib/api/payments";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("checkout");
  return { title: t("metaTitle") };
}

export default async function CheckoutPage({
  params,
}: {
  params: Promise<{ locale: string; plan: string }>;
}) {
  const { locale, plan } = await params;
  setRequestLocale(locale);

  if (!isBillingPlan(plan)) {
    redirect({ href: "/pricing", locale });
  }

  const config = await getPaymentConfig().catch(() => null);
  return <CheckoutView initialPlan={plan as "quarterly" | "halfyear"} config={config} />;
}
