"use client";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { googleLoginUrl } from "@/lib/api/auth";

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5">
      <path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h6a5.1 5.1 0 0 1-2.2 3.4v2.8h3.6c2.1-2 3.2-4.8 3.2-8.2z" />
      <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.3 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.9A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7H2.1a11 11 0 0 0 0 10l3.7-2.9z" />
      <path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7l3.7 2.9C6.7 7.3 9.1 5.4 12 5.4z" />
    </svg>
  );
}

/** Google is the only sign-in method; login and signup differ in wording only. */
export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const [oauthError, setOauthError] = useState<string | null>(null);

  // The backend redirects failed Google sign-ins to /login?error=<code>.
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("error");
    if (code) setOauthError(code);
  }, []);

  // Server-side OAuth: the backend sets session cookies and redirects back to `next`.
  const google = () => {
    window.location.href = googleLoginUrl(`/${locale}/dashboard`);
  };

  return (
    <div className="w-full max-w-md">
      <h1 className="text-3xl font-bold">{t(`${mode}.title`)}</h1>
      <p className="mt-2 text-muted">{t(`${mode}.subtitle`)}</p>

      <Button variant="outline" size="lg" className="mt-8 w-full" onClick={google}>
        <GoogleIcon /> {t("google")}
      </Button>
      {oauthError && (
        <p role="alert" className="mt-4 rounded-lg bg-error/10 px-3 py-2 text-sm text-error">
          {t.has(`oauthErrors.${oauthError}`) ? t(`oauthErrors.${oauthError}`) : t("oauthErrors.generic")}
        </p>
      )}

      <p className="mt-6 text-center text-sm text-muted">
        {t(`${mode}.switchText`)}{" "}
        <Link href={mode === "login" ? "/signup" : "/login"} className="font-semibold text-primary hover:underline">
          {t(`${mode}.switchLink`)}
        </Link>
      </p>
      <p className="mt-4 text-center text-xs text-muted">
        {t.rich("terms", {
          terms: (chunks) => <Link href="/terms" className="underline hover:text-foreground">{chunks}</Link>,
          privacy: (chunks) => <Link href="/privacy" className="underline hover:text-foreground">{chunks}</Link>,
        })}
      </p>
    </div>
  );
}
