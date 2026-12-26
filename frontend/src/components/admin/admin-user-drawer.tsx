"use client";
import { Loader2, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  deleteAdminUser,
  getAdminUserDetail,
  listAdminUserSavedQuestions,
  updateAdminUser,
} from "@/lib/api/admin";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type {
  AdminSavedQuestionEntryOut,
  AdminSavedQuestionListOut,
  AdminUpdateUserPayload,
  AdminUserDetailOut,
  PaymentStatus,
  Program,
} from "@/types/api";
import {
  ConfirmButton,
  ErrorNote,
  PagedList,
  Pills,
  PlanBadge,
  QuestionPreview,
  StudentNote,
  VerdictBadge,
  endOfDayIso,
  errorText,
  fieldClass,
  formatBillingPlan,
  todayInputValue,
  usePagedList,
} from "./admin-shared";
import { useSubjects } from "./admin-question-filters";

const PAYMENT_TONE: Record<PaymentStatus, "accent" | "success" | "error"> = {
  pending: "accent",
  approved: "success",
  rejected: "error",
};

/** Everything about one student. `onClose` must be stable (Dialog re-focuses when it changes). */
export function AdminUserDrawer({
  userId,
  onClose,
  onChanged,
}: {
  userId: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [user, setUser] = useState<AdminUserDetailOut | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stale = false;
    getAdminUserDetail(userId)
      .then((u) => !stale && setUser(u))
      .catch((err) => !stale && setError(errorText(err, "Could not load this user.")));
    return () => {
      stale = true;
    };
  }, [userId]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      onChanged();
    } catch (err) {
      setError(errorText(err, "Could not save this change."));
    } finally {
      setBusy(false);
    }
  };
  const update = (body: AdminUpdateUserPayload) =>
    run(async () => setUser(await updateAdminUser(userId, body)));
  const remove = () =>
    run(async () => {
      await deleteAdminUser(userId);
      onClose();
    });

  return (
    <Dialog
      open
      onClose={onClose}
      title={user?.name ?? "Student"}
      description={user && <span className="break-all text-sm">{user.email}</span>}
      className="relative sm:max-w-3xl"
    >
      <Button
        variant="ghost"
        size="icon"
        aria-label="Close"
        className="absolute right-3 top-3"
        onClick={onClose}
      >
        <X />
      </Button>
      <div className="mt-4 space-y-7">
        {/* Sticky, so an error from any section stays in view. */}
        {error && (
          <div className="sticky top-0 z-10">
            <ErrorNote>{error}</ErrorNote>
          </div>
        )}
        {!user && !error && <div className="h-72 animate-pulse rounded-xl bg-surface-2" />}
        {user && (
          <>
            <Overview user={user} />
            <PlanControls user={user} busy={busy} onUpdate={update} />
            <SavedQuestions userId={userId} />
            <Payments user={user} />
            <AccountControls
              key={`${user.name}|${user.program}`}
              user={user}
              busy={busy}
              onUpdate={update}
              onDelete={remove}
            />
          </>
        )}
      </div>
    </Dialog>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-bold">{title}</h3>
      {children}
    </section>
  );
}

function Overview({ user }: { user: AdminUserDetailOut }) {
  const stats = [
    ["Saved questions", user.savedQuestionsCount],
    ["Saved topics", user.savedTopicsCount],
    ["Saved words", user.savedTermsCount],
    ["Tests taken", user.attemptsCount],
    ["Practised", user.practiceSolvedCount],
    ["Wrong answers", user.wrongAnswersCount],
  ] as const;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <PlanBadge user={user} />
        <Badge tone={user.isActive ? "success" : "error"}>
          {user.isActive ? "Active" : "Inactive"}
        </Badge>
        <Badge tone="neutral" className="uppercase">
          {user.program}
        </Badge>
        {user.isAdmin && <Badge tone="primary">Admin</Badge>}
      </div>
      <p className="text-xs text-muted">
        Joined {formatDate(user.createdAt)} ·{" "}
        {user.lastLoginAt ? `Last login ${formatDate(user.lastLoginAt)}` : "Never logged in"}
      </p>
      <dl className="grid grid-cols-3 gap-x-3 gap-y-2 rounded-lg bg-surface-2/60 p-3 sm:grid-cols-6">
        {stats.map(([label, value]) => (
          <div key={label}>
            <dt className="text-[11px] text-muted">{label}</dt>
            <dd className="tabular font-bold">{value}</dd>
          </div>
        ))}
      </dl>
      {user.weakTopics.length > 0 && (
        <div className="text-xs">
          <p className="mb-1.5 font-semibold">Weakest topics</p>
          <ul className="flex flex-wrap gap-1.5">
            {user.weakTopics.map((t) => (
              <li key={t.topicId}>
                <Badge tone={t.accuracy < 50 ? "error" : "neutral"}>
                  {t.topicName} · {Math.round(t.accuracy)}% of {t.attempted}
                </Badge>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

interface ControlProps {
  user: AdminUserDetailOut;
  busy: boolean;
  onUpdate: (body: AdminUpdateUserPayload) => void;
}

function PlanControls({ user, busy, onUpdate }: ControlProps) {
  const [until, setUntil] = useState("");
  const premium = user.effectivePlan === "premium";
  const lifetime = premium && !user.planRenewsAt;
  const hint = lifetime
    ? "Lifetime Premium. Picking a length replaces it, counted from today."
    : premium
      ? "Days are added to the current expiry date."
      : "Pick a length to upgrade, counted from today.";
  return (
    <Section title="Plan">
      <p className="text-xs text-muted">{hint}</p>
      <div className="flex flex-wrap gap-2">
        {[30, 90, 180].map((days) => (
          <Button
            key={days}
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => onUpdate({ durationDays: days })}
          >
            {premium && !lifetime ? `+${days} days` : `${days} days`}
          </Button>
        ))}
        {!lifetime && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => onUpdate({ clearPlanExpiry: true })}
          >
            Lifetime
          </Button>
        )}
        {(premium || user.planRenewsAt) && (
          <ConfirmButton
            size="sm"
            variant="outline"
            disabled={busy}
            confirmLabel="End Premium now?"
            onConfirm={() => onUpdate({ plan: "free" })}
          >
            {premium ? "Switch to Free" : "Clear expired plan"}
          </ConfirmButton>
        )}
      </div>
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          onUpdate({ planRenewsAt: endOfDayIso(until) });
        }}
      >
        <input
          required
          type="date"
          aria-label="Premium until"
          min={todayInputValue()}
          value={until}
          onChange={(e) => setUntil(e.target.value)}
          className={cn(fieldClass, "h-9")}
        />
        <Button type="submit" size="sm" variant="outline" disabled={busy || !until}>
          Set exact expiry
        </Button>
        {busy && <Loader2 className="size-4 animate-spin text-muted" aria-label="Saving" />}
      </form>
    </Section>
  );
}

function SavedQuestions({ userId }: { userId: string }) {
  const [subject, setSubject] = useState("");
  const [hasNote, setHasNote] = useState(false);
  const subjects = useSubjects();
  const load = useCallback(
    (offset: number) =>
      listAdminUserSavedQuestions(userId, { subject, hasNote, limit: 10, offset }),
    [userId, subject, hasNote],
  );
  const list = usePagedList<AdminSavedQuestionEntryOut, AdminSavedQuestionListOut>(load, 0);
  return (
    <Section title="Saved questions">
      <div className="flex flex-wrap items-center gap-3">
        <select
          aria-label="Subject"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          className={cn(fieldClass, "h-9")}
        >
          <option value="">All subjects</option>
          {subjects.map((s) => (
            <option key={s.id} value={s.slug}>
              {s.name}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-xs font-semibold">
          <input
            type="checkbox"
            checked={hasNote}
            onChange={(e) => setHasNote(e.target.checked)}
            className="size-4 accent-[var(--primary)]"
          />
          Only with notes
        </label>
      </div>
      <PagedList
        list={list}
        empty={
          subject || hasNote ? "No saved questions match." : "This student has not saved a question."
        }
      >
        <ul className="divide-y divide-border rounded-xl border border-border">
          {list.page?.items.map((entry) => (
            <li key={entry.bookmarkId} className="space-y-2.5 p-4">
              <div className="flex flex-wrap items-center gap-2">
                <VerdictBadge result={entry.studentLastResult} />
                <span className="text-xs text-muted">Saved {formatDate(entry.createdAt)}</span>
              </div>
              <StudentNote note={entry.note} />
              <QuestionPreview question={entry.question} />
            </li>
          ))}
        </ul>
      </PagedList>
    </Section>
  );
}

function Payments({ user }: { user: AdminUserDetailOut }) {
  if (user.payments.length === 0) return null;
  return (
    <Section title="Payments">
      <ul className="divide-y divide-border rounded-xl border border-border text-xs">
        {user.payments.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
            <span>
              <strong className="tabular">৳{p.amountBdt.toLocaleString()}</strong> ·{" "}
              {formatBillingPlan(p.plan)} · {p.method === "bkash" ? "bKash" : "Nagad"} ·{" "}
              <span className="font-mono">{p.transactionId}</span>
            </span>
            <span className="flex items-center gap-2 text-muted">
              {formatDate(p.createdAt)}
              <Badge tone={PAYMENT_TONE[p.status]} className="capitalize">
                {p.status}
              </Badge>
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function AccountControls({
  user,
  busy,
  onUpdate,
  onDelete,
}: ControlProps & { onDelete: () => void }) {
  const [name, setName] = useState(user.name);
  const [program, setProgram] = useState<Program>(user.program);
  const [typedEmail, setTypedEmail] = useState("");
  const dirty = name.trim() !== user.name || program !== user.program;
  const canDelete = typedEmail.trim().toLowerCase() === user.email.toLowerCase();
  return (
    <Section title="Account">
      <form
        className="flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          onUpdate({ name, program });
        }}
      >
        <input
          required
          maxLength={100}
          aria-label="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={cn(fieldClass, "h-9 min-w-48 flex-1")}
        />
        <Pills
          label="Program"
          value={program}
          onChange={setProgram}
          options={[
            { value: "mba", label: "MBA" },
            { value: "bba", label: "BBA" },
          ]}
        />
        <Button type="submit" size="sm" disabled={busy || !dirty || !name.trim()}>
          Save
        </Button>
      </form>

      {user.isAdmin ? (
        <p className="text-xs text-muted">
          Administrator accounts cannot be deactivated or deleted here.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-4">
            <p className="text-xs text-muted">
              {user.isActive
                ? "Deactivating logs the student out on every device and blocks sign-in. Nothing is deleted."
                : "This account cannot sign in. Reactivating restores access with all data intact."}
            </p>
            {user.isActive ? (
              <ConfirmButton
                size="sm"
                variant="outline"
                disabled={busy}
                confirmLabel="Log out & deactivate?"
                onConfirm={() => onUpdate({ isActive: false })}
              >
                Deactivate
              </ConfirmButton>
            ) : (
              <Button size="sm" disabled={busy} onClick={() => onUpdate({ isActive: true })}>
                Reactivate
              </Button>
            )}
          </div>
          <form
            className="space-y-3 rounded-xl border border-error/40 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (canDelete) onDelete();
            }}
          >
            <p className="text-xs text-muted">
              <strong className="text-error">Delete permanently.</strong> Removes the account with
              its tests, practice, saved items, AI chats and payment records. This cannot be undone.
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                aria-label="Type the student's email to confirm"
                placeholder={`Type ${user.email} to confirm`}
                autoComplete="off"
                value={typedEmail}
                onChange={(e) => setTypedEmail(e.target.value)}
                className={cn(fieldClass, "h-9 min-w-48 flex-1")}
              />
              <Button
                type="submit"
                size="sm"
                className="bg-error text-white hover:bg-error/90"
                disabled={busy || !canDelete}
              >
                <Trash2 /> Delete user
              </Button>
            </div>
          </form>
        </>
      )}
    </Section>
  );
}
