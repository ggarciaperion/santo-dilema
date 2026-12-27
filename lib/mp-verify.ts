// lib/mp-verify.ts
// Verificación backend de pagos Mercado Pago.
// Reutiliza MP_ACCESS_TOKEN (mismo usado en mercadopago/route.ts para preferencias).
// Nunca confiar en mpStatus que viene del redirect del navegador — verificar server-side.

import { MercadoPagoConfig, Payment } from "mercadopago";

export type MPVerifyResult =
  | { verified: true;  status: "approved"; amount: number; currency: string; externalRef: string | null }
  | { verified: false; reason: string; retriable: boolean };

export async function verifyMPPayment(
  mpPaymentId: string,
  expectedAmount?: number,
  expectedExternalRef?: string,
): Promise<MPVerifyResult> {
  const accessToken = process.env.MP_ACCESS_TOKEN ?? process.env.MERCADOPAGO_ACCESS_TOKEN;
  if (!accessToken) {
    return { verified: false, reason: "MP_ACCESS_TOKEN no configurado — no se puede verificar", retriable: false };
  }
  if (!mpPaymentId || mpPaymentId === "undefined" || mpPaymentId === "null" || mpPaymentId === "") {
    return { verified: false, reason: "mpPaymentId inválido o ausente", retriable: false };
  }

  try {
    const client = new MercadoPagoConfig({ accessToken });
    const paymentApi = new Payment(client);
    const payment = await paymentApi.get({ id: mpPaymentId });

    if (!payment) {
      return { verified: false, reason: "Pago no encontrado en Mercado Pago", retriable: false };
    }

    if (payment.status !== "approved") {
      return {
        verified: false,
        reason:   `MP estado: ${payment.status} (${payment.status_detail ?? "sin detalle"})`,
        retriable: false,
      };
    }

    // Defecto 1A: Currency must be PEN — reject USD or any foreign currency
    if (payment.currency_id && payment.currency_id !== "PEN") {
      return {
        verified: false,
        reason:   `Moneda inválida: ${payment.currency_id}. Solo se aceptan pagos en PEN.`,
        retriable: false,
      };
    }

    // Amount check with ±0.02 PEN tolerance
    if (expectedAmount !== undefined && payment.transaction_amount !== undefined) {
      const diff = Math.abs(payment.transaction_amount - expectedAmount);
      if (diff > 0.02) {
        return {
          verified: false,
          reason:   `Importe no coincide: esperado S/${expectedAmount.toFixed(2)}, recibido S/${payment.transaction_amount.toFixed(2)}`,
          retriable: false,
        };
      }
    }

    // Defecto 1A: external_reference check — payment must belong to the expected order context
    if (expectedExternalRef && payment.external_reference !== expectedExternalRef) {
      return {
        verified: false,
        reason:   `external_reference no coincide: esperado "${expectedExternalRef}", recibido "${payment.external_reference ?? "nulo"}"`,
        retriable: false,
      };
    }

    return {
      verified:    true,
      status:      "approved",
      amount:      payment.transaction_amount ?? 0,
      currency:    payment.currency_id ?? "PEN",
      externalRef: payment.external_reference ?? null,
    };
  } catch (err: any) {
    const isRetriable = err?.status === 429 || err?.status === 503 || err?.code === "ECONNRESET" || err?.code === "ETIMEDOUT";
    return {
      verified:  false,
      reason:    err?.message ?? "Error consultando Mercado Pago",
      retriable: isRetriable,
    };
  }
}
