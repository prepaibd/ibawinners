"use client";
import { ChevronDown, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  listAdminQuestionSavers,
  listAdminReports,
  listAdminSavedHotspots,
  listAdminSavedQuestions,
  updateAdminReport,
  type AdminQuestionFilters,
} from "@/lib/api/admin";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  AdminQuestionReportListOut,
  AdminQuestionReportOut,
  AdminQuestionSaverOut,
  AdminSavedHotspotItemOut,
  AdminSavedHotspotListOut,
  AdminSavedQuestionEntryOut,
  AdminSavedQuestionListOut,
  ReportStatus,
} from "@/types/api";
import { QuestionFilterBar } from "./admin-question-filters";
import {
  ErrorNote,
  PagedList,
  Pills,
  QuestionPreview,
  StudentButton,
  StudentNote,
  VerdictBadge,
  errorText,
  fieldClass,
  useDebounced,
  usePagedList,
  type AdminTabProps,
} from "./admin-shared";

type View = "hotspots" | "feed" | "reports";

export function AdminIssuesTab({ openReports, ...props }: AdminTabProps & { openReports: number }) {
  const [view, setView] = useState<View>("hotspots");
  // Shared by the hotspots and feed views, so switching keeps the filters.
  const [filters, setFilters] = useState<AdminQuestionFilters>({});

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold sm:text-3xl">Student Issues</h1>
        <p className="mt-1 text-sm text-muted">
          What students save, note down and report: where they struggle and where content is wrong.
        </p>
      </div>
      <Pills
        label="View"
        value={view}
        onChange={setView}
        options={[
          { value: "hotspots", label: "Most-saved questions" },
          { value: "feed", label: "All saves" },
          {
            value: "reports",
            label: (
              <>
                Reported issues
                {openReports > 0 && (
                  <Badge tone="error" className="px-1.5 py-0 text-[10px]">
                    {openReports}
                  </Badge>
                )}
              </>
            ),
          },
        ]}
      />
      {view === "hotspots" && <Hotspots {...props} filters={filters} onFilters={setFilters} />}
      {view === "feed" && <Feed {...props} filters={filters} onFilters={setFilters} />}
      {view === "reports" && <Reports {...props} />}
    </div>
  );
}

interface FilteredProps extends AdminTabProps {
  filters: AdminQuestionFilters;
  onFilters: (next: AdminQuestionFilters) => void;
}

function Hotspots({ version, onOpenUser, filters, onFilters }: FilteredProps) {
  const [range, setRange] = useState<"7" | "30" | "all">("all");
  const days = range === "all" ? undefined : Number(range);
  const query = useDebounced(filters);
  const load = useCallback(
    (offset: number) => listAdminSavedHotspots({ ...query, days, offset }),
    [query, days],
  );
  const list = usePagedList<AdminSavedHotspotItemOut, AdminSavedHotspotListOut>(load, version);

  return (
    <div className="space-y-4">
      <QuestionFilterBar
        value={filters}
        onChange={onFilters}
        searchPlaceholder="Search question or topic…"
      >
        <Pills
          label="Timeframe"
          value={range}
          onChange={setRange}
          options={[
            { value: "7", label: "7 days" },
            { value: "30", label: "30 days" },
            { value: "all", label: "All time" },
          ]}
        />
      </QuestionFilterBar>
      <PagedList list={list} empty="No saved questions match these filters.">
        <div className="space-y-3">
          {list.page?.items.map((item) => (
            // Keyed by range and version so an open student list never shows stale rows.
            <HotspotCard
              key={`${item.question.id}|${range}|${version}`}
              item={item}
              days={days}
              onOpenUser={onOpenUser}
            />
          ))}
        </div>
      </PagedList>
    </div>
  );
}

function HotspotCard({
  item,
  days,
  onOpenUser,
}: {
  item: AdminSavedHotspotItemOut;
  days?: number;
  onOpenUser: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [savers, setSavers] = useState<AdminQuestionSaverOut[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const toggle = async () => {
    setOpen(!open);
    if (open || savers) return;
    setError(null);
    try {
      setSavers((await listAdminQuestionSavers(item.question.id, days)).savers);
    } catch (err) {
      setError(errorText(err, "Could not load the students."));
    }
  };

  return (
    <Card className="space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        <strong className="text-sm text-foreground">
          {item.saveCount} {item.saveCount === 1 ? "student" : "students"} saved
        </strong>
        <span>
          {item.notesCount} {item.notesCount === 1 ? "note" : "notes"}
        </span>
        {item.wrongRate !== null && (
          <span className={cn(item.wrongRate >= 50 && "font-semibold text-error")}>
            {Math.round(item.wrongRate)}% of answers wrong
          </span>
        )}
        <span>Last saved {formatDate(item.lastSavedAt)}</span>
      </div>
      <QuestionPreview question={item.question} />
      {!open && item.recentNotes.map((note, i) => <StudentNote key={i} note={note} />)}
      <Button size="sm" variant="outline" aria-expanded={open} onClick={() => void toggle()}>
        <ChevronDown className={cn("transition-transform", open && "rotate-180")} />
        {open ? "Hide students" : "View students & notes"}
      </Button>
      {open && (
        <div>
          <ErrorNote>{error}</ErrorNote>
          {!savers && !error && <Loader2 className="size-4 animate-spin text-muted" />}
          {savers && (
            <ul className="divide-y divide-border rounded-xl border border-border">
              {savers.map((s) => (
                <li key={s.bookmarkId} className="space-y-2 px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <StudentButton
                      name={s.userName}
                      email={s.userEmail}
                      onClick={() => onOpenUser(s.userId)}
                    />
                    <span className="flex items-center gap-2 text-xs text-muted">
                      {formatDate(s.createdAt)}
                      <VerdictBadge result={s.studentLastResult} />
                    </span>
                  </div>
                  <StudentNote note={s.note} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Card>
  );
}

function Feed({ version, onOpenUser, filters, onFilters }: FilteredProps) {
  const [hasNote, setHasNote] = useState(false);
  const query = useDebounced(filters);
  const load = useCallback(
    (offset: number) => listAdminSavedQuestions({ ...query, hasNote, offset }),
    [query, hasNote],
  );
  const list = usePagedList<AdminSavedQuestionEntryOut, AdminSavedQuestionListOut>(load, version);

  return (
    <div className="space-y-4">
      <QuestionFilterBar
        value={filters}
        onChange={onFilters}
        searchPlaceholder="Search student, question or note…"
      >
        <label className="flex min-h-9 items-center gap-2 text-xs font-semibold">
          <input
            type="checkbox"
            checked={hasNote}
            onChange={(e) => setHasNote(e.target.checked)}
            className="size-4 accent-[var(--primary)]"
          />
          Only with notes
        </label>
      </QuestionFilterBar>
      <PagedList list={list} empty="No saved questions match these filters.">
        <Card className="divide-y divide-border">
          {list.page?.items.map((entry) => (
            <div key={entry.bookmarkId} className="space-y-2.5 p-4 sm:px-5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <StudentButton
                  name={entry.userName}
                  email={entry.userEmail}
                  onClick={() => onOpenUser(entry.userId)}
                />
                <span className="flex items-center gap-2 text-xs text-muted">
                  {formatDate(entry.createdAt)}
                  <VerdictBadge result={entry.studentLastResult} />
                </span>
              </div>
              <StudentNote note={entry.note} />
              <QuestionPreview question={entry.question} />
            </div>
          ))}
        </Card>
      </PagedList>
    </div>
  );
}

function Reports({ version, onChanged, onOpenUser }: AdminTabProps) {
  const [status, setStatus] = useState<ReportStatus | "all">("open");
  const load = useCallback((offset: number) => listAdminReports({ status, offset }), [status]);
  const list = usePagedList<AdminQuestionReportOut, AdminQuestionReportListOut>(load, version);
  const open = list.page?.openCount ?? 0;
  const resolved = list.page?.resolvedCount ?? 0;

  return (
    <div className="space-y-4">
      <Pills
        label="Report status"
        value={status}
        onChange={setStatus}
        options={[
          { value: "open", label: `Open (${open})` },
          { value: "resolved", label: `Resolved (${resolved})` },
          { value: "all", label: `All (${open + resolved})` },
        ]}
      />
      <PagedList
        list={list}
        empty={status === "open" ? "No open reports. All caught up." : "No reports here yet."}
      >
        <div className="space-y-3">
          {list.page?.items.map((r) => (
            <ReportCard
              key={`${r.id}|${r.status}`}
              report={r}
              onChanged={onChanged}
              onOpenUser={onOpenUser}
            />
          ))}
        </div>
      </PagedList>
    </div>
  );
}

function ReportCard({
  report: r,
  onChanged,
  onOpenUser,
}: {
  report: AdminQuestionReportOut;
  onChanged: () => void;
  onOpenUser: (id: string) => void;
}) {
  const t = useTranslations("report.reasons");
  const [note, setNote] = useState(r.adminNote ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isOpen = r.status === "open";

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await updateAdminReport(
        r.id,
        isOpen ? { status: "resolved", adminNote: note } : { status: "open" },
      );
      onChanged();
    } catch (err) {
      setError(errorText(err, "Could not update this report."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          <Badge tone={isOpen ? "error" : "success"}>{t(r.reason)}</Badge>
          {r.user ? (
            <StudentButton
              name={r.user.name}
              email={r.user.email}
              onClick={() => onOpenUser(r.user!.id)}
            />
          ) : (
            <span className="text-xs text-muted">Deleted user</span>
          )}
        </span>
        <span className="text-xs text-muted">
          {formatDate(r.createdAt)}
          {r.resolvedAt && ` · Resolved ${formatDate(r.resolvedAt)}`}
        </span>
      </div>
      <StudentNote note={r.note} />
      <QuestionPreview question={r.question} />
      {!isOpen && r.adminNote && (
        <p className="text-xs text-muted">
          <strong>Admin note:</strong> {r.adminNote}
        </p>
      )}
      <ErrorNote>{error}</ErrorNote>
      <div className="flex flex-wrap gap-2">
        {isOpen && (
          <input
            aria-label="Admin note"
            placeholder="What did you fix? (optional)"
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className={cn(fieldClass, "h-9 min-w-48 flex-1 text-xs")}
          />
        )}
        <Button
          size="sm"
          variant={isOpen ? "primary" : "outline"}
          disabled={busy}
          onClick={() => void save()}
        >
          {busy && <Loader2 className="animate-spin" />}
          {isOpen ? "Mark resolved" : "Reopen"}
        </Button>
      </div>
    </Card>
  );
}
