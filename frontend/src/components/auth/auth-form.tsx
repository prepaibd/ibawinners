"use client";
import { Eye, EyeOff } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { USE_REAL_AUTH, googleLoginUrl } from "@/lib/api/auth";
import { actions } from "@/lib/store/app-store";
import { useNav } from "@/lib/nav";
import type { Program } from "@/types/content";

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

type Errors = Partial<Record<"name" | "email" | "password", string>>;

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const t = useTranslations("auth");
  const nav = useNav();
  const id = useId();
  const [showPw, setShowPw] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [program, setProgram] = useState<Program>("mba");
  const [busy, setBusy] = useState(false);
  const locale = useLocale();
  const [oauthError, setOauthError] = useState<string | null>(null);

  // The backend redirects failed Google sign-ins to /login?error=<code>.
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("error");
    if (code) setOauthError(code);
  }, []);

  const finish = () => nav("/dashboard");

  const onSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const name = String(fd.get("name") ?? "").trim();
    const email = String(fd.get("email") ?? "").trim();
    const password = String(fd.get("password") ?? "");
    const next: Errors = {};
    if (mode === "signup" && name.length < 2) next.name = t("errors.name");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.email = t("errors.email");
    if (password.length < 8) next.password = t("errors.password");
    setErrors(next);
    if (Object.keys(next).length) {
      document.getElementById(`${id}-${Object.keys(next)[0]}`)?.focus();
      return;
    }
    setBusy(true);
    // Mock auth: POST /auth/login or /auth/signup in the real app.
    actions.signIn({ name: name || email.split("@")[0].replace(/[._]/g, " "), email, authProvider: "password", program });
    finish();
  };

  const google = () => {
    if (USE_REAL_AUTH) {
      // Server-side OAuth: the backend sets session cookies and redirects back to `next`.
      window.location.href = googleLoginUrl(`/${locale}/dashboard`);
      return;
    }
    // Real app: redirect to GET /auth/google (OAuth). Mocked with a sample account.
    actions.signIn({ name: "Nusrat Jahan", email: "nusrat.jahan@gmail.com", authProvider: "google", program });
    finish();
  };

  const field = (name: keyof Errors, label: string, input: React.ReactNode) => (
    <div>
      <label htmlFor={`${id}-${name}`} className="mb-1.5 block text-sm font-semibold">
        {label}
      </label>
      {input}
      {errors[name] && (
        <p id={`${id}-${name}-err`} className="mt-1.5 text-sm text-error">
          {errors[name]}
        </p>
      )}
    </div>
  );
  const inputCls = "h-12 w-full rounded-lg border border-border bg-surface px-3.5 text-base outline-none focus:border-primary focus:ring-2 focus:ring-primary/25 aria-[invalid=true]:border-error";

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
      {!USE_REAL_AUTH && (
        <div className="my-6 flex items-center gap-3 text-xs font-medium uppercase text-muted">
          <span className="h-px flex-1 bg-border" />
          {t("or")}
          <span className="h-px flex-1 bg-border" />
        </div>
      )}

      {/* Email/password is deferred on the backend; hidden while real auth is on. */}
      <form hidden={USE_REAL_AUTH} noValidate onSubmit={onSubmit} className="space-y-4">
        {mode === "signup" &&
          field(
            "name",
            t("name"),
            <input id={`${id}-name`} name="name" autoComplete="name" className={inputCls} aria-invalid={!!errors.name} aria-describedby={errors.name ? `${id}-name-err` : undefined} />,
          )}
        {field(
          "email",
          t("email"),
          <input id={`${id}-email`} name="email" type="email" autoComplete="email" inputMode="email" className={inputCls} aria-invalid={!!errors.email} aria-describedby={errors.email ? `${id}-email-err` : undefined} />,
        )}
        {field(
          "password",
          t("password"),
          <div className="relative">
            <input
              id={`${id}-password`}
              name="password"
              type={showPw ? "text" : "password"}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              className={`${inputCls} pr-12`}
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? `${id}-password-err` : undefined}
            />
            <button
              type="button"
              onClick={() => setShowPw((s) => !s)}
              aria-label={showPw ? t("hidePassword") : t("showPassword")}
              className="absolute right-1 top-1 grid size-10 place-items-center rounded-md text-muted hover:text-foreground"
            >
              {showPw ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
            </button>
          </div>,
        )}
        {mode === "signup" && (
          <fieldset>
            <legend className="mb-1.5 text-sm font-semibold">{t("program")}</legend>
            <div className="grid grid-cols-2 gap-3">
              {(["bba", "mba"] as const).map((p) => (
                <label key={p} className="flex h-12 cursor-pointer items-center justify-center rounded-lg border border-border text-sm font-semibold has-[:checked]:border-primary has-[:checked]:bg-primary-tint has-[:checked]:text-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
                  <input type="radio" name="program" value={p} checked={program === p} onChange={() => setProgram(p)} className="sr-only" />
                  {p.toUpperCase()}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {mode === "login" && (
          <div className="text-right">
            <Link href="/forgot-password" className="text-sm font-medium text-primary hover:underline">
              {t("forgot")}
            </Link>
          </div>
        )}
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {t(`${mode}.submit`)}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted">
        {t(`${mode}.switchText`)}{" "}
        <Link href={mode === "login" ? "/signup" : "/login"} className="font-semibold text-primary hover:underline">
          {t(`${mode}.switchLink`)}
        </Link>
      </p>
      {mode === "signup" && <p className="mt-4 text-center text-xs text-muted">{t("terms")}</p>}
      {!USE_REAL_AUTH && (
        <p className="mt-6 rounded-lg bg-surface-2 px-3 py-2 text-center text-xs text-muted">{t("demoNote")}</p>
      )}
    </div>
  );
}
