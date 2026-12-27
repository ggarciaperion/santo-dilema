/**
 * mp-checkout.test.ts
 * Tests for the Mercado Pago checkout recovery: MpCardModal props,
 * confirmOrder MP params, orders route idempotency and payment_pending status.
 *
 * Covers OBJ 1–3 of the MP recovery plan.
 * Security: BILLING_MODE=mock, confirmed=false always.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import fs from "fs";
import path from "path";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function readSource(rel: string): string {
  return fs.readFileSync(
    path.resolve(__dirname, "..", rel),
    "utf8"
  );
}

function makeOrdersRequest(fields: Record<string, string>): NextRequest {
  const fd = new FormData();
  const defaults: Record<string, string> = {
    name: "JUAN PEREZ",
    phone: "999888777",
    address: "Av. Principal 123",
    completedOrders: JSON.stringify([{ productId: "pequeno-dilema", quantity: 1, complementIds: [], finalPrice: 22 }]),
    totalItems: "1",
    totalPrice: "22",
    couponDiscount: "0",
    couponCode: "",
    paymentMethod: "tarjeta-mp",
    deliveryOption: "centro",
    deliveryCost: "0",
    timestamp: new Date().toISOString(),
    billing: JSON.stringify({ modalidad: "simple" }),
  };
  const merged = { ...defaults, ...fields };
  for (const [k, v] of Object.entries(merged)) fd.append(k, v);
  return new NextRequest("http://localhost/api/orders", { method: "POST", body: fd });
}

// ─── OBJ 1: MpCardModal source-level assertions ──────────────────────────────

describe("MpCardModal component source — OBJ 1", () => {
  const src = readSource("app/components/MpCardModal.tsx");

  it("1. exports onPending prop in interface", () => {
    expect(src).toContain("onPending");
    expect(src).toMatch(/onPending\s*:\s*\([^)]*\)\s*=>/);
  });

  it("2. exports externalReference prop in interface", () => {
    expect(src).toContain("externalReference");
    expect(src).toMatch(/externalReference\s*\?/);
  });

  it("3. approved status calls onSuccess, not onPending", () => {
    // onSuccess must be in an if-block that checks === 'approved'
    expect(src).toMatch(/data\.status\s*===\s*["']approved["'][^}]*onSuccess/s);
  });

  it("4. pending/in_process calls onPending, not onSuccess", () => {
    expect(src).toMatch(/in_process["']|["']pending/);
    expect(src).toContain("onPending(data.id)");
  });

  it("5. onError callback forwards non-critical errors to onPaymentError", () => {
    // Should NOT be just console.error
    expect(src).not.toMatch(/onError:\s*\(error:\s*any\)\s*=>\s*\{\s*console\.error\("Brick error:",\s*error\);\s*\}/);
    expect(src).toContain("onPaymentError");
  });

  it("6. 15s timeout is set for brick loading", () => {
    expect(src).toMatch(/15000/);
    expect(src).toMatch(/setTimeout.*15000/s);
  });

  it("7. externalReference is forwarded in POST body to /api/mercadopago/payment", () => {
    expect(src).toContain("external_reference: externalReference");
  });
});

// ─── OBJ 2: checkout/page.tsx source-level assertions ────────────────────────

describe("checkout/page.tsx source — OBJ 2", () => {
  const src = readSource("app/checkout/page.tsx");

  it("8. generates mpExternalRef from server endpoint before opening MpCardModal", () => {
    expect(src).toContain("mpExternalRef");
    expect(src).toMatch(/setMpExternalRef\s*\(/);
    // Reference is now generated server-side via /api/mercadopago/init-payment
    expect(src).toContain("/api/mercadopago/init-payment");
    expect(src).toMatch(/fetch\s*\(\s*['"]\/api\/mercadopago\/init-payment['"]/);
  });

  it("9. confirmOrder accepts mpPaymentId, mpExtRef, mpStatus params", () => {
    expect(src).toMatch(/confirmOrder\s*=\s*async\s*\([^)]*mpPaymentId/);
    expect(src).toMatch(/mpExtRef/);
    expect(src).toMatch(/mpStatus/);
  });

  it("10. handleMpSuccess passes paymentId and externalRef to confirmOrder", () => {
    expect(src).toMatch(/handleMpSuccess.*paymentId/s);
    expect(src).toMatch(/confirmOrder\('tarjeta-mp',\s*paymentId,\s*mpExternalRef,\s*'approved'\)/);
  });

  it("11. handleMpPending exists and passes paymentId with pending status", () => {
    expect(src).toContain("handleMpPending");
    expect(src).toMatch(/confirmOrder\('tarjeta-mp',\s*paymentId,\s*mpExternalRef,\s*'pending'\)/);
  });

  it("12. handleMpError uses UI state, not alert()", () => {
    // No bare alert() in the error handler
    expect(src).not.toMatch(/handleMpError[^}]*alert\(/s);
    expect(src).toMatch(/setMpErrorMessage/);
  });

  it("13. anti-double-click guard: paymentInProgress state", () => {
    expect(src).toContain("paymentInProgress");
    expect(src).toMatch(/setPaymentInProgress/);
    expect(src).toMatch(/if\s*\(\s*paymentInProgress\s*\)\s*return/);
  });

  it("14. MpCardModal JSX receives onPending and externalReference props", () => {
    expect(src).toMatch(/onPending={handleMpPending}/);
    expect(src).toMatch(/externalReference={mpExternalRef}/);
  });
});

// ─── OBJ 3: orders/route.ts source-level assertions ──────────────────────────

describe("orders/route.ts source — OBJ 3", () => {
  const src = readSource("app/api/orders/route.ts");

  it("15a. reads mpPaymentId from FormData", () => {
    expect(src).toMatch(/formData\.get\s*\(\s*['"]mpPaymentId['"]\s*\)/);
  });

  it("15b. reads mpExternalRef from FormData", () => {
    expect(src).toMatch(/formData\.get\s*\(\s*['"]mpExternalRef['"]\s*\)/);
  });

  it("15c. reads mpStatus from FormData", () => {
    expect(src).toMatch(/formData\.get\s*\(\s*['"]mpStatus['"]\s*\)/);
  });

  it("15d. idempotency check by mpPaymentId returns existing order", () => {
    expect(src).toContain("mpPaymentId");
    expect(src).toMatch(/IDEMPOTENT|Duplicate mpPaymentId/);
    // Returns 200 for duplicate, not 201
    expect(src).toMatch(/status:\s*200/);
  });

  it("15e. payment_pending status for MP in_process/pending", () => {
    expect(src).toContain("payment_pending");
    expect(src).toMatch(/isMpPending|mpStatus.*pending/);
  });

  it("15f. auto-emit guarded by verifiedMpStatus === approved", () => {
    // The if-block that guards autoEmitIfApplicable must use server-verified status
    expect(src).toMatch(/if\s*\(paymentMethod\s*===\s*["']tarjeta-mp["']\s*&&\s*verifiedMpStatus\s*===\s*["']approved["']\)/);
    expect(src).toContain("autoEmitIfApplicable");
    // Verification happens server-side (not trusting client mpStatus)
    expect(src).toContain("verifiedMpStatus");
  });

  it("15g. mpPaymentId, mpExternalRef, verifiedMpStatus stored in newOrder object", () => {
    expect(src).toMatch(/mpPaymentId:\s*mpPaymentId/);
    expect(src).toMatch(/mpExternalRef:\s*mpExternalRef/);
    // Status is stored as server-verified value, not client-reported mpStatus
    expect(src).toMatch(/mpStatus:\s*verifiedMpStatus/);
  });
});
