"use client";
import { CheckCircle2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useState } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { AI_ENABLED, reportQuestion, type ReportReason } from "@/lib/api/ai";
import { googleLoginUrl } from "@/lib/api/auth";
import { useAppState } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";

const REASONS: ReportReason[] = ["wrong_answer", "unclear_solution", "typo", "ai_wrong", "other"];

/** "Report a problem" for one question: wrong key, typo, unclear solution, wrong AI answer. */
export function ReportDialog({ questionId, title, defaultReason, onClose }: { questionId: string | null; title?: string; defaultReason?: ReportReason; onClose: () => void }) {
  const t = useTranslations("report");
  const pathname = usePathname();
  const id = useId();
  const user = useAppState((s) => s.user);
  const [reason, setReason] = useState<ReportReason>(defaultReason ?? "wrong_answer");
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");

  useEffect(() => {
    if (!questionId) return;
    setReason(defaultReason ?? "wrong_answer");
    setNote("");
    setState("idle");
  }, [questionId, defaultReason]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!questionId) return;
    setState("sending");
    try {
      await reportQuestion(questionId, reason, note);
      setState("sent");
    } catch {
      setState("error");
    }
  };

  return (
    <Dialog open={!!questionId} onClose={onClose} title={state === "sent" ? t("thanks.title") : t("title")} description={state === "sent" ? undefined : title}>
      {state === "sent" ? (
        <div className="mt-3 text-center">
          <CheckCircle2 className="mx-auto size-10 text-success" aria-hidden="true" />
          <p className="mt-2 text-muted">{t("thanks.desc")}</p>
          <Button className="mt-5 w-full" onClick={onClose}>{t("close")}</Button>
        </div>
      ) : !AI_ENABLED || !user ? (
        <div className="mt-4">
          <p className="text-sm text-muted">{AI_ENABLED ? t("signIn") : t("offline")}</p>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={onClose}>{t("cancel")}</Button>
            {AI_ENABLED && (
              <>
                <Link
                  href={`/login?next=${encodeURIComponent(pathname || "/")}`}
                  onClick={onClose}
                  className={buttonVariants({ variant: "outline" })}
                >
                  Sign in with email
                </Link>
                <a href={googleLoginUrl(pathname || "/")} className={buttonVariants()}>
                  {t("signInCta")}
                </a>
              </>
            )}
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-4">
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">{t("what")}</legend>
            <div className="space-y-1.5">
              {REASONS.map((r) => (
                <label key={r} className={cn("flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring", reason === r ? "border-primary bg-primary-tint" : "border-border hover:bg-surface-2")}>
                  <input type="radio" name={`${id}-r`} value={r} checked={reason === r} onChange={() => setReason(r)} className="accent-[var(--primary)]" />
                  {t(`reasons.${r}`)}
                </label>
              ))}
            </div>
          </fieldset>
          <label htmlFor={`${id}-n`} className="mb-1.5 mt-4 block text-sm font-semibold">{t("note")}</label>
          <textarea
            id={`${id}-n`}
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 2000))}
            rows={3}
            placeholder={t("notePlaceholder")}
            className="w-full rounded-lg border border-border bg-surface p-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/25"
          />
          {state === "error" && <p role="alert" className="mt-2 text-sm text-error">{t("error")}</p>}
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={onClose}>{t("cancel")}</Button>
            <Button type="submit" disabled={state === "sending"}>{state === "sending" ? t("sending") : t("send")}</Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
