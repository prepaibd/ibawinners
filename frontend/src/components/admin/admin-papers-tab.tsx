"use client";
import { Loader2, Lock, Search, Unlock } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { listAdminExams, updateAdminExamAccess } from "@/lib/api/admin";
import { ApiError } from "@/lib/api/http";
import { cn } from "@/lib/utils";
import type { AccessTier, AdminExamItemOut } from "@/types/api";

export function AdminPapersTab() {
  const [exams, setExams] = useState<AdminExamItemOut[] | null>(null);
  const [loadingExams, setLoadingExams] = useState(false);
  const [examsError, setExamsError] = useState<string | null>(null);
  const [examSearch, setExamSearch] = useState("");
  const [programFilter, setProgramFilter] = useState<"all" | "bba" | "mba">("all");
  const [busyExamId, setBusyExamId] = useState<string | null>(null);

  const fetchExams = useCallback(async () => {
    setLoadingExams(true);
    setExamsError(null);
    try {
      const data = await listAdminExams();
      setExams(data);
    } catch (err) {
      setExamsError(err instanceof ApiError ? err.message : "Failed to load exams.");
    } finally {
      setLoadingExams(false);
    }
  }, []);

  useEffect(() => {
    void fetchExams();
  }, [fetchExams]);

  const handleToggleExamAccess = async (exam: AdminExamItemOut) => {
    const nextAccess: AccessTier = exam.access === "free" ? "premium" : "free";
    setBusyExamId(exam.id);
    setExamsError(null);
    try {
      const updated = await updateAdminExamAccess(exam.id, nextAccess);
      setExams((prev) => prev?.map((e) => (e.id === updated.id ? updated : e)) ?? null);
    } catch (err) {
      setExamsError(err instanceof ApiError ? err.message : "Failed to update paper access.");
    } finally {
      setBusyExamId(null);
    }
  };

  const filteredExams = useMemo(() => {
    if (!exams) return [];
    const q = examSearch.trim().toLowerCase();
    return exams.filter((e) => {
      if (programFilter !== "all" && e.program !== programFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.slug.toLowerCase().includes(q) ||
        e.session.toLowerCase().includes(q)
      );
    });
  }, [exams, examSearch, programFilter]);

  const examCounts = useMemo(() => {
    const list = exams ?? [];
    return {
      total: list.length,
      free: list.filter((e) => e.access === "free").length,
      premium: list.filter((e) => e.access === "premium").length,
    };
  }, [exams]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Past Paper Access</h1>
          <p className="mt-1 text-sm text-muted">
            Toggle any BBA or MBA paper between Free and Premium. Changes take effect immediately
            and are preserved across re-imports.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-semibold">
          <Badge tone="success">{examCounts.free} Free</Badge>
          <Badge tone="accent">{examCounts.premium} Premium</Badge>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-52">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            placeholder="Search paper title or year…"
            value={examSearch}
            onChange={(e) => setExamSearch(e.target.value)}
            className="h-10 w-full rounded-lg border border-border bg-surface pl-9 pr-3 text-sm outline-none focus:border-primary"
          />
        </div>
        <div className="flex gap-1.5">
          {(["all", "bba", "mba"] as const).map((prog) => (
            <button
              key={prog}
              type="button"
              onClick={() => setProgramFilter(prog)}
              className={cn(
                "rounded-lg border px-3 py-2 text-xs font-semibold uppercase transition-colors",
                programFilter === prog
                  ? "border-primary bg-primary-tint text-primary"
                  : "border-border bg-surface text-muted hover:bg-surface-2",
              )}
            >
              {prog}
            </button>
          ))}
        </div>
      </div>

      {examsError && (
        <p role="alert" className="rounded-lg bg-error-tint px-4 py-3 text-sm text-error">
          {examsError}
        </p>
      )}

      {loadingExams && !exams ? (
        <div className="h-64 animate-pulse rounded-xl bg-surface-2" />
      ) : (
        <Card className="overflow-hidden">
          <div className="divide-y divide-border">
            {filteredExams.map((exam) => {
              const isBusy = busyExamId === exam.id;
              const isFree = exam.access === "free";
              return (
                <div
                  key={exam.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="primary">{exam.programName}</Badge>
                      <span className="font-semibold text-sm">{exam.title}</span>
                      <Badge tone={isFree ? "success" : "accent"}>
                        {isFree ? "Free" : "Premium"}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-muted">
                      {exam.questionCount} questions · {exam.durationMin} min · {exam.slug}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant={isFree ? "outline" : "primary"}
                    disabled={isBusy}
                    onClick={() => void handleToggleExamAccess(exam)}
                  >
                    {isBusy ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : isFree ? (
                      <Lock className="size-3.5" />
                    ) : (
                      <Unlock className="size-3.5" />
                    )}
                    {isFree ? "Make Premium" : "Make Free"}
                  </Button>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
