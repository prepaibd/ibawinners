"use client";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Loader2,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { approveAdminPayment, listAdminPayments, rejectAdminPayment } from "@/lib/api/admin";
import { ApiError } from "@/lib/api/http";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AdminPaymentListOut, AdminPaymentRequestOut, PaymentStatus } from "@/types/api";
import { formatBillingPlan, type AdminTabProps } from "./admin-shared";

type StatusFilter = PaymentStatus | "all";

export function AdminPaymentsTab({ version, onChanged, onOpenUser }: AdminTabProps) {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("pending");
  const [paymentsData, setPaymentsData] = useState<AdminPaymentListOut | null>(null);
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [paymentsError, setPaymentsError] = useState<string | null>(null);
  const [busyPaymentId, setBusyPaymentId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fetchPayments = useCallback(async (filter: StatusFilter) => {
    setLoadingPayments(true);
    setPaymentsError(null);
    try {
      const data = await listAdminPayments({ status: filter, limit: 100 });
      setPaymentsData(data);
    } catch (err) {
      setPaymentsError(err instanceof ApiError ? err.message : "Failed to load payments.");
    } finally {
      setLoadingPayments(false);
    }
  }, []);

  // `version` changes after any admin edit, including approvals made here.
  useEffect(() => {
    void fetchPayments(statusFilter);
  }, [statusFilter, version, fetchPayments]);

  const handleApprove = async (payment: AdminPaymentRequestOut) => {
    setBusyPaymentId(payment.id);
    setPaymentsError(null);
    try {
      await approveAdminPayment(payment.id);
      onChanged();
    } catch (err) {
      setPaymentsError(err instanceof ApiError ? err.message : "Failed to approve payment.");
    } finally {
      setBusyPaymentId(null);
    }
  };

  const handleReject = async (paymentId: string) => {
    setBusyPaymentId(paymentId);
    setPaymentsError(null);
    try {
      await rejectAdminPayment(paymentId, rejectNote.trim() || undefined);
      setRejectingId(null);
      setRejectNote("");
      onChanged();
    } catch (err) {
      setPaymentsError(err instanceof ApiError ? err.message : "Failed to reject payment.");
    } finally {
      setBusyPaymentId(null);
    }
  };

  const copyTrx = (id: string, trx: string) => {
    void navigator.clipboard?.writeText(trx);
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
  };

  const counts = {
    pending: paymentsData?.pendingCount ?? 0,
    approved: paymentsData?.approvedCount ?? 0,
    rejected: paymentsData?.rejectedCount ?? 0,
    all:
      (paymentsData?.pendingCount ?? 0) +
      (paymentsData?.approvedCount ?? 0) +
      (paymentsData?.rejectedCount ?? 0),
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Payment Verifications</h1>
          <p className="mt-1 text-sm text-muted">
            Verify bKash & Nagad Send Money submissions and activate Premium plans.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={loadingPayments}
          onClick={() => void fetchPayments(statusFilter)}
        >
          <RefreshCw className={cn("size-3.5", loadingPayments && "animate-spin")} />
          Refresh
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {(["pending", "approved", "rejected", "all"] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={cn(
              "inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold capitalize transition-colors",
              statusFilter === st
                ? "border-primary bg-primary-tint text-primary"
                : "border-border bg-surface text-muted hover:bg-surface-2 hover:text-foreground",
            )}
          >
            <span>{st}</span>
            <span className="rounded-full bg-surface-2 px-1.5 py-0.5 text-[11px] tabular text-foreground">
              {counts[st]}
            </span>
          </button>
        ))}
      </div>

      {paymentsError && (
        <p role="alert" className="rounded-lg bg-error-tint px-4 py-3 text-sm text-error">
          {paymentsError}
        </p>
      )}

      {loadingPayments && !paymentsData ? (
        <div className="h-48 animate-pulse rounded-xl bg-surface-2" />
      ) : !paymentsData || paymentsData.items.length === 0 ? (
        <Card className="border-dashed p-10 text-center">
          <CreditCard className="mx-auto size-8 text-muted" aria-hidden="true" />
          <p className="mt-3 font-semibold">No {statusFilter === "all" ? "" : statusFilter} payments</p>
          <p className="mt-1 text-sm text-muted">
            New bKash and Nagad submissions will appear here automatically.
          </p>
        </Card>
      ) : (
        <div className="space-y-3">
          {paymentsData.items.map((p) => {
            const isBusy = busyPaymentId === p.id;
            const isRejectOpen = rejectingId === p.id;
            return (
              <Card key={p.id} className="p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                          type="button"
                          onClick={() => onOpenUser(p.userId)}
                          className="font-bold hover:text-primary hover:underline"
                        >
                          {p.userName}
                        </button>
                      <span className="text-xs text-muted">{p.userEmail}</span>
                      {p.status === "pending" && (
                        <Badge tone="accent">
                          <Clock className="size-3" /> Pending
                        </Badge>
                      )}
                      {p.status === "approved" && (
                        <Badge tone="success">
                          <CheckCircle2 className="size-3" /> Approved
                        </Badge>
                      )}
                      {p.status === "rejected" && (
                        <Badge tone="error">
                          <XCircle className="size-3" /> Rejected
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      Submitted {formatDate(p.createdAt)} · Current plan:{" "}
                      <strong className="uppercase text-foreground">{p.userPlan}</strong>
                      {p.userPlanRenewsAt && ` (until ${formatDate(p.userPlanRenewsAt)})`}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-display text-xl font-extrabold tabular">
                      ৳{p.amountBdt.toLocaleString()}
                    </p>
                    <p className="text-xs text-muted">{formatBillingPlan(p.plan)}</p>
                  </div>
                </div>

                <dl className="mt-4 grid gap-3 rounded-lg bg-surface-2/60 p-3 text-xs sm:grid-cols-3">
                  <div>
                    <dt className="text-muted">Method</dt>
                    <dd className="mt-0.5 font-bold">
                      {p.method === "bkash" ? "bKash" : "Nagad"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Sender Mobile</dt>
                    <dd className="mt-0.5 font-mono font-bold">{p.senderPhone}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Transaction ID</dt>
                    <dd className="mt-0.5 flex items-center gap-1.5 font-mono font-bold">
                      <span>{p.transactionId}</span>
                      <button
                        type="button"
                        onClick={() => copyTrx(p.id, p.transactionId)}
                        className="rounded p-0.5 text-muted hover:bg-surface hover:text-foreground"
                        title="Copy Transaction ID"
                      >
                        {copiedId === p.id ? (
                          <Check className="size-3.5 text-success" />
                        ) : (
                          <Copy className="size-3.5" />
                        )}
                      </button>
                    </dd>
                  </div>
                </dl>

                {p.reviewNote && (
                  <p className="mt-3 text-xs text-muted">
                    <strong>Note:</strong> {p.reviewNote}
                  </p>
                )}

                {p.grantedUntil && (
                  <p className="mt-2 text-xs text-success">
                    Premium granted until {formatDate(p.grantedUntil)}
                  </p>
                )}

                {p.status === "pending" && (
                  <div className="mt-4 border-t border-border pt-3">
                    {isRejectOpen ? (
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <input
                          type="text"
                          placeholder="Reason for rejection (optional, shown to student)"
                          value={rejectNote}
                          onChange={(e) => setRejectNote(e.target.value)}
                          className="h-9 flex-1 rounded-lg border border-border bg-surface px-3 text-xs outline-none focus:border-primary"
                        />
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setRejectingId(null);
                              setRejectNote("");
                            }}
                          >
                            Cancel
                          </Button>
                          <Button
                            size="sm"
                            className="bg-error text-white hover:bg-error/90"
                            disabled={isBusy}
                            onClick={() => void handleReject(p.id)}
                          >
                            {isBusy && <Loader2 className="size-3.5 animate-spin" />}
                            Confirm Reject
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          disabled={isBusy}
                          onClick={() => void handleApprove(p)}
                        >
                          {isBusy ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="size-3.5" />
                          )}
                          Approve & Activate Premium
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-error"
                          disabled={isBusy}
                          onClick={() => {
                            setRejectingId(p.id);
                            setRejectNote("");
                          }}
                        >
                          <XCircle className="size-3.5" />
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
