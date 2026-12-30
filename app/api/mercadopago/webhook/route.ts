/**
 * Mercado Pago webhook / IPN handler.
 *
 * Supports both Webhooks API v2 (x-signature HMAC) and legacy IPN.
 * Strategy: respond 200 immediately (MP retries on non-200), process async.
 *
 * Authentication:
 *   - Webhooks v2: validates x-signature header (HMAC-SHA256) when MP_WEBHOOK_SECRET set
 *   - IPN legacy: no signature; validation is via server-side payment fetch from MP API
 *   - We NEVER trust payment status from the notification body
 *
 * To configure: set MP_WEBHOOK_SECRET from MP panel → Your integrations → Webhooks
 */
import { NextRequest, NextResponse } from "next/server";
import { createHmac } from "crypto";
import { verifyPaymentFromMp } from "@/lib/mp-payment-verifier";
import { storage } from "@/lib/storage";
import { emitirComprobanteOrder } from "@/lib/billing-order-service";
import { getPaymentIntent } from "@/lib/mp-payment-intent";
import { redis } from "@/lib/redis-config";

/**
 * Validate Mercado Pago Webhooks v2 HMAC signature.
 * Template: "id:{data.id};request-id:{x-request-id};ts:{ts}"
 * Secret: MP_WEBHOOK_SECRET from env (configure in MP panel)
 *
 * @returns "ok" | "no_secret" | "missing_signature" | "missing_request_id" | "invalid"
 */
export type SignatureResult = "ok" | "no_secret" | "missing_signature" | "missing_request_id" | "invalid";

export function validateMpWebhookSignature(
  xSignature: string | null,
  xRequestId: string | null,
  dataId: string,
  secret: string | undefined
): SignatureResult {
  if (!secret) return "no_secret"; // No secret configured → caller decides
  if (!xSignature) return "missing_signature"; // Secret configured but no signature → reject
  if (!xRequestId) return "missing_request_id";

  // Parse "ts=1234567890,v1=abc123..."
  const parts: Record<string, string> = {};
  for (const part of xSignature.split(",")) {
    const [k, v] = part.split("=");
    if (k && v) parts[k.trim()] = v.trim();
  }
  const { ts, v1 } = parts;
  if (!ts || !v1) return "invalid";

  const template = `id:${dataId};request-id:${xRequestId};ts:${ts}`;
  const expected = createHmac("sha256", secret).update(template).digest("hex");

  return v1 === expected ? "ok" : "invalid";
}

// Deduplicate webhook events within the same process lifetime (best-effort).
const processedEvents = new Set<string>();

export async function POST(req: NextRequest) {
  let body: any = {};
  let rawBody = "";
  try {
    rawBody = await req.text();
    body = JSON.parse(rawBody);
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

  // Validate webhook signature (Webhooks v2) if secret is configured
  const webhookSecret = process.env.MP_WEBHOOK_SECRET;
  const xSignature = req.headers.get("x-signature");
  const xRequestId = req.headers.get("x-request-id");
  const sigResult = validateMpWebhookSignature(xSignature, xRequestId, rawId, webhookSecret);

  if (sigResult === "missing_signature") {
    console.warn(`[WEBHOOK] No x-signature header but MP_WEBHOOK_SECRET is configured — rejected`);
    return NextResponse.json({ received: true, processed: false, reason: "signature_required" });
  }
  if (sigResult === "missing_request_id" || sigResult === "invalid") {
    console.warn(`[WEBHOOK] Signature check failed (${sigResult}) for paymentId=${rawId} — rejected`);
    return NextResponse.json({ received: true, processed: false, reason: "signature_invalid" });
  }
  // sigResult === "ok" (valid signature) or "no_secret" (dev/IPN mode without secret)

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
    // No matching order: attempt recovery via payment intent cartSnapshot
    if (payment.status === "approved" && payment.external_reference) {
      await attemptWebhookOrderRecovery(paymentId, payment);
    } else {
      console.warn(
        `[WEBHOOK] No order found for mpPaymentId=${paymentId} externalRef=${payment.external_reference ?? "none"}`
      );
    }
    return;
  }

  const prevOperationalStatus = order.status;
  const prevPaymentStatus = order.paymentStatus ?? order.mpStatus;

  // Only process transitions from payment_pending or unverified states
  if (prevPaymentStatus === "approved" && prevOperationalStatus !== "payment_pending") {
    console.log(`[WEBHOOK] Order ${order.id} already approved — no update needed`);
    return;
  }

  // Guard: currency must be PEN before confirming any payment
  if (payment.currency_id !== "PEN") {
    console.warn(
      `[WEBHOOK] Payment ${paymentId} currency=${payment.currency_id} ≠ PEN — not confirming order`
    );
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

/** Recovery path: approved payment with no existing order. Try to reconstruct from intent snapshot. */
async function attemptWebhookOrderRecovery(
  paymentId: string,
  payment: Awaited<ReturnType<typeof verifyPaymentFromMp>>
): Promise<void> {
  const extRef = payment.external_reference!;
  console.warn(`[WEBHOOK RECOVERY] Approved payment ${paymentId} has no order. extRef=${extRef}`);

  const intent = await getPaymentIntent(extRef);

  if (intent?.cartSnapshot) {
    // ── P0.6: Reconstruct and save the order from stored snapshot ────────────
    try {
      let cart: any[] = [];
      let customer: { name?: string; phone?: string; address?: string } = {};
      try { cart = JSON.parse(intent.cartSnapshot); } catch { /* keep empty */ }
      try { customer = intent.customerSnapshot ? JSON.parse(intent.customerSnapshot) : {}; } catch { /* keep empty */ }

      const now = new Date();
      const day   = String(now.getDate()).padStart(2, "0");
      const month = String(now.getMonth() + 1).padStart(2, "0");
      const year  = String(now.getFullYear());

      let orderId: string;
      try {
        const correlative = await storage.getNextDailyCorrelative(day, month, year);
        orderId = `#${day}${month}-${String(correlative).padStart(2, "0")}`;
      } catch {
        // Fallback: timestamp-based ID if counter fails
        orderId = `#WH-${Date.now().toString(36).toUpperCase()}`;
      }

      const recoveredOrder: any = {
        id: orderId,
        name: customer.name || "Cliente (auto-recuperado)",
        phone: customer.phone || "",
        address: customer.address || "",
        cart,
        totalItems: cart.length,
        totalPrice: intent.serverAmount,
        status: "confirmed",
        paymentStatus: "approved",
        mpStatus: "approved",
        mpPaymentId: paymentId,
        mpExternalRef: extRef,
        mpIntentId: intent.id,
        mpVerificado: true,
        mpVerifiedAt: now.toISOString(),
        createdAt: now.toISOString(),
        timestamp: now.toISOString(),
        deliveryOption: intent.deliveryOption ?? undefined,
        deliveryCost: intent.deliveryCost ?? undefined,
        scheduledDate: intent.scheduledDate ?? undefined,
        scheduledTime: intent.scheduledTime ?? undefined,
        paymentMethod: "tarjeta-mp",
        recoveredFromWebhook: true,
      };

      await storage.saveOrder(recoveredOrder);
      console.log(`[WEBHOOK RECOVERY] Order ${orderId} created for payment=${paymentId} extRef=${extRef}`);

      // Auto-emit comprobante (mock mode: records intent only)
      emitirComprobanteOrder(orderId).catch((e: Error) =>
        console.error("[WEBHOOK RECOVERY] Auto-emit failed:", e.message)
      );
    } catch (err: any) {
      // If order creation fails, persist incidencia for manual follow-up
      console.error(`[WEBHOOK RECOVERY] Order creation failed for payment=${paymentId}:`, err?.message);
      const incidencia = {
        type: "ORPHANED_PAYMENT_WITH_SNAPSHOT",
        createdAt: new Date().toISOString(),
        mpPaymentId: paymentId,
        externalRef: extRef,
        amount: payment.transaction_amount,
        currency: payment.currency_id,
        cartSnapshot: intent.cartSnapshot,
        customerSnapshot: intent.customerSnapshot ?? null,
        deliveryOption: intent.deliveryOption ?? null,
        deliveryCost: intent.deliveryCost ?? null,
        scheduledDate: intent.scheduledDate ?? null,
        scheduledTime: intent.scheduledTime ?? null,
        error: err?.message,
      };
      if (redis) {
        await redis.set(`sd:incidencia:${paymentId}`, JSON.stringify(incidencia), {
          ex: 60 * 60 * 24 * 30,
        });
      }
      console.error(`[WEBHOOK RECOVERY] Incidencia guardada. Acción requerida para payment=${paymentId}`);
    }
  } else {
    // Intent expired or never existed — orphaned payment, cannot reconstruct cart
    const incidencia = {
      type: "ORPHANED_PAYMENT_NO_SNAPSHOT",
      createdAt: new Date().toISOString(),
      mpPaymentId: paymentId,
      externalRef: extRef,
      amount: payment.transaction_amount,
      currency: payment.currency_id,
      note: "Intent expired or missing. Cannot auto-recover. Manual investigation required.",
    };
    if (redis) {
      await redis.set(`sd:incidencia:${paymentId}`, JSON.stringify(incidencia), {
        ex: 60 * 60 * 24 * 30,
      });
    }
    console.error(
      `[WEBHOOK RECOVERY] Pago huérfano SIN snapshot. Payment=${paymentId} extRef=${extRef}.`,
      `Verificar manualmente en MP dashboard.`
    );
  }
}
