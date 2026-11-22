"use client";
import { CheckCircle2, Crown, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { formatDate } from "@/lib/format";
import { actions, useAppState, useHydrated } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import { PLANS, type PlanId } from "./plans";

const METHODS = [
  { id: "bkash", name: "bKash", color: "#e2136e" },
  { id: "nagad", name: "Nagad", color: "#ec1c24" },
] as const;

export function CheckoutView({ plan }: { plan: PlanId }) {
  const t = useTranslations("checkout");
  const tp = useTranslations("pricingPage");
  const hydrated = useHydrated();
  const user = useAppState((s) => s.user);
  const [method, setMethod] = useState<(typeof METHODS)[number]["id"]>("bkash");
  const [confirm, setConfirm] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const p = PLANS[plan];
  const m = METHODS.find((x) => x.id === method)!;
  const price = `৳${p.price.toLocaleString("en-US")}`;

  if (!hydrated) return <div className="h-80 animate-pulse rounded-xl bg-surface-2" />;
  if (done)
    return (
      <Card className="mx-auto max-w-lg p-8 text-center">
        <CheckCircle2 className="mx-auto size-12 text-success" aria-hidden="true" />
        <h1 className="mt-4 text-2xl font-bold">{t("success.title")}</h1>
        <p className="mt-2 text-muted">{t("success.desc", { date: done })}</p>
        <Link href="/dashboard" className={buttonVariants({ className: "mt-6" })}>{t("success.cta")}</Link>
      </Card>
    );
  if (!user)
    return (
      <Card className="mx-auto max-w-lg p-8 text-center">
        <h1 className="text-2xl font-bold">{t("signIn.title")}</h1>
        <p className="mt-2 text-muted">{t("signIn.desc")}</p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/login" className={buttonVariants({ variant: "outline" })}>{t("signIn.login")}</Link>
          <Link href="/signup" className={buttonVariants()}>{t("signIn.signup")}</Link>
        </div>
      </Card>
    );

  const pay = () => {
    const renews = new Date();
    renews.setMonth(renews.getMonth() + p.months);
    actions.updateUser({ plan: "premium", planRenewsAt: renews.toISOString() });
    setConfirm(false);
    setDone(formatDate(renews.toISOString()));
  };

  return (
    <div className="mx-auto grid max-w-4xl gap-6 lg:grid-cols-[1.3fr_1fr]">
      <Card className="p-6">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <fieldset className="mt-6">
          <legend className="mb-3 text-sm font-semibold">{t("method")}</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {METHODS.map((x) => (
              <label
                key={x.id}
                className={cn(
                  "flex h-16 cursor-pointer items-center gap-3 rounded-xl border px-4 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                  method === x.id ? "border-primary bg-primary-tint" : "border-border hover:bg-surface-2",
                )}
              >
                <input type="radio" name="method" value={x.id} checked={method === x.id} onChange={() => setMethod(x.id)} className="sr-only" />
                <span className="grid size-9 place-items-center rounded-lg text-sm font-extrabold text-white" style={{ background: x.color }} aria-hidden="true">{x.name[0]}</span>
                <span className="font-semibold">{x.name}</span>
                {method === x.id && <CheckCircle2 className="ml-auto size-5 text-primary" aria-hidden="true" />}
              </label>
            ))}
          </div>
        </fieldset>
        <p className="mt-5 flex gap-2 text-sm text-muted"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" />{t("secure", { method: m.name })}</p>
        <Button size="lg" className="mt-6 w-full" onClick={() => setConfirm(true)}>{t("pay", { price, method: m.name })}</Button>
      </Card>

      <Card className="h-fit p-6">
        <h2 className="text-lg font-bold">{t("summary")}</h2>
        <div className="mt-4 flex items-start gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-accent-tint text-warning"><Crown className="size-5" aria-hidden="true" /></span>
          <div>
            <p className="font-semibold">{tp(`${plan}.name`)}</p>
            <p className="text-sm text-muted">{tp(`${plan}.period`)}</p>
          </div>
        </div>
        <dl className="mt-5 space-y-2 border-t border-border pt-4 text-sm">
          <div className="flex justify-between"><dt className="text-muted">{t("subtotal")}</dt><dd className="tabular">{price}</dd></div>
          <div className="flex justify-between text-base font-bold"><dt>{t("total")}</dt><dd className="tabular">{price}</dd></div>
        </dl>
        <Link href="/pricing" className="mt-4 inline-block text-sm font-medium text-primary hover:underline">{t("changePlan")}</Link>
      </Card>

      <Dialog open={confirm} onClose={() => setConfirm(false)} title={t("demo.title")} description={t("demo.desc", { method: m.name })}>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={() => setConfirm(false)}>{t("demo.cancel")}</Button>
          <Button onClick={pay}>{t("demo.confirm")}</Button>
        </div>
      </Dialog>
    </div>
  );
}
