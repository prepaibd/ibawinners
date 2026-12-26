"use client";
import { CreditCard, FileText, MessageSquareWarning, ShieldAlert, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";
import { AppWorkspaceShell } from "@/components/app/app-workspace-shell";
import { useSidebarDrawer } from "@/components/app/sidebar-drawer-context";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { listAdminPayments, listAdminReports } from "@/lib/api/admin";
import { useAppState, useHydrated } from "@/lib/store/app-store";
import { cn } from "@/lib/utils";
import { AdminIssuesTab } from "./admin-issues-tab";
import { AdminPapersTab } from "./admin-papers-tab";
import { AdminPaymentsTab } from "./admin-payments-tab";
import { AdminUserDrawer } from "./admin-user-drawer";
import { AdminUsersTab } from "./admin-users-tab";

const TABS = [
  { key: "users", label: "Users", Icon: Users },
  { key: "issues", label: "Student Issues", Icon: MessageSquareWarning },
  { key: "payments", label: "Payments", Icon: CreditCard },
  { key: "papers", label: "Papers Access", Icon: FileText },
] as const;

type AdminTab = (typeof TABS)[number]["key"];

export function AdminView() {
  const hydrated = useHydrated();
  const isAdmin = useAppState((s) => s.user?.isAdmin ?? false);
  const { setDrawerOpen } = useSidebarDrawer();
  const [tab, setTab] = useState<AdminTab>("users");
  const [openUserId, setOpenUserId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [todo, setTodo] = useState({ payments: 0, issues: 0 });

  const onChanged = useCallback(() => setVersion((v) => v + 1), []);
  const closeUser = useCallback(() => setOpenUserId(null), []);

  // Sidebar badges: work waiting in tabs that may not be open.
  useEffect(() => {
    if (!hydrated || !isAdmin) return;
    let stale = false;
    Promise.all([
      listAdminPayments({ status: "pending", limit: 1 }),
      listAdminReports({ status: "open", limit: 1 }),
    ])
      .then(([p, r]) => {
        if (!stale) setTodo({ payments: p.pendingCount, issues: r.openCount });
      })
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [hydrated, isAdmin, version, tab]);

  const sidebar = isAdmin && (
    <nav aria-label="Admin sections" className="space-y-1">
      {TABS.map(({ key, label, Icon }) => {
        const count = key === "payments" || key === "issues" ? todo[key] : 0;
        return (
          <button
            key={key}
            type="button"
            aria-current={tab === key ? "page" : undefined}
            onClick={() => {
              setTab(key);
              setDrawerOpen(false);
            }}
            className={cn(
              "flex min-h-9 w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors",
              tab === key ? "bg-primary-tint text-primary" : "text-foreground hover:bg-surface-2",
            )}
          >
            <span className="flex items-center gap-2">
              <Icon className="size-3.5" aria-hidden="true" />
              {label}
            </span>
            {count > 0 && (
              <Badge tone="accent" className="px-1.5 py-0 text-[10px]">
                {count}
              </Badge>
            )}
          </button>
        );
      })}
    </nav>
  );

  const tabProps = { version, onChanged, onOpenUser: setOpenUserId };
  let content: React.ReactNode;
  if (!hydrated) {
    content = <div className="h-96 animate-pulse rounded-xl bg-surface-2" />;
  } else if (!isAdmin) {
    content = (
      <Card className="mx-auto max-w-lg p-8 text-center">
        <ShieldAlert className="mx-auto size-10 text-error" aria-hidden="true" />
        <h1 className="mt-4 text-xl font-bold">Admin access required</h1>
        <p className="mt-2 text-sm text-muted">
          This page is restricted to configured IBA Winners administrators.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/dashboard" className={buttonVariants({ variant: "outline" })}>
            Back to dashboard
          </Link>
        </div>
      </Card>
    );
  } else {
    content = (
      <>
        {tab === "users" && <AdminUsersTab {...tabProps} />}
        {tab === "issues" && <AdminIssuesTab {...tabProps} openReports={todo.issues} />}
        {tab === "payments" && <AdminPaymentsTab {...tabProps} />}
        {tab === "papers" && <AdminPapersTab />}
        {openUserId && (
          <AdminUserDrawer
            key={openUserId}
            userId={openUserId}
            onClose={closeUser}
            onChanged={onChanged}
          />
        )}
      </>
    );
  }

  return (
    <AppWorkspaceShell sidebarTitle="Admin Panel" collapsedLabel="Admin" sidebar={sidebar}>
      {content}
    </AppWorkspaceShell>
  );
}
