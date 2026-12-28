/**
 * Mercado Pago webhook / IPN handler.
 *
 * MP retries the notification if it doesn't receive HTTP 200 within ~500ms.
 * Strategy: respond 200 immediately, then process asynchronously.
 * If processing fails, the event is logged and can be reconciled later.
 *
 * Authentication: MP IPN does not use HMAC signatures in most Peru integrations.
 * We validate by fetching the payment directly from the MP API (server-side).
 * We NEVER trust payment status from the notification body.
 */
import { NextRequest, NextResponse } from "next/server";
import { verifyPaymentFromMp } from "@/lib/mp-payment-verifier";
import { storage } from "@/lib/storage";
import { emitirComprobanteOrder } from "@/lib/billing-order-service";

// Deduplicate webhook events within the same process lifetime (best-effort).
const processedEvents = new Set<string>();

export async function POST(req: NextRequest) {
  let body: any = {};
  try {
    body = await req.json();
  } catch {
    // malformed body — still return 200 to avoid MP retrying with same bad payload
    return NextResponse.json({ received: true });
  }

  const { type, data, action } = body;

  // MP sends "payment.created", "payment.updated" etc as `action` in Webhooks API v2,
  // or `type: "payment"` in classic IPN. Handle both.
  const isPaymentEvent =
    type === "payment" ||
    (typeof action === "string" && action.startsWith("payment."));

  if (!isPaymentEvent || !data?.id) {
    return NextResponse.json({ received: true });
  }

  const rawId = String(data.id);

  // Dedup: same event ID arriving twice (MP retries)
  if (processedEvents.has(rawId)) {
    console.log(`[WEBHOOK] Duplicate event for paymentId=${rawId} — skipped`);
    return NextResponse.json({ received: true });
  }
  processedEvents.add(rawId);
  // Prune old entries if Set grows too large
  if (processedEvents.size > 1000) processedEvents.clear();

  // Respond immediately — process in background
  processPaymentEvent(rawId).catch((err) =>
    console.error("[WEBHOOK ASYNC ERROR]", err?.message)
  );

  return NextResponse.json({ received: true });
}

async function processPaymentEvent(rawPaymentId: string): Promise<void> {
  // Always verify from server — never trust the notification body
  let payment: Awaited<ReturnType<typeof verifyPaymentFromMp>>;
  try {
    payment = await verifyPaymentFromMp(rawPaymentId);
  } catch (err: any) {
    console.error(`[WEBHOOK] Could not verify paymentId=${rawPaymentId}:`, err.message);
    // Cannot verify — log for manual reconciliation
    return;
  }

  const paymentId = String(payment.id);
  const allOrders = await storage.getOrders();
  const order = (allOrders as any[]).find(
    (o: any) =>
      o.mpPaymentId === paymentId ||
      (payment.external_reference && o.mpExternalRef === payment.external_reference)
  );

  if (!order) {
    // Payment received before order was created (race) or orphaned payment.
    // Log for manual reconciliation via GET /api/admin/mp-reconcile.
    console.warn(
      `[WEBHOOK] No order found for mpPaymentId=${paymentId} externalRef=${payment.external_reference ?? "none"}`
    );
    return;
  }

  const prevOperationalStatus = order.status;
  const prevPaymentStatus = order.paymentStatus ?? order.mpStatus;

  // Only process transitions from payment_pending or unverified states
  if (prevPaymentStatus === "approved" && prevOperationalStatus !== "payment_pending") {
    console.log(`[WEBHOOK] Order ${order.id} already approved — no update needed`);
    return;
  }

  if (payment.status === "approved") {
    // Transition to confirmed: operator-visible, ready to prepare
    await storage.updateOrder(order.id, {
      status: "confirmed",
      paymentStatus: "approved",
      mpStatus: "approved",
      mpVerifiedAt: new Date().toISOString(),
      mpVerificado: true,
    } as any);
    console.log(`[WEBHOOK] Payment ${paymentId} approved → order ${order.id}: payment_pending → confirmed`);

    // Auto-emit comprobante (in BILLING_MODE=mock, only records intent)
    emitirComprobanteOrder(order.id).catch((e: Error) =>
      console.error("[WEBHOOK] Auto-emit failed:", e.message)
    );
  } else if (payment.status === "rejected" || payment.status === "cancelled") {
    await storage.updateOrder(order.id, {
      status: "cancelado",
      paymentStatus: payment.status,
      mpStatus: payment.status,
      mpVerifiedAt: new Date().toISOString(),
    } as any);
    console.log(`[WEBHOOK] Payment ${paymentId} ${payment.status} → order ${order.id} cancelled`);
  } else if (payment.status === "in_process" || payment.status === "pending") {
    // Still pending — keep payment_pending status, just update timestamp
    await storage.updateOrder(order.id, {
      paymentStatus: payment.status,
      mpVerifiedAt: new Date().toISOString(),
    } as any);
    console.log(`[WEBHOOK] Payment ${paymentId} still ${payment.status} — order ${order.id} remains payment_pending`);
  }
}
