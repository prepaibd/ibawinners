import type { Metadata } from "next";
import { ArrowRight, Clock, FileText, Lock } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { PageHeader } from "@/components/app/page-header";
import { BestScore } from "@/components/shared/best-score";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { listPapers } from "@/lib/api/content";
import { formatMinutes } from "@/lib/format";
import { l } from "@/lib/localize";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("papers");
  return { title: t("title") };
}

export default async function PapersPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("papers");
  const papers = await listPapers();
  const programs = ["mba", "bba"] as const;

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <nav aria-label={t("programs")} className="mb-6 flex gap-2">
        {programs.map((p) => (
          <a key={p} href={`#${p}`} className="rounded-full border border-border bg-surface px-4 py-2 text-sm font-semibold hover:border-primary hover:text-primary">
            {p.toUpperCase()}
          </a>
        ))}
      </nav>
      <div className="space-y-10">
        {programs.map((p) => {
          const list = papers.filter((x) => x.program === p).sort((a, b) => b.year - a.year || b.month - a.month);
          return (
            <section key={p} id={p} aria-labelledby={`${p}-h`} className="scroll-mt-24">
              <h2 id={`${p}-h`} className="mb-4 text-xl font-bold">{t("programHeading", { program: p.toUpperCase() })}</h2>
              {list.length === 0 ? (
                <Card className="border-dashed p-8 text-center">
                  <FileText className="mx-auto size-8 text-muted" aria-hidden="true" />
                  <p className="mt-3 font-semibold">{t("comingSoon", { program: p.toUpperCase() })}</p>
                  <p className="mt-1 text-sm text-muted">{t("comingSoonDesc")}</p>
                </Card>
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {list.map((paper) => (
                    <Card key={paper.id} className="group relative flex flex-col p-5 transition-shadow hover:shadow-lg sm:p-6">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-primary">{paper.year}</p>
                          <h3 className="mt-0.5 text-lg font-bold">{l(paper.title, locale)}</h3>
                        </div>
                        {paper.access === "free" ? <Badge tone="success">{t("free")}</Badge> : <Badge tone="accent"><Lock className="size-3" />{t("premium")}</Badge>}
                      </div>
                      <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
                        <span className="inline-flex items-center gap-1.5"><FileText className="size-4" aria-hidden="true" />{t("questions", { n: paper.questionCount })}</span>
                        <span className="inline-flex items-center gap-1.5"><Clock className="size-4" aria-hidden="true" />{formatMinutes(paper.durationMin)}</span>
                      </p>
                      <div className="mt-4 flex flex-wrap gap-1.5">
                        {paper.sections.map((s) => (
                          <Badge key={s.id} tone="neutral">{l(s.name, locale)}</Badge>
                        ))}
                      </div>
                      <div className="mt-5 flex items-center justify-between border-t border-border pt-4">
                        <BestScore testIds={[`paper-${paper.id}`]} />
                        <Link href={`/papers/${paper.id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-primary after:absolute after:inset-0">
                          {t("open")} <ArrowRight className="size-4" aria-hidden="true" />
                        </Link>
                      </div>
                    </Card>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
