import type { Metadata } from "next";
import { ChevronLeft, Clock, FileText, Lock, Scale } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link, redirect } from "@/i18n/navigation";
import { PremiumRefreshRetry } from "@/components/auth/premium-refresh-retry";
import { PaperActions } from "@/components/papers/paper-actions";
import {
  PaperSectionAnalytics,
  type PaperAnalyticsSummary,
  type SectionAnalyticsItem,
} from "@/components/papers/paper-section-analytics";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getExamDetail } from "@/lib/api/exams";
import { ApiError } from "@/lib/api/http";
import { getTaxonomyTree } from "@/lib/api/taxonomy";
import { formatMinutes, formatQuestionType, fmtScore } from "@/lib/format";
import type { ExamDetail } from "@/types/api";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string; paperId: string }>;
}): Promise<Metadata> {
  const { paperId } = await params;
  try {
    const exam = await getExamDetail(paperId);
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

  let exam: ExamDetail;
  try {
    exam = await getExamDetail(paperId);
  } catch (err) {
    if (err instanceof ApiError && err.code === "premium_required") {
      return (
        <div className="space-y-6">
          <Link
            href="/papers"
            className="inline-flex items-center gap-1 text-sm font-medium text-muted hover:text-foreground"
          >
            <ChevronLeft className="size-4" aria-hidden="true" /> {t("back")}
          </Link>
          <PremiumRefreshRetry />
          <Card className="mx-auto max-w-lg p-8 text-center">
            <Lock className="mx-auto size-10 text-warning" aria-hidden="true" />
            <h1 className="mt-4 text-2xl font-bold">This is a Premium paper</h1>
            <p className="mt-2 text-sm text-muted">
              Upgrade to Premium to unlock every IBA BBA and MBA past paper, timed mocks, and AI explanations.
            </p>
            <div className="mt-6 flex justify-center gap-3">
              <Link href="/papers" className={buttonVariants({ variant: "outline" })}>
                Back to papers
              </Link>
              <Link href="/pricing" className={buttonVariants()}>
                See plans
              </Link>
            </div>
          </Card>
        </div>
      );
    }
    // Server or network failures go to the error page; only a missing item is a 404.
    if (!(err instanceof ApiError && (err.status === 404 || err.status === 422))) throw err;
    notFound();
  }

  // Links that only know the exam id (e.g. results "Back to paper") land on the canonical slug URL,
  // so the sidebar highlights the paper and the address bar reads /papers/{slug}.
  if (paperId !== exam.slug && paperId === exam.id) {
    redirect({ href: `/papers/${exam.slug}`, locale });
  }

  const taxonomyTree = await taxonomyTreePromise;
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

  const qById = new Map(exam.questions.map((q) => [q.id, q]));
  const gById = new Map(exam.groups.map((g) => [g.id, g]));
  const scoredCount = exam.questions.filter(
    (q) => q.answerType !== "open_ended" && q.status === "ok",
  ).length;

  const paperTopicIds = new Set<string>();
  const paperSubtopicIds = new Set<string>();
  const paperDiff = { easy: 0, medium: 0, hard: 0 };

  for (const q of exam.questions) {
    if (q.topicId) paperTopicIds.add(q.topicId);
    if (q.subtopicId) paperSubtopicIds.add(q.subtopicId);
    if (q.difficulty === "easy") paperDiff.easy++;
    else if (q.difficulty === "hard") paperDiff.hard++;
    else paperDiff.medium++;
  }

  const sectionsAnalytics: SectionAnalyticsItem[] = exam.sectionsDetail.map((sec) => {
    const qids = sec.groupIds.flatMap((gid) => gById.get(gid)?.questionIds ?? []);
    const secQuestions = qids
      .map((qid) => qById.get(qid))
      .filter((q): q is ExamDetail["questions"][number] => Boolean(q));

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

      <Card className="p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="primary">{exam.programName}</Badge>
          <Badge tone="neutral">{exam.session}</Badge>
          {exam.access === "free" ? (
            <Badge tone="success">{t("free")}</Badge>
          ) : (
            <Badge tone="accent">{t("premium")}</Badge>
          )}
        </div>
        <h1 className="mt-3 text-2xl font-bold sm:text-3xl">{exam.title}</h1>
        {exam.institute && <p className="mt-1 text-sm text-muted">{exam.institute}</p>}

        <dl className="mt-5 grid gap-3 sm:grid-cols-3">
          {[
            {
              Icon: FileText,
              k: t("meta.questions"),
              v: `${scoredCount} scored · ${exam.questionCount} total`,
            },
            {
              Icon: Clock,
              k: t("meta.time"),
              // Most exports don't record the official time; say so instead of implying it's official.
              v: exam.timeAllowed || `${formatMinutes(exam.durationMin)} (timed-test default)`,
            },
            {
              Icon: Scale,
              k: t("meta.marking"),
              v: t("meta.markingValue", {
                c: fmtScore(exam.markingScheme.correct),
                w: fmtScore(exam.markingScheme.wrong),
              }),
            },
          ].map(({ Icon, k, v }) => (
            <div key={k} className="flex items-start gap-3 rounded-xl bg-surface-2 p-3">
              <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <dt className="text-xs text-muted">{k}</dt>
                <dd className="text-sm font-semibold telemetry">{v}</dd>
              </div>
            </div>
          ))}
        </dl>

        {exam.generalInstructions && exam.generalInstructions.length > 0 && (
          <div className="mt-5 rounded-xl border border-border bg-surface-2/50 p-4">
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

        <div className="mt-6">
          <PaperActions
            examId={exam.id}
            examSlug={exam.slug}
            access={exam.access}
            durationMin={exam.durationMin}
            questionCount={exam.questionCount}
          />
        </div>
      </Card>

      <PaperSectionAnalytics
        examSlug={exam.slug}
        program={exam.program}
        sections={sectionsAnalytics}
        summary={analyticsSummary}
      />
    </div>
  );
}
