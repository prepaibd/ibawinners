import { BarChart3, BookOpen, FileClock, Target } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { SectionHeading } from "./section-heading";

export async function Features() {
  const t = await getTranslations("landing.features");
  const items = [
    { key: "papers", Icon: FileClock, tone: "bg-primary-tint text-primary" },
    { key: "study", Icon: BookOpen, tone: "bg-secondary-tint text-secondary" },
    { key: "practice", Icon: Target, tone: "bg-accent-tint text-warning" },
    { key: "progress", Icon: BarChart3, tone: "bg-success-tint text-success" },
  ] as const;
  return (
    <section aria-labelledby="features" className="bg-surface-2/60 py-16 sm:py-24">
      <Container>
        <SectionHeading id="features" title={t("title")} subtitle={t("subtitle")} />
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {items.map(({ key, Icon, tone }) => (
            <Card key={key} className="p-6">
              <span className={`grid size-11 place-items-center rounded-xl ${tone}`}>
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-lg font-bold">{t(`${key}.title`)}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{t(`${key}.desc`)}</p>
            </Card>
          ))}
        </div>
      </Container>
    </section>
  );
}
