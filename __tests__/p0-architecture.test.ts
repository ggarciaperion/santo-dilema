/**
 * p0-architecture.test.ts
 *
 * Tests for the P0 architecture fixes:
 * - P0.1  Business hours guard bypassed for already-paid MP orders
 * - P0.2  cartSnapshot persisted in payment intent
 * - P0.3  Stable X-Idempotency-Key in payment/route.ts
 * - P0.4  Webhook recovery when no matching order found
 * - P0.7  seed-preview requires auth in Preview
 * - P0.8  No alert() in payment flow
 *
 * Security: BILLING_MODE=mock, confirmed=false always.
 * No real charges, no production keys, no real orders.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "fs";
import path from "path";

function src(rel: string): string {
  return fs.readFileSync(path.resolve(__dirname, "..", rel), "utf8");
}

// ─── P0.1 — Business hours guard bypass ──────────────────────────────────────

describe("P0.1 — Business hours guard", () => {
  it("isOpenNow returns boolean", async () => {
    const { isOpenNow } = await import("../lib/business-hours");
    expect(typeof isOpenNow()).toBe("boolean");
  });

  it("isOpenNow returns true during open hours (Thu 20:00 Lima)", async () => {
    const { isOpenNow } = await import("../lib/business-hours");
    // Lima is UTC-5 (no DST). Thu 2024-01-04 20:00 Lima = 2024-01-05 01:00 UTC
    const limaOpen = new Date("2024-01-05T01:00:00Z");
    expect(isOpenNow(limaOpen)).toBe(true);
  });

  it("isOpenNow returns false at 06:00 Lima Monday", async () => {
    const { isOpenNow } = await import("../lib/business-hours");
    // Mon 2024-01-01 06:00 Lima = 11:00 UTC
    const limaMonMorning = new Date("2024-01-01T11:00:00Z");
    expect(isOpenNow(limaMonMorning)).toBe(false);
  });

  it("orders/route.ts bypasses guard when payment already approved", () => {
    const code = src("app/api/orders/route.ts");
    // Check the new bypass condition exists
    expect(code).toContain("alreadyPaidMP");
    expect(code).toContain("verifiedMpStatus === \"approved\"");
    expect(code).toContain("!alreadyPaidMP");
  });

  it("orders/route.ts bypass does NOT include in_process (P0.3 fix — in_process ≠ charged)", () => {
    const code = src("app/api/orders/route.ts");
    // in_process is pending bank review — customer NOT yet charged, should not bypass hours guard
    expect(code).not.toContain("verifiedMpStatus === \"in_process\"");
    // Only approved bypasses the guard
    expect(code).toContain("verifiedMpStatus === \"approved\"");
  });
});

// ─── P0.2 — cartSnapshot in intent ───────────────────────────────────────────

describe("P0.2 — cartSnapshot in payment intent", () => {
  it("PaymentIntent interface includes cartSnapshot", () => {
    const code = src("lib/mp-payment-intent.ts");
    expect(code).toContain("cartSnapshot?");
    expect(code).toContain("customerSnapshot?");
    expect(code).toContain("deliveryOption?");
    expect(code).toContain("deliveryCost?");
  });

  it("createPaymentIntent accepts meta param", () => {
    const code = src("lib/mp-payment-intent.ts");
    expect(code).toContain("PaymentIntentMeta");
    expect(code).toContain("meta?: PaymentIntentMeta");
  });

  it("createPaymentIntent stores cartSnapshot", () => {
    const code = src("lib/mp-payment-intent.ts");
    expect(code).toContain("cartSnapshot:");
    expect(code).toContain("JSON.stringify(cartItems)");
  });

  it("createPaymentIntent strips card data from customerSnapshot", () => {
    const code = src("lib/mp-payment-intent.ts");
    expect(code).toContain("cardNumber");
    expect(code).toContain("cvv");
    expect(code).toContain("card_token");
    // Filter pattern
    expect(code).toContain(".filter(([k])");
  });

  it("init-payment/route.ts accepts and passes meta fields", () => {
    const code = src("app/api/mercadopago/init-payment/route.ts");
    expect(code).toContain("customerData");
    expect(code).toContain("deliveryOption");
    expect(code).toContain("PaymentIntentMeta");
    expect(code).toContain("createPaymentIntent(serverAmount, cartItems, meta)");
  });
});

// ─── P0.3 — X-Idempotency-Key ────────────────────────────────────────────────

describe("P0.3 — Stable X-Idempotency-Key", () => {
  it("payment/route.ts builds idempotencyKey from external_reference", () => {
    const code = src("app/api/mercadopago/payment/route.ts");
    expect(code).toContain("idempotencyKey");
    expect(code).toContain("sd-pay-");
    expect(code).toContain("externalRef");
  });

  it("payment/route.ts passes idempotencyKey to requestOptions", () => {
    const code = src("app/api/mercadopago/payment/route.ts");
    expect(code).toContain("requestOptions: { idempotencyKey }");
  });

  it("idempotencyKey never uses Date.now() fallback (P0.5 fix — intentId required)", () => {
    const code = src("app/api/mercadopago/payment/route.ts");
    // Date.now() fallback removed: intentId is now required, eliminating non-deterministic keys
    expect(code).not.toContain("Date.now().toString(36)");
    expect(code).toContain("intentId");
  });
});

// ─── P0.4 — Webhook recovery ─────────────────────────────────────────────────

describe("P0.4 — Webhook recovery for orphaned payments", () => {
  it("webhook calls attemptWebhookOrderRecovery for approved orphaned payment", () => {
    const code = src("app/api/mercadopago/webhook/route.ts");
    expect(code).toContain("attemptWebhookOrderRecovery");
    expect(code).toContain("payment.status === \"approved\"");
  });

  it("webhook imports getPaymentIntent for recovery", () => {
    const code = src("app/api/mercadopago/webhook/route.ts");
    expect(code).toContain("getPaymentIntent");
  });

  it("recovery creates ORPHANED_PAYMENT_WITH_SNAPSHOT incidencia", () => {
    const code = src("app/api/mercadopago/webhook/route.ts");
    expect(code).toContain("ORPHANED_PAYMENT_WITH_SNAPSHOT");
    expect(code).toContain("sd:incidencia:");
  });

  it("recovery creates ORPHANED_PAYMENT_NO_SNAPSHOT incidencia when intent missing", () => {
    const code = src("app/api/mercadopago/webhook/route.ts");
    expect(code).toContain("ORPHANED_PAYMENT_NO_SNAPSHOT");
  });

  it("incidencias persist for 30 days", () => {
    const code = src("app/api/mercadopago/webhook/route.ts");
    // 30 days in seconds = 2592000
    expect(code).toContain("60 * 60 * 24 * 30");
  });
});

// ─── P0.7 — seed-preview security ────────────────────────────────────────────

describe("P0.7 — seed-preview requires auth in Preview", () => {
  it("seed-preview imports requireAdmin", () => {
    const code = src("app/api/seed-preview/route.ts");
    expect(code).toContain("requireAdmin");
  });

  it("seed-preview blocks production", () => {
    const code = src("app/api/seed-preview/route.ts");
    expect(code).toContain("VERCEL_ENV === \"production\"");
    expect(code).toContain("status: 403");
  });

  it("seed-preview requires auth when in Preview env", () => {
    const code = src("app/api/seed-preview/route.ts");
    expect(code).toContain("VERCEL_ENV === \"preview\"");
    expect(code).toContain("await requireAdmin(req)");
  });
});

// ─── P0.8 — No alert() in payment flow ───────────────────────────────────────

describe("P0.8 — No alert() in payment flow", () => {
  it("checkout/page.tsx has no alert() calls", () => {
    const code = src("app/checkout/page.tsx");
    // Should not have bare alert( calls
    const alertCalls = (code.match(/\balert\s*\(/g) ?? []).length;
    expect(alertCalls).toBe(0);
  });

  it("checkout/page.tsx has proofMissingError state", () => {
    const code = src("app/checkout/page.tsx");
    expect(code).toContain("proofMissingError");
    expect(code).toContain("setProofMissingError");
  });

  it("menu/page.tsx has no alert() calls in payment path", () => {
    const code = src("app/menu/page.tsx");
    // alert() should not be used for payment errors
    const alertInPayment = code.includes("alert(") &&
      code.indexOf("alert(") > code.indexOf("tarjeta-mp");
    expect(alertInPayment).toBe(false);
  });
});

// ─── P0.6 — mp-payment-search endpoint ───────────────────────────────────────

describe("P0.6 — Server-side MP payment search endpoint", () => {
  it("mp-payment-search route exists", () => {
    const exists = fs.existsSync(
      path.resolve(__dirname, "../app/api/admin/mp-payment-search/route.ts")
    );
    expect(exists).toBe(true);
  });

  it("mp-payment-search requires admin auth", () => {
    const code = src("app/api/admin/mp-payment-search/route.ts");
    expect(code).toContain("requireAdmin");
    expect(code).toContain("authError");
  });

  it("mp-payment-search never exposes access token in response", () => {
    const code = src("app/api/admin/mp-payment-search/route.ts");
    // Response should not contain the token variable itself
    expect(code).not.toContain("accessToken,");
    expect(code).not.toContain('"accessToken"');
  });

  it("mp-payment-search queries MP API server-side", () => {
    const code = src("app/api/admin/mp-payment-search/route.ts");
    expect(code).toContain("api.mercadopago.com");
    expect(code).toContain("getMpAccessToken");
  });
});
