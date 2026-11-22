import { getTranslations } from "next-intl/server";
import { Container } from "@/components/ui/container";

/** Simple text page driven by messages: <ns>.title, <ns>.intro, <ns>.sections[{h, p}] */
export async function ContentPage({ ns, children }: { ns: string; children?: React.ReactNode }) {
  const t = await getTranslations(ns);
  const sections = t.raw("sections") as { h: string; p: string }[];
  return (
    <Container className="max-w-3xl py-12 sm:py-16">
      <h1 className="text-3xl font-bold sm:text-4xl">{t("title")}</h1>
      <p className="mt-4 text-lg text-muted">{t("intro")}</p>
      {children}
      <div className="mt-10 space-y-8">
        {sections.map((s) => (
          <section key={s.h}>
            <h2 className="text-xl font-bold">{s.h}</h2>
            <p className="mt-2 leading-relaxed text-muted">{s.p}</p>
          </section>
        ))}
      </div>
    </Container>
  );
}
