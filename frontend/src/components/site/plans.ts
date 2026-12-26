import type { BillingPlan } from "@/types/api";

/**
 * Manual bKash & Nagad Send Money checkout is enabled.
 * Users submit their transaction ID, amount, and sender phone for admin verification.
 */
export const PAYMENTS_ENABLED: boolean = true;

export interface BillingPlanInfo {
  id: BillingPlan;
  priceBdt: number;
  durationDays: number;
  durationMonths: number;
}

export const BILLING_PLANS: Record<BillingPlan, BillingPlanInfo> = {
  quarterly: {
    id: "quarterly",
    priceBdt: 799,
    durationDays: 90,
    durationMonths: 3,
  },
  halfyear: {
    id: "halfyear",
    priceBdt: 1499,
    durationDays: 180,
    durationMonths: 6,
  },
};

export function isBillingPlan(value: string): value is BillingPlan {
  return value === "quarterly" || value === "halfyear";
}
