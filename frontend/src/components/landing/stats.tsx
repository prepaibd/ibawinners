import { Languages, ListChecks, Smartphone, Tags } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Container } from "@/components/ui/container";

export async function Stats({ questionCount, topicCount }: { questionCount: number; topicCount: number }) {
  const t = await getTranslations("landing.stats");
  const items = [
    { Icon: ListChecks, value: String(questionCount), label: t("questions") },
    { Icon: Tags, value: String(topicCount), label: t("topics") },
    { Icon: Languages, value: "EN · বাং", label: t("languages") },
    { Icon: Smartphone, value: null, label: t("mobile") },
  ];
  return (
    <section className="border-y border-border bg-surface">
      <Container>
        <ul className="grid grid-cols-2 md:grid-cols-4">
          {items.map(({ Icon, value, label }) => (
            <li key={label} className="flex items-center gap-3 px-2 py-5 md:justify-center md:px-4">
              <Icon className="size-5 shrink-0 text-primary" aria-hidden="true" />
              <p className="text-sm text-muted">
                {value && <span className="mr-1 font-display text-lg font-bold text-foreground tabular">{value}</span>}
                {label}
              </p>
            </li>
          ))}
        </ul>
      </Container>
    </section>
  );
}
