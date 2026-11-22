export const PLANS = {
  monthly: { price: 299, months: 1 },
  halfyear: { price: 1499, months: 6 },
} as const;
export type PlanId = keyof typeof PLANS;
