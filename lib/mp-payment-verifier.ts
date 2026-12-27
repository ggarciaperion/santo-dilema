import { getMpAccessToken } from "./mp-config";

export interface MpPaymentVerification {
  id: string | number;
  status: "approved" | "pending" | "in_process" | "rejected" | "cancelled";
  status_detail: string;
  transaction_amount: number;
  currency_id: string;
  external_reference: string | null;
  payment_method_id: string;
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
  };
}

export function isAmountMatch(serverAmount: number, mpAmount: number, tolerance = 0.02): boolean {
  return Math.abs(serverAmount - mpAmount) <= tolerance;
}
