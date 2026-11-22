import { ArrowRight, GraduationCap, School } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { SectionHeading } from "./section-heading";

export async function Programs({ paperCounts }: { paperCounts: { bba: number; mba: number } }) {
  const t = await getTranslations("landing.programs");
  const programs = [
    { key: "bba" as const, Icon: School },
    { key: "mba" as const, Icon: GraduationCap },
  ];
  return (
    <section aria-labelledby="programs" className="py-16 sm:py-24">
      <Container>
        <SectionHeading id="programs" title={t("title")} subtitle={t("subtitle")} />
        <div className="mt-10 grid gap-5 md:grid-cols-2">
          {programs.map(({ key, Icon }) => {
            const count = paperCounts[key];
            return (
              <Card key={key} className="group relative flex flex-col p-6 transition-shadow hover:shadow-lg sm:p-8">
                <div className="flex items-start justify-between gap-4">
                  <span className="grid size-12 place-items-center rounded-xl bg-primary-tint text-primary">
                    <Icon className="size-6" aria-hidden="true" />
                  </span>
                  <Badge tone={count > 0 ? "success" : "neutral"}>{t("papers", { count })}</Badge>
                </div>
                <h3 className="mt-5 text-2xl font-bold">{t(`${key}.name`)}</h3>
                <p className="mt-2 text-muted">{t(`${key}.desc`)}</p>
                <p className="mt-4 text-sm font-medium">{t(`${key}.sections`)}</p>
                <Link href={`/papers#${key}`} className="mt-6 inline-flex items-center gap-1.5 font-semibold text-primary after:absolute after:inset-0">
                  {t("explore", { program: t(`${key}.name`) })}
                  <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>
              </Card>
            );
          })}
        </div>
      </Container>
    </section>
  );
}
