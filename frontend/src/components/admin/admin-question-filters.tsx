"use client";
import { Search } from "lucide-react";
import { useEffect, useState } from "react";
import type { AdminQuestionFilters } from "@/lib/api/admin";
import { listAdminExams } from "@/lib/api/admin";
import { listSubjects, listTopics } from "@/lib/api/taxonomy";
import { cn } from "@/lib/utils";
import type {
  AdminExamItemOut,
  Difficulty,
  SubjectSummaryOut,
  TopicSummaryOut,
} from "@/types/api";
import { fieldClass } from "./admin-shared";

/** Load filter options once per `load`; a failure just leaves the dropdown empty. */
function useOptions<T>(load: () => Promise<T[]>): T[] {
  const [items, setItems] = useState<T[]>([]);
  useEffect(() => {
    let stale = false;
    load()
      .then((r) => !stale && setItems(r))
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [load]);
  return items;
}

const loadSubjects = () => listSubjects();
const loadTopics = () => listTopics();

export function useSubjects(): SubjectSummaryOut[] {
  return useOptions(loadSubjects);
}

export function QuestionFilterBar({
  value,
  onChange,
  searchPlaceholder,
  children,
}: {
  value: AdminQuestionFilters;
  onChange: (next: AdminQuestionFilters) => void;
  searchPlaceholder: string;
  children?: React.ReactNode;
}) {
  const subjects = useSubjects();
  const allTopics = useOptions<TopicSummaryOut>(loadTopics);
  const exams = useOptions<AdminExamItemOut>(listAdminExams);
  const subjectId = subjects.find((s) => s.slug === value.subject)?.id;
  const topics = subjectId ? allTopics.filter((t) => t.subjectId === subjectId) : allTopics;
  const set = (patch: Partial<AdminQuestionFilters>) => onChange({ ...value, ...patch });
  const select = cn(fieldClass, "h-9 min-w-0 max-w-full flex-1 basis-36 text-xs");

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            aria-label="Search"
            placeholder={searchPlaceholder}
            value={value.q ?? ""}
            onChange={(e) => set({ q: e.target.value })}
            className={cn(fieldClass, "w-full pl-9")}
          />
        </div>
        {children}
      </div>
      <div className="flex flex-wrap gap-2">
        <select
          aria-label="Subject"
          value={value.subject ?? ""}
          onChange={(e) => set({ subject: e.target.value, topic: "" })}
          className={select}
        >
          <option value="">All subjects</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.slug}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Topic"
          value={value.topic ?? ""}
          onChange={(e) => set({ topic: e.target.value })}
          className={select}
        >
          <option value="">All topics</option>
          {topics.map((t) => (
            <option key={t.id} value={t.slug}>
              {t.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Exam"
          value={value.exam ?? ""}
          onChange={(e) => set({ exam: e.target.value })}
          className={select}
        >
          <option value="">All papers</option>
          {exams.map((x) => (
            <option key={x.id} value={x.slug}>
              {x.title}
            </option>
          ))}
        </select>
        <select
          aria-label="Difficulty"
          value={value.difficulty ?? ""}
          onChange={(e) => set({ difficulty: (e.target.value || undefined) as Difficulty })}
          className={select}
        >
          <option value="">Any difficulty</option>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </select>
      </div>
    </div>
  );
}
