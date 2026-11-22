import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Container } from "@/components/ui/container";
import { Logo } from "./logo";

export async function SiteFooter() {
  const t = await getTranslations("footer");
  const nav = await getTranslations("nav");
  const columns = [
    { title: t("prepare"), links: [["/papers", nav("pastPapers")], ["/study", nav("study")], ["/practice", nav("practice")], ["/pricing", nav("pricing")]] },
    { title: t("company"), links: [["/about", t("about")], ["/contact", t("contact")], ["/privacy", t("privacy")], ["/terms", t("terms")]] },
  ];
  return (
    <footer className="border-t border-border bg-surface">
      <Container className="grid gap-10 py-12 md:grid-cols-[2fr_1fr_1fr]">
        <div className="space-y-3">
          <Logo />
          <p className="max-w-sm text-sm text-muted">{t("tagline")}</p>
        </div>
        {columns.map((c) => (
          <div key={c.title}>
            <h2 className="text-sm font-semibold">{c.title}</h2>
            <ul className="mt-3 space-y-2">
              {c.links.map(([href, label]) => (
                <li key={href}>
                  <Link href={href} className="text-sm text-muted hover:text-foreground">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Container>
      <Container className="border-t border-border py-6 text-xs text-muted">
        <p>© {new Date().getFullYear()} IBA Winners. {t("disclaimer")}</p>
      </Container>
    </footer>
  );
}
