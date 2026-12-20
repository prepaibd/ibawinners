import { ArrowRight, Sparkles } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { SignedIn, SignedOut } from "@/components/auth/auth-gate";
import { buttonVariants } from "@/components/ui/button";
import { Container } from "@/components/ui/container";
import { ExamPreview, type HeroPreviewQuestion } from "./exam-preview";

export async function Hero({
  previewQuestion,
  total,
}: {
  previewQuestion: HeroPreviewQuestion;
  total: number;
}) {
  const t = await getTranslations("landing.hero");
  const tn = await getTranslations("nav");
  const title = t("title");
  const hl = t("titleHighlight");
  const [before, after] = title.includes(hl) ? title.split(hl) : [title, ""];

  return (
    <section className="relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(60%_60%_at_20%_0%,var(--primary-tint),transparent)]"
      />
      <Container className="grid items-center gap-12 py-12 sm:py-16 lg:grid-cols-[1.05fr_1fr] lg:py-24">
        <div>
          <p className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-xs font-semibold text-muted">
            <Sparkles className="size-3.5 text-accent" aria-hidden="true" />
            {t("eyebrow")}
          </p>
          <h1 className="mt-5 text-4xl font-extrabold leading-[1.1] sm:text-5xl lg:text-[3.4rem]">
            {before}
            {title.includes(hl) && (
              <span className="relative whitespace-nowrap text-primary">
                {hl}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 200 12"
                  preserveAspectRatio="none"
                  className="absolute -bottom-1.5 left-0 h-2.5 w-full"
                >
                  <path
                    d="M2 9c50-6 140-8 196-3"
                    fill="none"
                    strokeWidth="4"
                    strokeLinecap="round"
                    className="stroke-accent"
                  />
                </svg>
              </span>
            )}
            {after}
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-muted">{t("subtitle")}</p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <SignedOut>
              <Link href="/signup" className={buttonVariants({ size: "lg" })}>
                {t("ctaPrimary")} <ArrowRight />
              </Link>
            </SignedOut>
            <SignedIn>
              <Link href="/dashboard" className={buttonVariants({ size: "lg" })}>
                {tn("goDashboard")} <ArrowRight />
              </Link>
            </SignedIn>
            <a href="#try" className={buttonVariants({ size: "lg", variant: "outline" })}>
              {t("ctaSecondary")}
            </a>
          </div>
          <p className="mt-4 text-sm text-muted">{t("note")}</p>
        </div>
        <ExamPreview question={previewQuestion} total={total} />
      </Container>
    </section>
  );
}
