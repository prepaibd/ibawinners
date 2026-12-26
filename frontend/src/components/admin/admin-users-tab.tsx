"use client";
import { Loader2, Plus, Search } from "lucide-react";
import { useCallback, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import {
  createAdminUser,
  listAdminUsers,
  updateAdminUser,
  type AdminUserSort,
} from "@/lib/api/admin";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AdminUserListOut, AdminUserSummaryOut, Plan, Program } from "@/types/api";
import {
  ConfirmButton,
  ErrorNote,
  PagedList,
  Pills,
  PlanBadge,
  endOfDayIso,
  errorText,
  fieldClass,
  todayInputValue,
  useDebounced,
  usePagedList,
  type AdminTabProps,
} from "./admin-shared";

type Status = "active" | "inactive";

export function AdminUsersTab({ version, onChanged, onOpenUser }: AdminTabProps) {
  const [search, setSearch] = useState("");
  const [plan, setPlan] = useState<Plan | "all">("all");
  const [status, setStatus] = useState<Status | "all">("all");
  const [program, setProgram] = useState<Program | "all">("all");
  const [sort, setSort] = useState<AdminUserSort>("newest");
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const q = useDebounced(search);

  const load = useCallback(
    (offset: number) =>
      listAdminUsers({
        q,
        plan: plan === "all" ? undefined : plan,
        status: status === "all" ? undefined : status,
        program: program === "all" ? undefined : program,
        sort,
        offset,
      }),
    [q, plan, status, program, sort],
  );
  const list = usePagedList<AdminUserSummaryOut, AdminUserListOut>(load, version);
  const counts = list.page?.counts;
  const closeAdd = useCallback(() => setAdding(false), []);

  const setActive = async (user: AdminUserSummaryOut, isActive: boolean) => {
    setBusyId(user.id);
    setActionError(null);
    try {
      await updateAdminUser(user.id, { isActive });
      onChanged();
    } catch (err) {
      setActionError(errorText(err, "Could not update this user."));
    } finally {
      setBusyId(null);
    }
  };

  const stats: { label: string; value?: number; plan: Plan | "all"; status: Status | "all" }[] = [
    { label: "Total", value: counts?.total, plan: "all", status: "all" },
    { label: "Active", value: counts?.active, plan: "all", status: "active" },
    { label: "Inactive", value: counts?.inactive, plan: "all", status: "inactive" },
    { label: "Premium", value: counts?.premium, plan: "premium", status: "all" },
    { label: "Free", value: counts?.free, plan: "free", status: "all" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Users</h1>
          <p className="mt-1 text-sm text-muted">
            Add students, manage Premium plans and see what each one is stuck on.
          </p>
        </div>
        <Button size="sm" onClick={() => setAdding(true)}>
          <Plus /> Add User
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {stats.map((s) => {
          const selected = plan === s.plan && status === s.status;
          return (
            <button
              key={s.label}
              type="button"
              aria-pressed={selected}
              onClick={() => {
                setPlan(s.plan);
                setStatus(s.status);
              }}
              className={cn(
                "rounded-xl border px-3 py-2.5 text-left transition-colors",
                selected
                  ? "border-primary bg-primary-tint"
                  : "border-border bg-surface hover:bg-surface-2",
              )}
            >
              <span className="block text-xs text-muted">{s.label}</span>
              <span className="tabular text-xl font-bold">{s.value ?? "–"}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-52 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input
            type="search"
            aria-label="Search users"
            placeholder="Search name or email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={cn(fieldClass, "w-full pl-9")}
          />
        </div>
        <Pills
          label="Program"
          value={program}
          onChange={setProgram}
          options={[
            { value: "all", label: "All" },
            { value: "bba", label: "BBA" },
            { value: "mba", label: "MBA" },
          ]}
        />
        <select
          aria-label="Sort users"
          value={sort}
          onChange={(e) => setSort(e.target.value as AdminUserSort)}
          className={fieldClass}
        >
          <option value="newest">Newest first</option>
          <option value="last_login">Last login</option>
          <option value="name">Name</option>
          <option value="saved">Most saved</option>
          <option value="attempts">Most tests</option>
        </select>
      </div>

      <ErrorNote>{actionError}</ErrorNote>

      <PagedList list={list} empty="No users match these filters.">
        <Card className="divide-y divide-border overflow-hidden">
          {list.page?.items.map((u) => (
            <div
              key={u.id}
              className={cn(
                "flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-4 py-3",
                !u.isActive && "bg-surface-2/50",
              )}
            >
              <div className="min-w-0 flex-1 basis-64">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenUser(u.id)}
                    className="text-sm font-bold hover:text-primary hover:underline"
                  >
                    {u.name}
                  </button>
                  <PlanBadge user={u} />
                  {u.isAdmin && <Badge tone="primary">Admin</Badge>}
                  {!u.isActive && <Badge tone="error">Inactive</Badge>}
                </div>
                <p className="mt-0.5 break-all text-xs text-muted">{u.email}</p>
                <p className="mt-0.5 text-xs text-muted">
                  <span className="uppercase">{u.program}</span> · {u.savedQuestionsCount} saved ·{" "}
                  {u.attemptsCount} tests ·{" "}
                  {u.lastLoginAt ? `last login ${formatDate(u.lastLoginAt)}` : "never logged in"}
                </p>
              </div>
              <div className="flex gap-2">
                {!u.isAdmin &&
                  (u.isActive ? (
                    <ConfirmButton
                      size="sm"
                      variant="ghost"
                      disabled={busyId === u.id}
                      confirmLabel="Log out & deactivate?"
                      onConfirm={() => void setActive(u, false)}
                    >
                      Deactivate
                    </ConfirmButton>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busyId === u.id}
                      onClick={() => void setActive(u, true)}
                    >
                      Activate
                    </Button>
                  ))}
                <Button size="sm" variant="outline" onClick={() => onOpenUser(u.id)}>
                  Manage
                </Button>
              </div>
            </div>
          ))}
        </Card>
      </PagedList>

      {adding && (
        <AddUserDialog
          onClose={closeAdd}
          onCreated={(id) => {
            closeAdd();
            onChanged();
            onOpenUser(id);
          }}
        />
      )}
    </div>
  );
}

type Duration = "30" | "90" | "180" | "custom" | "lifetime";

function AddUserDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (userId: string) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [program, setProgram] = useState<Program>("mba");
  const [plan, setPlan] = useState<Plan>("free");
  const [duration, setDuration] = useState<Duration>("90");
  const [until, setUntil] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const premium = plan === "premium";
      const created = await createAdminUser({
        name,
        email,
        program,
        plan,
        durationDays:
          premium && duration !== "custom" && duration !== "lifetime"
            ? Number(duration)
            : undefined,
        planRenewsAt: premium && duration === "custom" ? endOfDayIso(until) : undefined,
      });
      onCreated(created.id);
    } catch (err) {
      setError(errorText(err, "Could not add this user."));
      setSaving(false);
    }
  };

  const label = "block space-y-1.5 text-sm font-semibold";
  return (
    <Dialog
      open
      onClose={onClose}
      title="Add user"
      description={
        <span className="text-sm">
          The student signs in with Google using this email and gets the plan you set here.
        </span>
      }
    >
      <form onSubmit={submit} className="mt-5 space-y-4">
        <label className={label}>
          <span>Name</span>
          <input
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={cn(fieldClass, "w-full font-normal")}
          />
        </label>
        <label className={label}>
          <span>Google account email</span>
          <input
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={cn(fieldClass, "w-full font-normal")}
          />
        </label>
        <div className="flex flex-wrap gap-x-8 gap-y-4">
          <div className={label}>
            <span>Program</span>
            <Pills
              label="Program"
              value={program}
              onChange={setProgram}
              options={[
                { value: "mba", label: "MBA" },
                { value: "bba", label: "BBA" },
              ]}
            />
          </div>
          <div className={label}>
            <span>Plan</span>
            <Pills
              label="Plan"
              value={plan}
              onChange={setPlan}
              options={[
                { value: "free", label: "Free" },
                { value: "premium", label: "Premium" },
              ]}
            />
          </div>
        </div>
        {plan === "premium" && (
          <div className={label}>
            <span>Premium lasts</span>
            <Pills
              label="Premium lasts"
              value={duration}
              onChange={setDuration}
              options={[
                { value: "30", label: "30 days" },
                { value: "90", label: "90 days" },
                { value: "180", label: "180 days" },
                { value: "custom", label: "Until date" },
                { value: "lifetime", label: "Lifetime" },
              ]}
            />
            {duration === "custom" && (
              <input
                required
                type="date"
                aria-label="Premium until"
                min={todayInputValue()}
                value={until}
                onChange={(e) => setUntil(e.target.value)}
                className={cn(fieldClass, "font-normal")}
              />
            )}
          </div>
        )}
        <ErrorNote>{error}</ErrorNote>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving && <Loader2 className="animate-spin" />}
            Add user
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
