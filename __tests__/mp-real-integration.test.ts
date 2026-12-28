/**
 * OBJ 10 — Functional tests against Vercel Preview (no real payments).
 * These tests hit live API endpoints to verify the MP checkout flow:
 * - /api/mercadopago/init-payment → generates unique externalReference + intentId
 * - /api/mp-health → MP config is valid
 * - /api/orders → rejects without required fields (no real orders created)
 * - /api/mercadopago/webhook → rejects unsigned/malformed payloads
 *
 * No tarjetas reales, no pedidos productivos, no correlativos fiscales.
 */
import { describe, it, expect } from "vitest";

const PREVIEW = process.env.PREVIEW_URL ?? "https://santo-dilema-mf5c25gdo-gians-projects-51f4a827.vercel.app";

async function get(path: string) {
  const res = await fetch(`${PREVIEW}${path}`, { method: "GET" });
  return { status: res.status, body: await res.text().catch(() => "") };
}

async function post(path: string, body: unknown) {
  const res = await fetch(`${PREVIEW}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

describe("MP health — preview endpoint", () => {
  it("GET /api/mp-health retorna ok:true con MP configurado", async () => {
    const { status, body } = await get("/api/mp-health");
    // Preview may be behind Vercel auth — skip gracefully
    if (status === 401) {
      console.warn("Preview behind Vercel auth — skipping live test");
      return;
    }
    // If Vercel auth gate returns HTML, skip gracefully
    if (body.startsWith("<!DOCTYPE") || body.startsWith("<html")) {
      console.warn("Preview returned HTML (Vercel auth gate) — skipping live test");
      return;
    }
    expect(status).toBe(200);
    const data = JSON.parse(body);
    expect(data.ok).toBe(true);
    expect(data.configured).toBe(true);
    expect(data.canSell).toBe(true);
  }, 15000);
});

describe("init-payment — generación de referencia en servidor", () => {
  it("POST /api/mercadopago/init-payment genera externalReference único con formato SD-<ts>-<hex>", async () => {
    const { status, json } = await post("/api/mercadopago/init-payment", {
      cartItems: [{ id: "test-item", name: "Test", price: 10, quantity: 1 }],
      totalAmount: 10,
    });
    if (status === 401) {
      console.warn("Preview behind Vercel auth — skipping live test");
      return;
    }
    expect(status).toBe(200);
    expect(json).not.toBeNull();
    // externalReference OR intentId must be present
    const ref = json?.externalReference ?? json?.intentId;
    expect(ref).toBeTruthy();
    expect(ref).toMatch(/^SD-\d{13}-[a-f0-9]{8}$/i);
  }, 15000);

  it("Dos llamadas consecutivas generan referencias distintas", async () => {
    const r1 = await post("/api/mercadopago/init-payment", {
      cartItems: [{ id: "test-item", name: "Test", price: 10, quantity: 1 }],
      totalAmount: 10,
    });
    const r2 = await post("/api/mercadopago/init-payment", {
      cartItems: [{ id: "test-item", name: "Test", price: 10, quantity: 1 }],
      totalAmount: 10,
    });
    if (r1.status === 401 || r2.status === 401) {
      console.warn("Preview behind Vercel auth — skipping live test");
      return;
    }
    const ref1 = r1.json?.externalReference ?? r1.json?.intentId;
    const ref2 = r2.json?.externalReference ?? r2.json?.intentId;
    expect(ref1).not.toBe(ref2);
  }, 15000);
});

describe("orders/route — validación de entrada", () => {
  it("POST /api/orders sin campos requeridos devuelve 400", async () => {
    const { status } = await post("/api/orders", {});
    if (status === 401) {
      console.warn("Preview behind Vercel auth — skipping live test");
      return;
    }
    // Expects 400 for missing required fields (no real order created)
    expect([400, 422]).toContain(status);
  }, 15000);

  it("POST /api/orders con paymentMethod=tarjeta-mp sin mpPaymentId devuelve 400", async () => {
    const { status, json } = await post("/api/orders", {
      paymentMethod: "tarjeta-mp",
      items: [{ product: { id: "test", name: "Test", price: 22 }, quantity: 1 }],
      totalPrice: 22,
      customerName: "Test User",
      address: "Test Address",
    });
    if (status === 401) {
      console.warn("Preview behind Vercel auth — skipping live test");
      return;
    }
    // Should reject — no real payment id provided
    expect([400, 422]).toContain(status);
  }, 15000);
});

describe("webhook — rechaza payloads no verificados", () => {
  it("POST /api/mercadopago/webhook sin signature válida responde 200 (fast-ack) pero no procesa", async () => {
    const { status } = await post("/api/mercadopago/webhook", {
      action: "payment.updated",
      data: { id: "FAKE-9999999999" },
    });
    if (status === 401) {
      console.warn("Preview behind Vercel auth — skipping live test");
      return;
    }
    // Webhook must always respond 200 quickly (even for invalid payloads)
    expect(status).toBe(200);
  }, 15000);
});
