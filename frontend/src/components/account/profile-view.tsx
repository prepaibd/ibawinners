"use client";
import { Check, Clock, Crown, LogOut, Monitor, Moon, Shield, Sliders, Sun, UserRound, XCircle } from "lucide-react";
import { useTheme } from "next-themes";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { AppWorkspaceShell } from "@/components/app/app-workspace-shell";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { googleLoginUrl, serverDeleteAccount } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/http";
import { listMyPayments } from "@/lib/api/payments";
import { formatDate } from "@/lib/format";
import { useNav } from "@/lib/nav";
import { actions, useAppState, useHydrated } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import type { PaymentRequestOut, Program } from "@/types/api";

const inputCls =
  "h-11 w-full rounded-lg border border-border bg-surface px-3.5 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/25 disabled:bg-surface-2 disabled:text-muted";

export function ProfileView() {
  const t = useTranslations("profile");
  const hydrated = useHydrated();
  const user = useAppState((s) => s.user);
  const { theme, setTheme } = useTheme();
  const nav = useNav();
  const [savedMsg, setSavedMsg] = useState(false);
  const locale = useLocale();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<"reauth" | "failed" | null>(null);
  const [mounted, setMounted] = useState(false);
  const [payments, setPayments] = useState<PaymentRequestOut[]>([]);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!user) {
      setPayments([]);
      return;
    }
    let cancelled = false;
    listMyPayments()
      .then((rows) => {
        if (!cancelled) setPayments(rows);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user]);

  const latestPayment = payments[0] ?? null;

  const sidebarContent = (
    <div className="space-y-1">
      <p className="px-1.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-muted">
        Sections
      </p>
      {(
        [
          { href: "#profile-details", label: t("details"), Icon: UserRound },
          { href: "#profile-plan", label: t("plan"), Icon: Crown },
          { href: "#profile-preferences", label: t("preferences"), Icon: Sliders },
          { href: "#profile-account", label: t("account"), Icon: Shield },
        ] as const
      ).map(({ href, label, Icon }) => (
        <a
          key={href}
          href={href}
          className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-semibold text-foreground transition-colors hover:bg-surface-2"
        >
          <Icon className="size-3.5 text-muted" aria-hidden="true" />
          <span>{label}</span>
        </a>
      ))}
    </div>
  );

  const onSave = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!user) return;
    const fd = new FormData(e.currentTarget);
    actions.updateUser({
      name: String(fd.get("name") || user.name).trim(),
      program: (fd.get("program") as Program) || user.program,
      targetDate: String(fd.get("targetDate") || "") || undefined,
    });
    setSavedMsg(true);
    setTimeout(() => setSavedMsg(false), 2500);
  };

  const closeDelete = useCallback(() => {
    setConfirmDelete(false);
    setDeleteError(null);
  }, []);

  const onDelete = async () => {
    setDeleting(true);
    setDeleteError(null);
    try {
      await serverDeleteAccount();
      actions.setUser(null);
      nav("/");
    } catch (err) {
      setDeleteError(err instanceof ApiError && err.code === "reauth_required" ? "reauth" : "failed");
    } finally {
      setDeleting(false);
    }
  };

  let mainContent: React.ReactNode;
  if (!hydrated) {
    mainContent = <div className="h-96 animate-pulse rounded-xl bg-surface-2" />;
  } else if (!user) {
    mainContent = (
      <Card className="mx-auto max-w-lg p-8 text-center">
        <h2 className="text-xl font-bold">{t("signedOut.title")}</h2>
        <p className="mt-2 text-muted">{t("signedOut.desc")}</p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/login" className={buttonVariants({ variant: "outline" })}>
            {t("signedOut.login")}
          </Link>
          <Link href="/signup" className={buttonVariants()}>
            {t("signedOut.signup")}
          </Link>
        </div>
      </Card>
    );
  } else {
    mainContent = (
      <div className="max-w-2xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">{t("title")}</h1>
          <p className="mt-1 text-sm text-muted">{t("subtitle")}</p>
        </div>

        <Card id="profile-details" className="scroll-mt-24 p-5 sm:p-6">
          <h2 className="text-base font-bold">{t("details")}</h2>
          <form onSubmit={onSave} className="mt-4 space-y-4">
            <div>
              <label htmlFor="p-name" className="mb-1.5 block text-xs font-semibold text-muted">
                {t("name")}
              </label>
              <input
                id="p-name"
                name="name"
                defaultValue={user.name}
                autoComplete="name"
                className={inputCls}
              />
            </div>
            <div>
              <label htmlFor="p-email" className="mb-1.5 block text-xs font-semibold text-muted">
                {t("email")}
              </label>
              <input id="p-email" defaultValue={user.email} disabled className={inputCls} />
              <p className="mt-1 text-xs text-muted">
                {user.authProvider === "google" ? t("googleAccount") : t("emailFixed")}
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="p-program"
                  className="mb-1.5 block text-xs font-semibold text-muted"
                >
                  {t("program")}
                </label>
                <select
                  id="p-program"
                  name="program"
                  defaultValue={user.program}
                  className={inputCls}
                >
                  <option value="bba">BBA</option>
                  <option value="mba">MBA</option>
                </select>
              </div>
              <div>
                <label htmlFor="p-date" className="mb-1.5 block text-xs font-semibold text-muted">
                  {t("targetDate")}
                </label>
                <input
                  id="p-date"
                  name="targetDate"
                  type="date"
                  defaultValue={user.targetDate ?? ""}
                  className={inputCls}
                />
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Button type="submit" size="sm">
                {t("save")}
              </Button>
              {savedMsg && (
                <span role="status" className="inline-flex items-center gap-1 text-sm text-success">
                  <Check className="size-4" />
                  {t("savedMsg")}
                </span>
              )}
            </div>
          </form>
        </Card>

        <Card id="profile-plan" className="scroll-mt-24 p-5 sm:p-6">
          <h2 className="text-base font-bold">{t("plan")}</h2>
          {user.plan === "premium" ? (
            <div className="mt-3 space-y-2">
              <Badge tone="accent">
                <Crown className="size-3" />
                {t("premium")}
              </Badge>
              {user.planRenewsAt && (
                <p className="text-sm text-muted">
                  {t("renews", { date: formatDate(user.planRenewsAt) })}
                </p>
              )}
              {latestPayment?.status === "pending" && (
                <div className="mt-3 rounded-lg border border-accent/30 bg-accent-tint/50 p-3 text-xs">
                  <p className="flex items-center gap-1.5 font-semibold text-foreground">
                    <Clock className="size-3.5 text-warning" aria-hidden="true" />
                    {t("paymentPending", {
                      method: latestPayment.method === "bkash" ? "bKash" : "Nagad",
                      trx: latestPayment.transactionId,
                    })}
                  </p>
                </div>
              )}
              <Link
                href="/pricing"
                className={buttonVariants({ variant: "outline", size: "sm", className: "mt-2" })}
              >
                {t("extendPlan")}
              </Link>
            </div>
          ) : (
            <div className="mt-3 space-y-3">
              <Badge tone="neutral">{t("free")}</Badge>
              {latestPayment?.status === "pending" ? (
                <div className="rounded-lg border border-accent/30 bg-accent-tint/50 p-3.5 text-sm">
                  <p className="flex items-center gap-1.5 font-semibold text-foreground">
                    <Clock className="size-4 text-warning" aria-hidden="true" />
                    {t("paymentPendingTitle")}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {t("paymentPending", {
                      method: latestPayment.method === "bkash" ? "bKash" : "Nagad",
                      trx: latestPayment.transactionId,
                    })}
                  </p>
                </div>
              ) : (
                <>
                  {latestPayment?.status === "rejected" && (
                    <div className="rounded-lg border border-error/30 bg-error-tint/50 p-3.5 text-sm">
                      <p className="flex items-center gap-1.5 font-semibold text-error">
                        <XCircle className="size-4" aria-hidden="true" />
                        {t("paymentRejectedTitle")}
                      </p>
                      <p className="mt-1 text-xs text-muted">
                        {latestPayment.reviewNote
                          ? t("paymentRejectedNote", {
                              trx: latestPayment.transactionId,
                              note: latestPayment.reviewNote,
                            })
                          : t("paymentRejectedGeneric", { trx: latestPayment.transactionId })}
                      </p>
                    </div>
                  )}
                  <p className="text-sm text-muted">{t("upgradeHint")}</p>
                  <Link
                    href="/pricing"
                    className={buttonVariants({ variant: "accent", size: "sm" })}
                  >
                    <Crown /> {t("upgrade")}
                  </Link>
                </>
              )}
            </div>
          )}
        </Card>

        <Card id="profile-preferences" className="scroll-mt-24 p-5 sm:p-6">
          <h2 className="text-base font-bold">{t("preferences")}</h2>
          <fieldset className="mt-4">
            <legend className="mb-2 text-xs font-semibold text-muted">{t("theme")}</legend>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ["light", Sun],
                  ["dark", Moon],
                  ["system", Monitor],
                ] as const
              ).map(([k, Icon]) => (
                <label
                  key={k}
                  className={cn(
                    "flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                    mounted && theme === k
                      ? "border-primary bg-primary-tint text-primary"
                      : "border-border",
                  )}
                >
                  <input
                    type="radio"
                    name="theme"
                    value={k}
                    checked={mounted && theme === k}
                    onChange={() => setTheme(k)}
                    className="sr-only"
                  />
                  <Icon className="size-4" aria-hidden="true" /> {t(`themes.${k}`)}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="mt-4">
            <label htmlFor="p-lang" className="mb-2 block text-xs font-semibold text-muted">
              {t("language")}
            </label>
            <select id="p-lang" className={inputCls} defaultValue="en">
              <option value="en">English</option>
              <option value="bn" disabled>
                বাংলা ({t("comingSoon")})
              </option>
            </select>
          </div>
        </Card>

        <Card id="profile-account" className="scroll-mt-24 p-5 sm:p-6">
          <h2 className="text-base font-bold">{t("account")}</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                actions.signOut();
                nav("/");
              }}
            >
              <LogOut /> {t("logout")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-error"
              onClick={() => setConfirmDelete(true)}
            >
              {t("delete")}
            </Button>
          </div>
        </Card>

        <Dialog
          open={confirmDelete}
          onClose={closeDelete}
          title={t("deleteTitle")}
          description={t("deleteDesc")}
        >
          {deleteError && (
            <p role="alert" className="mt-4 rounded-lg bg-error/10 px-3 py-2 text-sm text-error">
              {t(`deleteErrors.${deleteError}`)}
            </p>
          )}
          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={closeDelete}>
              {t("cancel")}
            </Button>
            {deleteError === "reauth" ? (
              <Button
                key="sign-in"
                onClick={() => {
                  window.location.href = googleLoginUrl(`/${locale}/profile`);
                }}
              >
                {t("signInAgain")}
              </Button>
            ) : (
              <Button
                key="delete"
                className="bg-error text-white hover:bg-error/90 dark:text-background"
                disabled={deleting}
                onClick={onDelete}
              >
                {t("deleteConfirm")}
              </Button>
            )}
          </div>
        </Dialog>
      </div>
    );
  }

  return (
    <AppWorkspaceShell
      sidebarTitle="Account Settings"
      collapsedLabel="Settings"
      sidebar={sidebarContent}
    >
      {mainContent}
    </AppWorkspaceShell>
  );
}
