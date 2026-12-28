/**
 * Webhook signature validation tests (Defect 6).
 * Tests validateMpWebhookSignature() with local fixtures — no external calls.
 */
import { describe, it, expect } from "vitest";
import { createHmac } from "crypto";
import { validateMpWebhookSignature } from "../app/api/mercadopago/webhook/route";

function makeSignature(dataId: string, requestId: string, ts: string, secret: string): string {
  const template = `id:${dataId};request-id:${requestId};ts:${ts}`;
  const hash = createHmac("sha256", secret).update(template).digest("hex");
  return `ts=${ts},v1=${hash}`;
}

const SECRET = "test-webhook-secret-abc123";
const DATA_ID = "12345678";
const REQUEST_ID = "req-uuid-abc";
const TS = "1735340000";

describe("validateMpWebhookSignature — Webhooks API v2", () => {
  it("firma válida → ok", () => {
    const sig = makeSignature(DATA_ID, REQUEST_ID, TS, SECRET);
    expect(validateMpWebhookSignature(sig, REQUEST_ID, DATA_ID, SECRET)).toBe("ok");
  });

  it("firma con hash incorrecto → invalid", () => {
    const badSig = `ts=${TS},v1=badhashbadhashbadhash`;
    expect(validateMpWebhookSignature(badSig, REQUEST_ID, DATA_ID, SECRET)).toBe("invalid");
  });

  it("firma con ts distinto → invalid (timestamp tampering)", () => {
    const sig = makeSignature(DATA_ID, REQUEST_ID, "9999999999", SECRET);
    const tampered = sig.replace("9999999999", TS);
    expect(validateMpWebhookSignature(tampered, REQUEST_ID, DATA_ID, SECRET)).toBe("invalid");
  });

  it("firma para dataId distinto → invalid (payload swapping)", () => {
    const sig = makeSignature("DIFFERENT-ID", REQUEST_ID, TS, SECRET);
    expect(validateMpWebhookSignature(sig, REQUEST_ID, DATA_ID, SECRET)).toBe("invalid");
  });

  it("firma para requestId distinto → invalid", () => {
    const sig = makeSignature(DATA_ID, "other-req-id", TS, SECRET);
    expect(validateMpWebhookSignature(sig, REQUEST_ID, DATA_ID, SECRET)).toBe("invalid");
  });

  it("secret ausente (IPN mode) → no_secret siempre", () => {
    expect(validateMpWebhookSignature(null, null, DATA_ID, undefined)).toBe("no_secret");
    expect(validateMpWebhookSignature("bad", "bad", DATA_ID, undefined)).toBe("no_secret");
  });

  it("secret configurado pero sin x-signature → missing_signature (Webhooks v2 requiere firma)", () => {
    expect(validateMpWebhookSignature(null, REQUEST_ID, DATA_ID, SECRET)).toBe("missing_signature");
    expect(validateMpWebhookSignature(null, null, DATA_ID, SECRET)).toBe("missing_signature");
  });

  it("x-signature presente pero x-request-id ausente → missing_request_id (Webhooks v2 parcial)", () => {
    expect(validateMpWebhookSignature("ts=1,v1=abc", null, DATA_ID, SECRET)).toBe("missing_request_id");
  });

  it("formato de firma malformado → invalid", () => {
    expect(validateMpWebhookSignature("not-a-valid-format", REQUEST_ID, DATA_ID, SECRET)).toBe("invalid");
    expect(validateMpWebhookSignature("ts=,v1=", REQUEST_ID, DATA_ID, SECRET)).toBe("invalid");
    // Empty string treated as missing signature → missing_signature
    expect(validateMpWebhookSignature("", REQUEST_ID, DATA_ID, SECRET)).toBe("missing_signature");
  });

  it("secret vacío como string → no_secret (operator in IPN mode)", () => {
    // Empty string secret: treated as no secret → IPN mode
    expect(validateMpWebhookSignature(null, null, DATA_ID, "")).toBe("no_secret");
  });
});

describe("validateCollector — verificación de comercio receptor", () => {
  it("sin MP_COLLECTOR_ID configurado → siempre acepta", async () => {
    const { validateCollector } = await import("../lib/mp-payment-verifier");
    delete process.env.MP_COLLECTOR_ID;
    const result = validateCollector({ collector_id: 99999 } as any);
    expect(result).toBe(true);
  });

  it("con MP_COLLECTOR_ID correcto → acepta", async () => {
    const { validateCollector } = await import("../lib/mp-payment-verifier");
    process.env.MP_COLLECTOR_ID = "3264441027";
    const result = validateCollector({ collector_id: 3264441027 } as any);
    expect(result).toBe(true);
    delete process.env.MP_COLLECTOR_ID;
  });

  it("con MP_COLLECTOR_ID incorrecto → rechaza (pago a otro comercio)", async () => {
    const { validateCollector } = await import("../lib/mp-payment-verifier");
    process.env.MP_COLLECTOR_ID = "3264441027";
    const result = validateCollector({ collector_id: 9999999 } as any);
    expect(result).toBe(false);
    delete process.env.MP_COLLECTOR_ID;
  });
});
