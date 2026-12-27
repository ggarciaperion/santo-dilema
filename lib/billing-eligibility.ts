// lib/billing-eligibility.ts
//
// Centralized eligibility check for comprobante emission.
// Used by ALL emission routes to prevent:
//   - Emitting comprobantes for unpaid/undelivered orders
//   - Processing orders assigned to other cajas
//   - Re-emitting when an active comprobante already exists
//
// SUNAT timing (Art. 5 RCP):
//   - Prepaid: emit when payment confirmed (status=confirmed)
//   - Contraentrega: emit when delivered and payment received (status=delivered)
//   - Both: also valid when status=delivered (final state includes payment)

export const CONTRAENTREGA_METHODS = [
  "contraentrega",
  "contraentrega-efectivo",
  "contraentrega-yape-plin",
  "contraentrega-plin",
];

export const PREPAID_METHODS = [
  "anticipado",
  "tarjeta-mp",
  "yape",
  "plin",
  "efectivo-en-caja",
];

// Order statuses that indicate payment has NOT been confirmed yet
const UNCONFIRMED_STATUSES = new Set([
  "pending",
  "pendiente-verificacion",
  "programado",
]);

export type EligibilityResult =
  | { eligible: true }
  | { eligible: false; reason: string };

/**
 * Determines whether an order is eligible for comprobante emission.
 * This is the single source of truth for all emission routes.
 *
 * @param order      The order object from storage
 * @param cajaId     Optional: if provided, only allows orders from this caja (or unassigned)
 */
export function isEligibleForEmission(
  order: any,
  cajaId?: string
): EligibilityResult {
  if (!order) return { eligible: false, reason: "Pedido no encontrado" };

  const status       = order.status as string;
  const paymentMethod = order.paymentMethod as string;
  const existingComp  = order.comprobanteEmitido;

  // ── 1. Already has active comprobante ────────────────────────────────────
  if (existingComp && existingComp.estado !== "baja") {
    return {
      eligible: false,
      reason: `Comprobante ya emitido: ${existingComp.tipo} ${existingComp.serie}-${existingComp.numero}`,
    };
  }

  // ── 2. Cancelled orders never get comprobante ─────────────────────────────
  if (status === "cancelled") {
    return { eligible: false, reason: "Pedido cancelado" };
  }

  // ── 3. Orders in unconfirmed states are not eligible ──────────────────────
  if (UNCONFIRMED_STATUSES.has(status)) {
    return {
      eligible: false,
      reason: `Estado "${status}" no confirma pago — no procede emisión`,
    };
  }

  // ── 4. Payment-method-specific timing rules ──────────────────────────────
  // Contraentrega: payment occurs at delivery — only emit when delivered
  if (CONTRAENTREGA_METHODS.includes(paymentMethod)) {
    if (status !== "delivered") {
      return {
        eligible: false,
        reason: `Contraentrega requiere estado "delivered" (actual: "${status}")`,
      };
    }
  } else if (PREPAID_METHODS.includes(paymentMethod)) {
    // Prepaid: payment confirmed when status becomes confirmed/en-camino/delivered
    const confirmedStatuses = ["confirmed", "en-camino", "delivered"];
    if (!confirmedStatuses.includes(status)) {
      return {
        eligible: false,
        reason: `Pago anticipado requiere estado confirmed/en-camino/delivered (actual: "${status}")`,
      };
    }
  } else {
    // Unknown payment method — allow if status is at least confirmed
    const allowedStatuses = ["confirmed", "en-camino", "delivered"];
    if (!allowedStatuses.includes(status)) {
      return {
        eligible: false,
        reason: `Método de pago "${paymentMethod}" requiere estado confirmed/en-camino/delivered (actual: "${status}")`,
      };
    }
  }

  // ── 5. Caja association check ─────────────────────────────────────────────
  // If cajaId provided, only process orders assigned to this caja OR unassigned
  if (cajaId) {
    const orderCajaId = order.cajaId as string | undefined;
    if (orderCajaId && orderCajaId !== cajaId) {
      return {
        eligible: false,
        reason: `Pedido pertenece a caja "${orderCajaId}", no a "${cajaId}"`,
      };
    }
  }

  return { eligible: true };
}
