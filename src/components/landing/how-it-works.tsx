import { getTranslations } from "next-intl/server";
import { Container } from "@/components/ui/container";
import { SectionHeading } from "./section-heading";

export async function HowItWorks() {
  const t = await getTranslations("landing.how");
  const steps = ["step1", "step2", "step3"] as const;
  return (
    <section aria-labelledby="how" className="bg-surface-2/60 py-16 sm:py-24">
      <Container>
        <SectionHeading id="how" title={t("title")} />
        <ol className="mt-10 grid gap-8 md:grid-cols-3">
          {steps.map((s, i) => (
            <li key={s} className="relative text-center md:px-4">
              {i < steps.length - 1 && (
                <span aria-hidden="true" className="absolute left-[calc(50%+2.5rem)] top-6 hidden h-px w-[calc(100%-5rem)] bg-border md:block" />
              )}
              <span className="mx-auto grid size-12 place-items-center rounded-full bg-primary font-display text-lg font-bold text-primary-foreground">
                {i + 1}
              </span>
              <h3 className="mt-4 text-lg font-bold">{t(`${s}.title`)}</h3>
              <p className="mx-auto mt-2 max-w-xs text-sm text-muted">{t(`${s}.desc`)}</p>
            </li>
          ))}
        </ol>
      </Container>
    </section>
  );
}
