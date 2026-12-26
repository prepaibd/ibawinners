import type { Metadata } from "next";
import { ChevronLeft, ChevronRight, Clock, FileText, LayoutGrid, Scale } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { PaperActions } from "@/components/papers/paper-actions";
import { PaperHeroEntrance } from "@/components/papers/paper-hero-animate";
import {
  PaperSectionAnalytics,
  type PaperAnalyticsSummary,
  type SectionAnalyticsItem,
} from "@/components/papers/paper-section-analytics";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { getExamAnalytics, listExams } from "@/lib/api/exams";
import { ApiError } from "@/lib/api/http";
import { getTaxonomyTree } from "@/lib/api/taxonomy";
import { formatMinutes, formatQuestionType, fmtScore } from "@/lib/format";
import { shortPaperLabel } from "@/lib/paper-sections";
import type { ExamAnalytics } from "@/types/api";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; paperId: string }>;
}): Promise<Metadata> {
  const { paperId } = await params;
  try {
    const exam = await getExamAnalytics(paperId);
    return { title: exam.title };
  } catch {
    return { title: "Past Paper" };
  }
}

export default async function PaperPage({
  params,
}: {
  params: Promise<{ locale: string; paperId: string }>;
}) {
  const { locale, paperId } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("papers");
  const ts = await getTranslations("subjects");

  const taxonomyTreePromise = getTaxonomyTree().catch(() => null);
  const allExamsPromise = listExams().catch(() => []);

  let exam: ExamAnalytics;
  try {
    exam = await getExamAnalytics(paperId);
  } catch (err) {
    // Server or network failures go to the error page; only a missing item is a 404.
    if (!(err instanceof ApiError && (err.status === 404 || err.status === 422))) throw err;
    notFound();
  }

  // Links that only know the exam id (e.g. results "Back to paper") land on the canonical slug URL,
  // so the sidebar highlights the paper and the address bar reads /papers/{slug}.
  if (paperId !== exam.slug && paperId === exam.id) {
    redirect({ href: `/papers/${exam.slug}`, locale });
  }

  const [taxonomyTree, allExams] = await Promise.all([taxonomyTreePromise, allExamsPromise]);
  const sameProgramExams = allExams.filter((e) => e.program === exam.program);
  const currentProgramIdx = sameProgramExams.findIndex((e) => e.slug === exam.slug);
  const newerPaper = currentProgramIdx > 0 ? sameProgramExams[currentProgramIdx - 1] : null;
  const olderPaper =
    currentProgramIdx >= 0 && currentProgramIdx < sameProgramExams.length - 1
      ? sameProgramExams[currentProgramIdx + 1]
      : null;
  const topicById = new Map<string, { id: string; name: string; slug: string }>();
  const subtopicById = new Map<string, { id: string; name: string; slug: string }>();

  if (taxonomyTree) {
    for (const subj of taxonomyTree.subjects) {
      for (const mod of subj.modules) {
        for (const tp of mod.topics) {
          topicById.set(tp.id, { id: tp.id, name: tp.name, slug: tp.slug });
          for (const sub of tp.subtopics) {
            subtopicById.set(sub.id, { id: sub.id, name: sub.name, slug: sub.slug });
          }
        }
      }
    }
  }

  const statsBySection = new Map<string, ExamAnalytics["questionStats"]>();
  for (const q of exam.questionStats) {
    const arr = statsBySection.get(q.sectionId) ?? [];
    arr.push(q);
    statsBySection.set(q.sectionId, arr);
  }

  const scoredCount = exam.questionStats.filter(
    (q) => q.answerType !== "open_ended" && q.status === "ok",
  ).length;
  const hasWritingSection = exam.sectionsDetail.some((s) => s.subjectSlug === "writing");
  const isPartialPaper = exam.questionCount < 50;
  const timeDisplay =
    exam.timeAllowed ||
    (hasWritingSection && exam.durationMin === 120
      ? "2 hr (90 min MCQ + 30 min Writing)"
      : `${formatMinutes(exam.durationMin)} (timed-test default)`);

  const paperTopicIds = new Set<string>();
  const paperSubtopicIds = new Set<string>();
  const paperDiff = { easy: 0, medium: 0, hard: 0 };

  for (const q of exam.questionStats) {
    if (q.topicId) paperTopicIds.add(q.topicId);
    if (q.subtopicId) paperSubtopicIds.add(q.subtopicId);
    if (q.difficulty === "easy") paperDiff.easy++;
    else if (q.difficulty === "hard") paperDiff.hard++;
    else paperDiff.medium++;
  }

  const sectionsAnalytics: SectionAnalyticsItem[] = exam.sectionsDetail.map((sec) => {
    const secQuestions = statsBySection.get(sec.id) ?? [];

    const diff = { easy: 0, medium: 0, hard: 0 };
    const typeCounts = new Map<string, number>();
    const topicAgg = new Map<
      string,
      {
        count: number;
        diff: { easy: number; medium: number; hard: number };
        subCounts: Map<string, number>;
      }
    >();
    const secSubtopicIds = new Set<string>();

    for (const q of secQuestions) {
      if (q.difficulty === "easy") diff.easy++;
      else if (q.difficulty === "hard") diff.hard++;
      else diff.medium++;

      if (q.questionType) {
        typeCounts.set(q.questionType, (typeCounts.get(q.questionType) ?? 0) + 1);
      }

      const existing = topicAgg.get(q.topicId) ?? {
        count: 0,
        diff: { easy: 0, medium: 0, hard: 0 },
        subCounts: new Map<string, number>(),
      };
      existing.count++;
      if (q.difficulty === "easy") existing.diff.easy++;
      else if (q.difficulty === "hard") existing.diff.hard++;
      else existing.diff.medium++;

      if (q.subtopicId) {
        secSubtopicIds.add(q.subtopicId);
        existing.subCounts.set(q.subtopicId, (existing.subCounts.get(q.subtopicId) ?? 0) + 1);
      }
      topicAgg.set(q.topicId, existing);
    }

    const totalSecQs = Math.max(secQuestions.length, 1);
    const topics = [...topicAgg.entries()]
      .map(([tid, data]) => {
        const tp = topicById.get(tid);
        if (!tp) return null;
        const subtopics = [...data.subCounts.entries()]
          .map(([sid, scount]) => {
            const st = subtopicById.get(sid);
            if (!st) return null;
            return { id: st.id, slug: st.slug, name: st.name, count: scount };
          })
          .filter((x): x is NonNullable<typeof x> => Boolean(x))
          .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

        return {
          id: tp.id,
          slug: tp.slug,
          name: tp.name,
          count: data.count,
          sharePct: Math.round((data.count / totalSecQs) * 100),
          difficulties: data.diff,
          subtopics,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

    const questionTypes = [...typeCounts.entries()]
      .map(([type, count]) => ({ type, label: formatQuestionType(type), count }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

    const subjectName =
      sec.subjectSlug === "mathematics" ||
      sec.subjectSlug === "language" ||
      sec.subjectSlug === "analytical" ||
      sec.subjectSlug === "writing"
        ? ts(sec.subjectSlug)
        : sec.subjectSlug;

    return {
      section: sec,
      subjectName,
      questionCount: secQuestions.length,
      paperSharePct: Math.round((secQuestions.length / Math.max(exam.questionCount, 1)) * 100),
      difficulties: diff,
      questionTypes,
      topics,
      subtopicCount: secSubtopicIds.size,
    };
  });

  const analyticsSummary: PaperAnalyticsSummary = {
    totalQuestions: exam.questionCount,
    totalTopics: paperTopicIds.size,
    totalSubtopics: paperSubtopicIds.size,
    difficulties: paperDiff,
  };

  const showInstituteSubtitle =
    Boolean(exam.institute) &&
    !exam.title.toLowerCase().includes((exam.institute ?? "").toLowerCase());

  const compactTimeMobile =
    exam.timeAllowed ||
    (hasWritingSection && exam.durationMin === 120
      ? "2 hr (90m + 30m)"
      : formatMinutes(exam.durationMin));

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
        <Link href="/papers" className="font-medium hover:text-foreground hover:underline">
          {t("title")}
        </Link>
        <span aria-hidden="true">›</span>
        <span className="uppercase">{exam.program}</span>
        <span aria-hidden="true">›</span>
        <span className="font-semibold text-foreground">{exam.title}</span>
      </nav>

      <PaperHeroEntrance>
        <Card className="p-5 sm:p-7">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="primary">{exam.programName}</Badge>
            <Badge tone="neutral">{exam.session}</Badge>
            {exam.access === "free" ? (
              <Badge tone="success">{t("free")}</Badge>
            ) : (
              <Badge tone="accent">{t("premium")}</Badge>
            )}
            {isPartialPaper && <Badge tone="neutral">Partial recalled paper</Badge>}
          </div>
          <h1 className="mt-3 text-2xl font-bold sm:text-3xl">{exam.title}</h1>
          {showInstituteSubtitle && <p className="mt-1 text-sm text-muted">{exam.institute}</p>}

          <dl className="mt-4 grid grid-cols-3 gap-2 sm:mt-5 sm:gap-3">
            {[
              {
                Icon: FileText,
                k: t("meta.questions"),
                v: `${scoredCount} scored · ${exam.questionCount} total`,
                vMobile: `${scoredCount}/${exam.questionCount} Qs`,
              },
              {
                Icon: Clock,
                k: t("meta.time"),
                v: timeDisplay,
                vMobile: compactTimeMobile,
              },
              {
                Icon: Scale,
                k: t("meta.marking"),
                v: t("meta.markingValue", {
                  c: fmtScore(exam.markingScheme.correct),
                  w: fmtScore(exam.markingScheme.wrong),
                }),
                vMobile: `+${fmtScore(exam.markingScheme.correct)} / ${
                  exam.markingScheme.wrong === 0
                    ? "0"
                    : `−${fmtScore(Math.abs(exam.markingScheme.wrong))}`
                }`,
              },
            ].map(({ Icon, k, v, vMobile }) => (
              <div
                key={k}
                className="flex flex-col gap-1 rounded-xl bg-surface-2/80 p-2.5 sm:flex-row sm:items-start sm:gap-3 sm:p-3.5"
              >
                <Icon
                  className="hidden size-5 shrink-0 text-primary sm:mt-0.5 sm:block"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <dt className="flex items-center gap-1 text-[11px] font-medium text-muted sm:text-xs">
                    <Icon className="size-3.5 shrink-0 text-primary sm:hidden" aria-hidden="true" />
                    <span className="truncate">{k}</span>
                  </dt>
                  <dd className="mt-0.5 text-xs font-semibold leading-snug text-foreground tabular sm:hidden">
                    {vMobile}
                  </dd>
                  <dd className="mt-0.5 hidden text-sm font-semibold leading-snug text-foreground tabular sm:block">
                    {v}
                  </dd>
                </div>
              </div>
            ))}
          </dl>

          {exam.generalInstructions && exam.generalInstructions.length > 0 && (
            <div className="mt-4 rounded-xl border border-border bg-surface-2/50 p-4 sm:mt-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                General instructions
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
                {exam.generalInstructions.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-5 sm:mt-6">
            <PaperActions
              examId={exam.id}
              examSlug={exam.slug}
              examLabel={exam.title}
              access={exam.access}
              durationMin={exam.durationMin}
              questionCount={exam.questionCount}
            />
          </div>
        </Card>
      </PaperHeroEntrance>

      <PaperSectionAnalytics
        examSlug={exam.slug}
        program={exam.program}
        access={exam.access}
        sections={sectionsAnalytics}
        summary={analyticsSummary}
      />

      {/* Adjacent Paper Navigation Footer */}
      {(olderPaper || newerPaper) && (
        <nav
          aria-label="Adjacent past papers"
          className="grid gap-3 border-t border-border pt-5 sm:grid-cols-3 sm:items-center"
        >
          <div>
            {olderPaper ? (
              <Link
                href={`/papers/${olderPaper.slug}`}
                className="group flex items-center gap-2 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-left transition-colors hover:border-primary/40 hover:bg-surface-2/50"
              >
                <ChevronLeft
                  className="size-4 shrink-0 text-muted transition-transform group-hover:-translate-x-0.5 group-hover:text-primary"
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-muted">Older {exam.programName}</p>
                  <p className="truncate text-xs font-semibold text-foreground group-hover:text-primary">
                    {shortPaperLabel(olderPaper.title, olderPaper.program)}
                  </p>
                </div>
              </Link>
            ) : (
              <span />
            )}
          </div>

          <div className="flex justify-center">
            <Link
              href="/papers"
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold text-muted transition-colors hover:bg-surface-2 hover:text-foreground"
            >
              <LayoutGrid className="size-3.5" aria-hidden="true" />
              <span>All {allExams.length || 44} papers</span>
            </Link>
          </div>

          <div>
            {newerPaper ? (
              <Link
                href={`/papers/${newerPaper.slug}`}
                className="group flex items-center justify-end gap-2 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-right transition-colors hover:border-primary/40 hover:bg-surface-2/50"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-medium text-muted">Newer {exam.programName}</p>
                  <p className="truncate text-xs font-semibold text-foreground group-hover:text-primary">
                    {shortPaperLabel(newerPaper.title, newerPaper.program)}
                  </p>
                </div>
                <ChevronRight
                  className="size-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                  aria-hidden="true"
                />
              </Link>
            ) : (
              <span />
            )}
          </div>
        </nav>
      )}
    </div>
  );
}
