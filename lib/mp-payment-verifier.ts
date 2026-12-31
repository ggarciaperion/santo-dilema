import { getMpAccessToken } from "./mp-config";

export interface MpPaymentVerification {
  id: string | number;
  status: "approved" | "pending" | "in_process" | "rejected" | "cancelled";
  status_detail: string;
  transaction_amount: number;
  currency_id: string;
  external_reference: string | null;
  payment_method_id: string;
  collector_id: number; // ID of the receiving merchant account
}

export async function verifyPaymentFromMp(paymentId: string): Promise<MpPaymentVerification> {
  const token = getMpAccessToken();
  if (!token) throw new Error("MP token not configured");

  const res = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(`MP payment fetch failed: ${res.status} ${JSON.stringify(err)}`);
  }

  const data = await res.json();
  return {
    id: data.id,
    status: data.status,
    status_detail: data.status_detail,
    transaction_amount: data.transaction_amount,
    currency_id: data.currency_id,
    external_reference: data.external_reference ?? null,
    payment_method_id: data.payment_method_id,
    collector_id: data.collector_id ?? 0,
  };
}

/**
 * Verify payment amount matches expected within integer centavo precision.
 * Zero tolerance — partial payments must NOT be treated as full payment.
 * Note: tolerance param kept for backward compat but should be 0 for new callers.
 */
export function isAmountMatch(serverAmount: number, mpAmount: number, tolerance = 0): boolean {
  const serverCentavos = Math.round(serverAmount * 100);
  const mpCentavos     = Math.round(mpAmount * 100);
  return Math.abs(serverCentavos - mpCentavos) <= Math.round(tolerance * 100);
}

/**
 * Validate that the payment was collected by the expected merchant.
 * Returns true if MP_COLLECTOR_ID is not configured (skips check).
 */
export function validateCollector(verification: MpPaymentVerification): boolean {
  const expectedId = process.env.MP_COLLECTOR_ID;
  if (!expectedId) return true; // Not configured — skip check
  return verification.collector_id === Number(expectedId);
}
