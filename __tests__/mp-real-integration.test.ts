/**
 * Live Preview integration tests — no real payments, no real orders.
 * Each test reports PASSED / SKIPPED / FAILED independently.
 *
 * SKIPPED means the preview was unreachable or requires auth — NOT a passing state.
 * Use PREVIEW_URL env var to point at the current SHA's preview deployment.
 */
import { describe, it, expect } from "vitest";

const PREVIEW = process.env.PREVIEW_URL ?? "";

// Skip entire suite if no preview URL configured
const describeWithPreview = PREVIEW ? describe : describe.skip;

function isAuthBlock(status: number, body: string): boolean {
  return status === 401 || status === 403 ||
    body.startsWith("<!DOCTYPE") || body.startsWith("<html");
}

async function get(path: string): Promise<{ status: number; body: string }> {
  const res = await fetch(`${PREVIEW}${path}`, { method: "GET" });
  return { status: res.status, body: await res.text().catch(() => "") };
}

async function post(path: string, body: unknown): Promise<{ status: number; json: any; body: string }> {
  const res = await fetch(`${PREVIEW}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text().catch(() => "");
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* ok */ }
  return { status: res.status, json, body: text };
}

// ── Test 1: mp-health ────────────────────────────────────────────────────────
describeWithPreview("MP health — preview endpoint", () => {
  it("GET /api/mp-health → {ok:true, configured:true, canSell:true}", async (ctx) => {
    const { status, body } = await get("/api/mp-health");
    if (isAuthBlock(status, body)) {
      console.warn(`[SKIPPED] /api/mp-health: auth gate (HTTP ${status}). Configure PREVIEW_URL with a non-auth preview or add Vercel preview token.`);
      ctx.skip();
      return;
    }
    expect(status, `HTTP status from /api/mp-health`).toBe(200);
    const data = JSON.parse(body);
    expect(data.ok, "ok field").toBe(true);
    expect(data.configured, "configured field").toBe(true);
    expect(data.canSell, "canSell field").toBe(true);
    // Must NOT expose the token
    expect(body, "response must not contain token").not.toMatch(/APP_USR-|TEST-/);
  }, 15000);
});

// ── Test 2: init-payment generates unique server-side reference ───────────────
describeWithPreview("init-payment — generación de referencia en servidor", () => {
  it("POST /api/mercadopago/init-payment → SD-<ts>-<hex8> format", async (ctx) => {
    const { status, json, body } = await post("/api/mercadopago/init-payment", {
      cartItems: [{ id: "test-item", name: "Test Burger", price: 22, quantity: 1 }],
      totalAmount: 22,
    });
    if (isAuthBlock(status, body)) {
      console.warn(`[SKIPPED] init-payment: auth gate (HTTP ${status})`);
      ctx.skip();
      return;
    }
    expect(status, "HTTP status").toBe(200);
    const ref = json?.externalReference ?? json?.intentId;
    expect(ref, "externalReference present").toBeTruthy();
    expect(ref, "externalReference format SD-<ts>-<hex8>").toMatch(/^SD-\d{13}-[a-f0-9]{8}$/i);
    expect(json?.intentId, "intentId present").toBeTruthy();
  }, 15000);

  it("Dos llamadas generan referencias distintas", async (ctx) => {
    const r1 = await post("/api/mercadopago/init-payment", {
      cartItems: [{ id: "x", name: "X", price: 10, quantity: 1 }],
      totalAmount: 10,
    });
    const r2 = await post("/api/mercadopago/init-payment", {
      cartItems: [{ id: "x", name: "X", price: 10, quantity: 1 }],
      totalAmount: 10,
    });
    if (isAuthBlock(r1.status, r1.body) || isAuthBlock(r2.status, r2.body)) {
      console.warn("[SKIPPED] init-payment uniqueness: auth gate");
      ctx.skip();
      return;
    }
    const ref1 = r1.json?.externalReference ?? r1.json?.intentId;
    const ref2 = r2.json?.externalReference ?? r2.json?.intentId;
    expect(ref1, "ref1 present").toBeTruthy();
    expect(ref2, "ref2 present").toBeTruthy();
    expect(ref1, "refs must differ").not.toBe(ref2);
  }, 15000);
});

// ── Test 3: orders validation ─────────────────────────────────────────────────
describeWithPreview("orders/route — validación de entrada (no crea pedidos reales)", () => {
  it("POST /api/orders sin campos → 400", async (ctx) => {
    const { status, body } = await post("/api/orders", {});
    if (isAuthBlock(status, body)) {
      console.warn("[SKIPPED] orders validation: auth gate");
      ctx.skip();
      return;
    }
    expect([400, 422], `expected 400/422, got ${status}`).toContain(status);
  }, 15000);

  it("POST /api/orders tarjeta-mp sin mpPaymentId → 400", async (ctx) => {
    const { status, json, body } = await post("/api/orders", {
      paymentMethod: "tarjeta-mp",
      items: [{ product: { id: "test", name: "Test", price: 22 }, quantity: 1 }],
      totalPrice: 22,
      customerName: "Test Usuario",
      address: "Test Street 123",
    });
    if (isAuthBlock(status, body)) {
      console.warn("[SKIPPED] orders mp validation: auth gate");
      ctx.skip();
      return;
    }
    expect([400, 422], `expected 400/422 for missing mpPaymentId, got ${status}`).toContain(status);
    // Must not expose internal MP error details
    const responseStr = JSON.stringify(json ?? body);
    expect(responseStr, "must not expose MP error details").not.toMatch(/"code":\s*\d{4}/);
  }, 15000);
});

// ── Test 4: webhook ───────────────────────────────────────────────────────────
describeWithPreview("webhook — rechaza payloads inválidos sin modificar pedidos", () => {
  it("POST /api/mercadopago/webhook con payload inválido → 200 fast-ack (MP requiere 200 siempre)", async (ctx) => {
    const { status, json, body } = await post("/api/mercadopago/webhook", {
      action: "payment.updated",
      data: { id: "FAKE-NONEXISTENT-9999999999" },
    });
    if (isAuthBlock(status, body)) {
      console.warn("[SKIPPED] webhook test: auth gate");
      ctx.skip();
      return;
    }
    // Webhook MUST return 200 immediately (MP retries on non-200)
    expect(status, "webhook must return 200 fast-ack").toBe(200);
    expect(json?.received, "received:true in response").toBe(true);
    // Note: we cannot verify server-side that no order was modified from here
    // — that is covered by unit tests in mp-integration.test.ts
    console.info("[VERIFIED] Webhook returned 200 fast-ack for invalid payload");
  }, 15000);
});
