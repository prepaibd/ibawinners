"use client";
import { ChevronDown, ChevronUp, Loader2, Lock } from "lucide-react";
import { useState } from "react";
import { Link, usePathname } from "@/i18n/navigation";
import { BookmarkButton } from "@/components/shared/bookmark-button";
import { DataTable, QuestionImages } from "@/components/shared/question-stimulus";
import { RichMathText } from "@/components/shared/rich-math-text";
import { SolutionCard } from "@/components/shared/solution-card";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { googleLoginUrl } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/http";
import { getQuestionSolution } from "@/lib/api/questions";
import { useAppState } from "@/lib/store/app-store";
import type { Question, QuestionSolutionResponse } from "@/types/api";

export function WorkedExamples({ questions }: { questions: Question[] }) {
  const pathname = usePathname();
  const user = useAppState((s) => s.user);
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({});
  const [solutions, setSolutions] = useState<Record<string, QuestionSolutionResponse>>({});
  const [loading, setLoading] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, "auth" | "premium" | "other">>({});

  if (questions.length === 0) return null;

  const toggleSolution = async (q: Question) => {
    const nextOpen = !openIds[q.id];
    setOpenIds((prev) => ({ ...prev, [q.id]: nextOpen }));
    if (!nextOpen || solutions[q.id]) return;

    if (!user) {
      setErrors((prev) => ({ ...prev, [q.id]: "auth" }));
      return;
    }

    setLoading((prev) => ({ ...prev, [q.id]: true }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[q.id];
      return next;
    });

    try {
      const sol = await getQuestionSolution(q.id);
      setSolutions((prev) => ({ ...prev, [q.id]: sol }));
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setErrors((prev) => ({ ...prev, [q.id]: "auth" }));
      } else if (err instanceof ApiError && err.code === "premium_required") {
        setErrors((prev) => ({ ...prev, [q.id]: "premium" }));
      } else {
        setErrors((prev) => ({ ...prev, [q.id]: "other" }));
      }
    } finally {
      setLoading((prev) => ({ ...prev, [q.id]: false }));
    }
  };

  return (
    <section aria-labelledby="examples-h" className="space-y-4">
      <h2 id="examples-h" className="text-xl font-bold">
        Worked examples from past papers
      </h2>
      <div className="space-y-4">
        {questions.map((q, idx) => {
          const isOpen = !!openIds[q.id];
          const sol = solutions[q.id];
          const err = errors[q.id];
          return (
            <Card key={q.id} className="p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="neutral">Example {idx + 1}</Badge>
                  <Badge
                    tone={
                      q.difficulty === "easy"
                        ? "success"
                        : q.difficulty === "hard"
                          ? "accent"
                          : "primary"
                    }
                  >
                    {q.difficulty}
                  </Badge>
                  <span className="text-xs text-muted">{q.questionType}</span>
                </div>
                <BookmarkButton itemType="question" itemId={q.id} compact />
              </div>

              <QuestionImages images={q.images} placement="above_stem" />

              {q.stem ? (
                <RichMathText as="p" text={q.stem} className="mt-3 text-[15px] leading-relaxed" />
              ) : (
                <p className="mt-3 text-sm italic text-muted">
                  Open this question in Practice Mode to view the shared passage/instruction.
                </p>
              )}

              {q.table && <DataTable data={q.table} className="mt-3" />}
              <QuestionImages images={q.images} placement="below_stem" />

              {q.options.length > 0 && (
                <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                  {q.options.map((opt) => (
                    <li
                      key={opt.label}
                      className="flex items-start gap-2.5 rounded-lg border border-border bg-surface-2/40 px-3 py-2 text-sm"
                    >
                      <span className="font-bold text-primary">{opt.label}.</span>
                      <RichMathText text={opt.text || ""} />
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-4">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void toggleSolution(q)}
                  aria-expanded={isOpen}
                >
                  {loading[q.id] ? (
                    <Loader2 className="animate-spin" aria-hidden="true" />
                  ) : isOpen ? (
                    <ChevronUp aria-hidden="true" />
                  ) : (
                    <ChevronDown aria-hidden="true" />
                  )}
                  {isOpen ? "Hide solution" : "Show solution"}
                </Button>
              </div>

              {isOpen && (
                <div className="mt-4">
                  {sol ? (
                    <SolutionCard solution={sol.solution} groupSolution={sol.groupSolution} />
                  ) : err === "auth" ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-2/60 p-4 text-sm">
                      <p className="text-muted">Sign in to view official step-by-step solutions.</p>
                      <a
                        href={googleLoginUrl(pathname || "/study")}
                        className={buttonVariants({ size: "sm" })}
                      >
                        Continue with Google
                      </a>
                    </div>
                  ) : err === "premium" ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warning/30 bg-accent-tint/40 p-4 text-sm">
                      <p className="flex items-center gap-2 font-medium">
                        <Lock className="size-4 text-warning" aria-hidden="true" />
                        This solution belongs to a Premium paper.
                      </p>
                      <Link href="/pricing" className={buttonVariants({ size: "sm" })}>
                        See plans
                      </Link>
                    </div>
                  ) : err === "other" ? (
                    <p className="text-sm text-error">Could not load solution right now.</p>
                  ) : null}
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </section>
  );
}
