"use client";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  Loader2,
  Smartphone,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { Link } from "@/i18n/navigation";
import { BILLING_PLANS } from "@/components/site/plans";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { googleLoginUrl } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/http";
import { listMyPayments, submitPayment } from "@/lib/api/payments";
import { formatDate } from "@/lib/format";
import { useAppState, useHydrated } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import type {
  BillingPlan,
  PaymentConfigOut,
  PaymentMethod,
  PaymentRequestOut,
} from "@/types/api";

const inputCls =
  "h-11 w-full rounded-lg border border-border bg-surface px-3.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/25 disabled:bg-surface-2 disabled:text-muted";

function planLabel(plan: BillingPlan, t: ReturnType<typeof useTranslations>): string {
  return plan === "halfyear" ? t("plans.halfyearName") : t("plans.quarterlyName");
}

function methodLabel(method: PaymentMethod): string {
  return method === "bkash" ? "bKash" : "Nagad";
}

export function CheckoutView({
  initialPlan,
  config,
}: {
  initialPlan: BillingPlan;
  config: PaymentConfigOut | null;
}) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const hydrated = useHydrated();
  const user = useAppState((s) => s.user);

  const [selectedPlan, setSelectedPlan] = useState<BillingPlan>(initialPlan);
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod>(() => {
    const firstEnabled = config?.methods.find((m) => m.enabled);
    return firstEnabled?.method ?? "bkash";
  });
  const [amountBdt, setAmountBdt] = useState<string>(String(BILLING_PLANS[initialPlan].priceBdt));
  const [senderPhone, setSenderPhone] = useState("");
  const [transactionId, setTransactionId] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [myPayments, setMyPayments] = useState<PaymentRequestOut[] | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<PaymentRequestOut | null>(null);

  const planSpec = useMemo(() => {
    const fromConfig = config?.plans.find((p) => p.id === selectedPlan);
    const fallback = BILLING_PLANS[selectedPlan];
    return {
      id: selectedPlan,
      priceBdt: fromConfig?.priceBdt ?? fallback.priceBdt,
      durationDays: fromConfig?.durationDays ?? fallback.durationDays,
      durationMonths: fromConfig?.durationMonths ?? fallback.durationMonths,
    };
  }, [config, selectedPlan]);

  const methods = useMemo(() => {
    if (config?.methods.length) return config.methods;
    return [
      { method: "bkash" as const, label: "bKash", number: "", accountType: "Personal", enabled: false },
      { method: "nagad" as const, label: "Nagad", number: "", accountType: "Personal", enabled: false },
    ];
  }, [config]);

  const activeMethod = methods.find((m) => m.method === selectedMethod) ?? methods[0];

  useEffect(() => {
    setAmountBdt(String(planSpec.priceBdt));
  }, [planSpec.priceBdt]);

  useEffect(() => {
    if (!user) {
      setMyPayments(null);
      return;
    }
    let cancelled = false;
    listMyPayments()
      .then((rows) => {
        if (!cancelled) setMyPayments(rows);
      })
      .catch(() => {
        if (!cancelled) setMyPayments([]);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const pendingPayment = submitted ?? myPayments?.find((p) => p.status === "pending") ?? null;
  const lastRejected = !pendingPayment
    ? myPayments?.find((p) => p.status === "rejected") ?? null
    : null;

  const copyText = (key: string, value: string) => {
    if (!value) return;
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
  };

  const onSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMsg(null);
    const parsedAmount = Number.parseInt(amountBdt.trim(), 10);
    if (!Number.isFinite(parsedAmount) || parsedAmount < planSpec.priceBdt) {
      setErrorMsg(t("errors.amountTooLow", { amount: planSpec.priceBdt.toLocaleString() }));
      return;
    }
    setSubmitting(true);
    try {
      const created = await submitPayment({
        plan: selectedPlan,
        method: selectedMethod,
        amountBdt: parsedAmount,
        senderPhone: senderPhone.trim(),
        transactionId: transactionId.trim(),
      });
      setSubmitted(created);
      setMyPayments((prev) => [created, ...(prev ?? [])]);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "pending_payment_exists") {
          setErrorMsg(t("errors.pendingExists"));
        } else if (err.code === "duplicate_transaction_id") {
          setErrorMsg(t("errors.duplicateTrx"));
        } else if (err.code === "amount_too_low") {
          setErrorMsg(t("errors.amountTooLow", { amount: planSpec.priceBdt.toLocaleString() }));
        } else if (err.code === "payment_method_unavailable") {
          setErrorMsg(t("errors.methodUnavailable"));
        } else if (err.details && err.details.length > 0) {
          setErrorMsg(err.details[0].message);
        } else {
          setErrorMsg(err.message);
        }
      } else {
        setErrorMsg(t("errors.generic"));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Container className="py-10 sm:py-16">
      <div className="mx-auto max-w-4xl">
        <Link
          href="/pricing"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> {t("backToPricing")}
        </Link>

        <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold sm:text-3xl">{t("title")}</h1>
            <p className="mt-1.5 text-sm text-muted">{t("subtitle")}</p>
          </div>
          {user?.plan === "premium" && user.planRenewsAt && (
            <Badge tone="accent" className="px-3 py-1 text-xs">
              <Crown className="size-3.5" aria-hidden="true" />
              {t("activePremiumExtend", { date: formatDate(user.planRenewsAt) })}
            </Badge>
          )}
        </div>

        {/* Plan Selector */}
        <div className="mt-6 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label={t("choosePlan")}>
          {(["quarterly", "halfyear"] as const).map((planId) => {
            const p = BILLING_PLANS[planId];
            const selected = selectedPlan === planId;
            return (
              <button
                key={planId}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setSelectedPlan(planId)}
                className={cn(
                  "flex items-center justify-between rounded-xl border p-4 text-left transition-colors",
                  selected
                    ? "border-2 border-primary bg-primary-tint/40"
                    : "border-border bg-surface hover:bg-surface-2/60",
                )}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold">{planLabel(planId, t)}</span>
                    {planId === "halfyear" && <Badge tone="accent">{t("bestValue")}</Badge>}
                  </div>
                  <p className="mt-0.5 text-xs text-muted">
                    {t("daysAccess", { days: p.durationDays })}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-display text-2xl font-extrabold tabular">
                    ৳{p.priceBdt.toLocaleString()}
                  </p>
                  <p className="text-xs text-muted">{t("oneTime")}</p>
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-6 grid gap-6 lg:grid-cols-5">
          {/* Left: Send Money Instructions */}
          <Card className="p-5 sm:p-6 lg:col-span-2">
            <p className="text-xs font-bold uppercase tracking-wider text-primary">
              {t("step1Label")}
            </p>
            <h2 className="mt-1 text-lg font-bold">{t("step1Title")}</h2>

            <div className="mt-4 grid grid-cols-2 gap-2" role="tablist" aria-label={t("methodLabel")}>
              {methods.map((m) => {
                const active = selectedMethod === m.method;
                return (
                  <button
                    key={m.method}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedMethod(m.method)}
                    className={cn(
                      "flex h-11 items-center justify-center gap-2 rounded-lg border text-sm font-bold transition-colors",
                      active
                        ? "border-primary bg-primary-tint text-primary"
                        : "border-border bg-surface text-foreground hover:bg-surface-2",
                    )}
                  >
                    <Smartphone className="size-4" aria-hidden="true" />
                    {m.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 rounded-xl border border-border bg-surface-2/60 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-muted">
                  {activeMethod.label} ({activeMethod.accountType}) · Send Money
                </span>
              </div>

              {activeMethod.number ? (
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="font-mono text-xl font-bold tracking-wide text-foreground">
                    {activeMethod.number}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 px-2.5 text-xs"
                    onClick={() => copyText("number", activeMethod.number)}
                  >
                    {copiedKey === "number" ? (
                      <>
                        <Check className="size-3.5 text-success" /> {t("copied")}
                      </>
                    ) : (
                      <>
                        <Copy className="size-3.5" /> {t("copy")}
                      </>
                    )}
                  </Button>
                </div>
              ) : (
                <p className="mt-2 text-xs text-warning">{t("numberNotConfigured")}</p>
              )}

              <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
                <span className="text-xs text-muted">{t("amountToSend")}</span>
                <div className="flex items-center gap-2">
                  <span className="font-display text-lg font-extrabold tabular">
                    ৳{planSpec.priceBdt.toLocaleString()}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText("amount", String(planSpec.priceBdt))}
                    className="rounded px-1.5 py-0.5 text-xs font-medium text-primary hover:bg-primary-tint"
                  >
                    {copiedKey === "amount" ? t("copied") : t("copy")}
                  </button>
                </div>
              </div>
            </div>

            <ol className="mt-5 space-y-2.5 text-xs leading-relaxed text-muted">
              <li className="flex gap-2">
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-primary-tint font-bold text-primary">
                  1
                </span>
                <span>{t("howStep1", { method: activeMethod.label })}</span>
              </li>
              <li className="flex gap-2">
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-primary-tint font-bold text-primary">
                  2
                </span>
                <span>
                  {t("howStep2", {
                    amount: planSpec.priceBdt.toLocaleString(),
                    number: activeMethod.number || t("numberFallback"),
                  })}
                </span>
              </li>
              <li className="flex gap-2">
                <span className="grid size-5 shrink-0 place-items-center rounded-full bg-primary-tint font-bold text-primary">
                  3
                </span>
                <span>{t("howStep3")}</span>
              </li>
            </ol>
          </Card>

          {/* Right: Verification Form or Status */}
          <Card className="p-5 sm:p-6 lg:col-span-3">
            <p className="text-xs font-bold uppercase tracking-wider text-primary">
              {t("step2Label")}
            </p>
            <h2 className="mt-1 text-lg font-bold">{t("step2Title")}</h2>

            {!hydrated ? (
              <div className="mt-6 h-56 animate-pulse rounded-xl bg-surface-2" />
            ) : !user ? (
              <div className="mt-5 rounded-xl border border-border bg-surface-2/50 p-6 text-center">
                <p className="font-semibold">{t("signInTitle")}</p>
                <p className="mt-1.5 text-sm text-muted">{t("signInDesc")}</p>
                <Button
                  className="mt-5"
                  onClick={() => {
                    window.location.href = googleLoginUrl(`/${locale}/checkout/${selectedPlan}`);
                  }}
                >
                  {t("signInCta")}
                </Button>
              </div>
            ) : pendingPayment ? (
              <div className="mt-5 space-y-4">
                <div className="rounded-xl border border-success/30 bg-success-tint/50 p-5">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" />
                    <div>
                      <p className="font-bold text-foreground">{t("pending.title")}</p>
                      <p className="mt-1 text-sm text-muted">{t("pending.desc")}</p>
                    </div>
                  </div>
                </div>

                <dl className="grid gap-3 rounded-xl border border-border bg-surface-2/40 p-4 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-muted">{t("fields.plan")}</dt>
                    <dd className="font-semibold">{planLabel(pendingPayment.plan, t)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">{t("fields.method")}</dt>
                    <dd className="font-semibold">{methodLabel(pendingPayment.method)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">{t("fields.transactionId")}</dt>
                    <dd className="font-mono font-semibold">{pendingPayment.transactionId}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">{t("fields.amount")}</dt>
                    <dd className="font-semibold tabular">
                      ৳{pendingPayment.amountBdt.toLocaleString()}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">{t("fields.senderPhone")}</dt>
                    <dd className="font-mono font-semibold">{pendingPayment.senderPhone}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">{t("pending.status")}</dt>
                    <dd className="mt-0.5">
                      <Badge tone="accent">
                        <Clock className="size-3" aria-hidden="true" /> {t("pending.badge")}
                      </Badge>
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-wrap gap-3 pt-1">
                  <Link href="/profile" className={buttonVariants({ variant: "primary" })}>
                    {t("pending.viewProfile")}
                  </Link>
                  <Link href="/dashboard" className={buttonVariants({ variant: "outline" })}>
                    {t("pending.goDashboard")}
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={onSubmit} className="mt-5 space-y-4">
                {lastRejected && (
                  <div className="rounded-xl border border-error/30 bg-error-tint/50 p-3.5 text-sm">
                    <p className="font-semibold text-error">{t("rejectedBannerTitle")}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      {lastRejected.reviewNote
                        ? t("rejectedBannerNote", {
                            trx: lastRejected.transactionId,
                            note: lastRejected.reviewNote,
                          })
                        : t("rejectedBannerGeneric", { trx: lastRejected.transactionId })}
                    </p>
                  </div>
                )}

                <div>
                  <label htmlFor="pay-method" className="mb-1.5 block text-xs font-semibold text-muted">
                    {t("fields.method")}
                  </label>
                  <select
                    id="pay-method"
                    value={selectedMethod}
                    onChange={(e) => setSelectedMethod(e.target.value as PaymentMethod)}
                    className={inputCls}
                  >
                    <option value="bkash">bKash</option>
                    <option value="nagad">Nagad</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="pay-phone" className="mb-1.5 block text-xs font-semibold text-muted">
                    {t("fields.senderPhone")}
                  </label>
                  <input
                    id="pay-phone"
                    name="senderPhone"
                    type="tel"
                    inputMode="numeric"
                    required
                    placeholder="017XXXXXXXX"
                    value={senderPhone}
                    onChange={(e) => setSenderPhone(e.target.value)}
                    className={inputCls}
                  />
                  <p className="mt-1 text-xs text-muted">{t("fields.senderPhoneHint")}</p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="pay-trx" className="mb-1.5 block text-xs font-semibold text-muted">
                      {t("fields.transactionId")}
                    </label>
                    <input
                      id="pay-trx"
                      name="transactionId"
                      type="text"
                      required
                      placeholder="e.g. BKA7X92M1P"
                      value={transactionId}
                      onChange={(e) => setTransactionId(e.target.value)}
                      className={cn(inputCls, "font-mono uppercase")}
                    />
                  </div>
                  <div>
                    <label htmlFor="pay-amount" className="mb-1.5 block text-xs font-semibold text-muted">
                      {t("fields.amount")}
                    </label>
                    <input
                      id="pay-amount"
                      name="amountBdt"
                      type="number"
                      inputMode="numeric"
                      min={planSpec.priceBdt}
                      max={50000}
                      required
                      value={amountBdt}
                      onChange={(e) => setAmountBdt(e.target.value)}
                      className={cn(inputCls, "tabular")}
                    />
                  </div>
                </div>

                {errorMsg && (
                  <p
                    role="alert"
                    className="flex items-start gap-2 rounded-lg bg-error-tint px-3.5 py-2.5 text-sm text-error"
                  >
                    <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>{errorMsg}</span>
                  </p>
                )}

                <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                  {submitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      {t("submitting")}
                    </>
                  ) : (
                    t("submitCta")
                  )}
                </Button>

                <p className="text-center text-xs text-muted">
                  {t("verifyNote")}{" "}
                  <Link href="/terms" className="underline hover:text-foreground">
                    {t("termsLink")}
                  </Link>
                </p>
              </form>
            )}
          </Card>
        </div>
      </div>
    </Container>
  );
}
