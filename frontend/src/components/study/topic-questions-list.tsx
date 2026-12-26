"use client";

import {
  ArrowUpRight,
  BookOpenCheck,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  Lock,
} from "lucide-react";
import { useState } from "react";
import { BookmarkButton } from "@/components/shared/bookmark-button";
import { DataTable, GroupStimulus, QuestionImages } from "@/components/shared/question-stimulus";
import { RichMathText } from "@/components/shared/rich-math-text";
import { SolutionCard } from "@/components/shared/solution-card";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Link, usePathname } from "@/i18n/navigation";
import { googleLoginUrl } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/http";
import { getQuestionSolution } from "@/lib/api/questions";
import { useEntitlements } from "@/lib/entitlements";
import { formatDifficulty, formatQuestionType } from "@/lib/format";
import { shortPaperLabel } from "@/lib/paper-sections";
import { useAppState } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import type {
  AccessTier,
  Program,
  Question,
  QuestionGroup,
  QuestionSolutionResponse,
} from "@/types/api";

export interface TopicExamMeta {
  id: string;
  slug: string;
  title: string;
  program: Program;
  session: string;
  year: number | null;
  access: AccessTier;
}

function groupHasContent(group: QuestionGroup | undefined): boolean {
  if (!group) return false;
  return Boolean(
    group.instruction?.trim() ||
      group.passage?.trim() ||
      group.wordBox?.length ||
      group.table ||
      group.image,
  );
}

export function TopicQuestionsList({
  questions,
  total,
  hasMore,
  loading,
  loadingMore,
  onLoadMore,
  examMetaById,
  groupsById,
  subtopicNameById,
  activeSubtopicId,
  onSelectSubtopic,
  returnHref,
}: {
  questions: Question[];
  total: number;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  examMetaById: Record<string, TopicExamMeta>;
  groupsById: Record<string, QuestionGroup>;
  subtopicNameById: Record<string, string>;
  activeSubtopicId: string | null;
  onSelectSubtopic?: (subtopicId: string) => void;
  returnHref: string;
}) {
  const pathname = usePathname();
  const user = useAppState((s) => s.user);
  const ent = useEntitlements();

  const [openSolutions, setOpenSolutions] = useState<Record<string, boolean>>({});
  const [openStimuli, setOpenStimuli] = useState<Record<string, boolean>>({});
  const [solutions, setSolutions] = useState<Record<string, QuestionSolutionResponse>>({});
  const [loadingSolution, setLoadingSolution] = useState<Record<string, boolean>>({});
  const [solutionErrors, setSolutionErrors] = useState<
    Record<string, "auth" | "premium" | "other">
  >({});

  const toggleSolution = async (q: Question) => {
    const nextOpen = !openSolutions[q.id];
    setOpenSolutions((prev) => ({ ...prev, [q.id]: nextOpen }));
    if (!nextOpen || solutions[q.id]) return;

    if (!user) {
      setSolutionErrors((prev) => ({ ...prev, [q.id]: "auth" }));
      return;
    }

    setLoadingSolution((prev) => ({ ...prev, [q.id]: true }));
    setSolutionErrors((prev) => {
      const next = { ...prev };
      delete next[q.id];
      return next;
    });

    try {
      const sol = await getQuestionSolution(q.id);
      setSolutions((prev) => ({ ...prev, [q.id]: sol }));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setSolutionErrors((prev) => ({ ...prev, [q.id]: "auth" }));
      } else if (err instanceof ApiError && err.code === "premium_required") {
        setSolutionErrors((prev) => ({ ...prev, [q.id]: "premium" }));
      } else {
        setSolutionErrors((prev) => ({ ...prev, [q.id]: "other" }));
      }
    } finally {
      setLoadingSolution((prev) => ({ ...prev, [q.id]: false }));
    }
  };

  const remaining = Math.max(0, total - questions.length);

  return (
    <div className={cn("space-y-4 transition-opacity", loading && "opacity-60")}>
      <ol className="space-y-4" aria-label="Previous years questions">
        {questions.map((q, idx) => {
          const exam = examMetaById[q.examId];
          const group = groupsById[q.groupId];
          const hasStimulus = groupHasContent(group);
          const isLongPassage = (group?.passage?.trim().length ?? 0) > 260;
          const stimulusOpen = !isLongPassage || !!openStimuli[q.id];
          const subtopicName = subtopicNameById[q.subtopicId];
          const isLockedPaper =
            Boolean(exam && exam.access === "premium") && ent.hydrated && !ent.isPremium;

          const solOpen = !!openSolutions[q.id];
          const sol = solutions[q.id];
          const solErr = solutionErrors[q.id];
          const solveHref = `/solve/question/${encodeURIComponent(q.slug)}?from=${encodeURIComponent(returnHref)}`;

          return (
            <li key={q.id}>
              <Card className="p-4 sm:p-6">
                {/* Metadata Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
                    <span className="inline-flex h-6 items-center rounded-md bg-surface-2 px-2 text-xs font-bold text-foreground telemetry">
                      Q{idx + 1}
                    </span>

                    {exam && (
                      <Link
                        href={`/papers/${exam.slug}`}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors hover:underline",
                          exam.program === "mba"
                            ? "bg-primary-tint text-primary"
                            : "bg-secondary-tint text-secondary",
                        )}
                        title={`View ${exam.title}`}
                      >
                        <span className="uppercase">{exam.program}</span>
                        <span aria-hidden="true">·</span>
                        <span>{shortPaperLabel(exam.title, exam.program)}</span>
                      </Link>
                    )}

                    <Badge
                      tone={
                        q.difficulty === "easy"
                          ? "success"
                          : q.difficulty === "hard"
                            ? "error"
                            : "accent"
                      }
                    >
                      {formatDifficulty(q.difficulty)}
                    </Badge>

                    {subtopicName &&
                      (onSelectSubtopic ? (
                        <button
                          type="button"
                          onClick={() => onSelectSubtopic(q.subtopicId)}
                          className={cn(
                            "inline-flex max-w-full items-center rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors",
                            activeSubtopicId === q.subtopicId
                              ? "border-primary/40 bg-primary-tint text-primary"
                              : "border-border bg-surface text-muted hover:border-primary/40 hover:text-foreground",
                          )}
                          title={`Filter by ${subtopicName}`}
                        >
                          <span className="truncate">{subtopicName}</span>
                        </button>
                      ) : (
                        <Badge tone="neutral">{subtopicName}</Badge>
                      ))}

                    {q.questionType && (
                      <span className="hidden text-xs text-muted sm:inline">
                        {formatQuestionType(q.questionType)}
                      </span>
                    )}

                    {isLockedPaper && (
                      <Badge tone="accent" title="Solution requires Premium">
                        <Lock className="size-3" aria-hidden="true" />
                        Premium
                      </Badge>
                    )}
                  </div>

                  <div className="shrink-0">
                    <BookmarkButton itemType="question" itemId={q.id} compact />
                  </div>
                </div>

                {/* Shared Stimulus (Passages, Instructions, Tables, Word Boxes) */}
                {hasStimulus && group && (
                  <div className="mt-3.5">
                    {isLongPassage ? (
                      <div className="rounded-xl border border-border bg-surface-2/40">
                        <button
                          type="button"
                          aria-expanded={stimulusOpen}
                          onClick={() =>
                            setOpenStimuli((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                          }
                          className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left text-xs font-semibold text-foreground transition-colors hover:bg-surface-2/70"
                        >
                          <span className="flex items-center gap-1.5">
                            <FileText className="size-3.5 text-primary" aria-hidden="true" />
                            <span>
                              {stimulusOpen
                                ? "Hide shared passage & setup"
                                : "Show shared passage & setup"}
                            </span>
                          </span>
                          {stimulusOpen ? (
                            <ChevronUp className="size-4 text-muted" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="size-4 text-muted" aria-hidden="true" />
                          )}
                        </button>
                        {stimulusOpen && (
                          <div className="border-t border-border p-3.5">
                            <GroupStimulus
                              group={group}
                              embedded
                              activeBlankNumber={q.number}
                            />
                          </div>
                        )}
                      </div>
                    ) : (
                      <GroupStimulus group={group} activeBlankNumber={q.number} />
                    )}
                  </div>
                )}

                {/* Question Stem, Images & Table */}
                <QuestionImages images={q.images} placement="above_stem" />

                {q.stem ? (
                  <RichMathText
                    as="p"
                    text={q.stem}
                    className="mt-3.5 text-[15px] leading-relaxed text-foreground"
                  />
                ) : !hasStimulus ? (
                  <p className="mt-3.5 rounded-lg bg-surface-2/60 px-3.5 py-2.5 text-sm italic text-muted">
                    {isLockedPaper
                      ? "Shared passage for this Premium paper question is available on Premium plans."
                      : "Open this question in Solve mode to view its shared passage or instructions."}
                  </p>
                ) : null}

                {q.table && <DataTable data={q.table} className="mt-3" />}
                <QuestionImages images={q.images} placement="below_stem" />

                {/* Options */}
                {q.options.length > 0 && (
                  <ul className="mt-3.5 grid gap-2 sm:grid-cols-2">
                    {q.options.map((opt) => (
                      <li
                        key={opt.label}
                        className="flex items-start gap-2.5 rounded-lg border border-border bg-surface-2/40 px-3 py-2 text-sm"
                      >
                        <span className="shrink-0 font-bold text-primary">{opt.label}.</span>
                        <RichMathText text={opt.text || ""} className="min-w-0 break-words" />
                      </li>
                    ))}
                  </ul>
                )}

                {/* Footer Actions */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-border/70 pt-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void toggleSolution(q)}
                      aria-expanded={solOpen}
                    >
                      {loadingSolution[q.id] ? (
                        <Loader2 className="animate-spin" aria-hidden="true" />
                      ) : solOpen ? (
                        <ChevronUp aria-hidden="true" />
                      ) : (
                        <ChevronDown aria-hidden="true" />
                      )}
                      {solOpen ? "Hide solution" : "Show solution"}
                    </Button>

                    <Link
                      href={solveHref}
                      className={buttonVariants({ variant: "ghost", size: "sm" })}
                    >
                      <BookOpenCheck className="size-4 text-primary" aria-hidden="true" />
                      Solve question
                    </Link>
                  </div>

                  {exam && (
                    <Link
                      href={`/papers/${exam.slug}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-muted transition-colors hover:text-primary"
                    >
                      <span>Open paper</span>
                      <ArrowUpRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  )}
                </div>

                {/* Expandable Solution Panel */}
                {solOpen && (
                  <div className="mt-4">
                    {sol ? (
                      <SolutionCard solution={sol.solution} groupSolution={sol.groupSolution} />
                    ) : solErr === "auth" ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-2/60 p-4 text-sm">
                        <p className="text-muted">
                          Sign in to view step-by-step solutions in English and বাংলা.
                        </p>
                        <a
                          href={googleLoginUrl(returnHref || pathname || "/study")}
                          className={buttonVariants({ size: "sm" })}
                        >
                          Continue with Google
                        </a>
                      </div>
                    ) : solErr === "premium" ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/30 bg-accent-tint/40 p-4 text-sm">
                        <p className="flex items-center gap-2 font-medium">
                          <Lock className="size-4 text-warning" aria-hidden="true" />
                          This solution belongs to a Premium paper.
                        </p>
                        <Link href="/pricing" className={buttonVariants({ size: "sm" })}>
                          See plans
                        </Link>
                      </div>
                    ) : solErr === "other" ? (
                      <p className="text-sm text-error">Could not load solution right now.</p>
                    ) : null}
                  </div>
                )}
              </Card>
            </li>
          );
        })}
      </ol>

      {/* Pagination Footer */}
      {questions.length > 0 && (
        <div className="flex flex-col items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3.5 sm:flex-row">
          <p className="text-xs text-muted telemetry">
            Showing {questions.length.toLocaleString()} of {total.toLocaleString()} previous years{" "}
            {total === 1 ? "question" : "questions"}
          </p>
          {hasMore && (
            <Button
              variant="outline"
              size="sm"
              onClick={onLoadMore}
              disabled={loadingMore || loading}
              className="w-full sm:w-auto"
            >
              {loadingMore && <Loader2 className="animate-spin" aria-hidden="true" />}
              Load more ({remaining.toLocaleString()} left)
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
