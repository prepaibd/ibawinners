"use client";
import { MailCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";

export function ForgotForm() {
  const t = useTranslations("auth.forgotPage");
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState(false);
  if (sent)
    return (
      <div className="w-full max-w-md text-center">
        <MailCheck className="mx-auto size-12 text-success" aria-hidden="true" />
        <h1 className="mt-4 text-2xl font-bold">{t("sentTitle")}</h1>
        <p className="mt-2 text-muted">{t("sentDesc", { email: sent })}</p>
        <Link href="/login" className="mt-6 inline-block font-semibold text-primary hover:underline">{t("back")}</Link>
      </div>
    );
  return (
    <form
      noValidate
      className="w-full max-w-md"
      onSubmit={(e) => {
        e.preventDefault();
        const email = String(new FormData(e.currentTarget).get("email") ?? "").trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setError(true);
        setSent(email); // POST /auth/forgot-password
      }}
    >
      <h1 className="text-3xl font-bold">{t("title")}</h1>
      <p className="mt-2 text-muted">{t("subtitle")}</p>
      <label htmlFor="fp-email" className="mb-1.5 mt-8 block text-sm font-semibold">{t("email")}</label>
      <input id="fp-email" name="email" type="email" autoComplete="email" aria-invalid={error} aria-describedby={error ? "fp-err" : undefined} className="h-12 w-full rounded-lg border border-border bg-surface px-3.5 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/25" />
      {error && <p id="fp-err" className="mt-1.5 text-sm text-error">{t("error")}</p>}
      <Button type="submit" size="lg" className="mt-5 w-full">{t("submit")}</Button>
      <p className="mt-6 text-center text-sm"><Link href="/login" className="font-semibold text-primary hover:underline">{t("back")}</Link></p>
    </form>
  );
}
