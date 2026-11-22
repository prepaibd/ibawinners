import { ChevronDown } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Container } from "@/components/ui/container";
import { SectionHeading } from "./section-heading";

export async function Faq() {
  const t = await getTranslations("landing.faq");
  const n = [1, 2, 3, 4, 5];
  return (
    <section aria-labelledby="faq" className="bg-surface-2/60 py-16 sm:py-24">
      <Container className="max-w-3xl">
        <SectionHeading id="faq" title={t("title")} />
        <div className="mt-10 divide-y divide-border overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface">
          {n.map((i) => (
            <details key={i} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-semibold [&::-webkit-details-marker]:hidden">
                {t(`q${i}`)}
                <ChevronDown className="size-5 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
              </summary>
              <p className="px-5 pb-5 leading-relaxed text-muted">{t(`a${i}`)}</p>
            </details>
          ))}
        </div>
      </Container>
    </section>
  );
}
