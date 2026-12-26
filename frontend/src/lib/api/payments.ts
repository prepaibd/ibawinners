import { apiGet, apiPost } from "./http";
import type { PaymentConfigOut, PaymentRequestOut, SubmitPaymentPayload } from "@/types/api";

export function getPaymentConfig(): Promise<PaymentConfigOut> {
  return apiGet<PaymentConfigOut>("/payments/config");
}

export function listMyPayments(): Promise<PaymentRequestOut[]> {
  return apiGet<PaymentRequestOut[]>("/payments/mine");
}

export function submitPayment(payload: SubmitPaymentPayload): Promise<PaymentRequestOut> {
  return apiPost<PaymentRequestOut>("/payments", payload);
}
