// Tests de regresión: validan las funciones productivas reales (no copias locales).
//
// Funciones testeadas:
//   - validarRecuperacion (exportada desde lib/billing-nubefact.ts)
//   - checkDemoGuards     (exportada desde lib/billing-demo.ts)
//
// Mocks necesarios:
//   - @upstash/redis: billing-demo.ts lo importa; Redis no se instancia en tests
//     porque UPSTASH_REDIS_REST_URL y TOKEN no están en el entorno de test.
//   - @/lib/billing-service: checkDemoGuards llama getBillingMode() — controlamos el retorno.

import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";

vi.mock("@upstash/redis", () => ({
  Redis: class MockRedis {
    constructor(_opts?: any) {}
    async get()   { return null; }
    async set()   { return "OK"; }
    async setnx() { return 1; }
    async incr()  { return 1; }
  },
}));

vi.mock("@/lib/billing-service", () => ({
  getBillingMode: vi.fn().mockReturnValue("demo"),
}));

import { validarRecuperacion } from "@/lib/billing-nubefact";
import { checkDemoGuards }     from "@/lib/billing-demo";
import { getBillingMode }      from "@/lib/billing-service";

// ── validarRecuperacion ────────────────────────────────────────────────────────

const BASE_CTX = {
  tipoCode: 2,          // Boleta
  serie: "BBB1",
  correlativo: 17,
  importe: 85.00,
  today: "26-12-2026",  // Lima DD-MM-YYYY
};

describe("validarRecuperacion — validación de comprobantes recuperados (código 23)", () => {
  it("1. Recuperación válida: todos los campos coinciden → ok:true", () => {
    const doc = {
      tipo_de_comprobante: 2,
      serie: "BBB1",
      numero: 17,
      total: 85.00,
      moneda: 1,
      fecha_de_emision: "26-12-2026",
      cliente_numero_de_documento: "12345678",
    };
    const result = validarRecuperacion(doc, { ...BASE_CTX, receptorDoc: "12345678" });
    expect(result.ok).toBe(true);
  });

  it("2. Tipo de comprobante no coincide → error", () => {
    const doc = { tipo_de_comprobante: 1 }; // Factura en lugar de Boleta
    const result = validarRecuperacion(doc, BASE_CTX);
    expect(result.ok).toBe(false);
    expect((result as any).razon).toContain("Tipo de comprobante no coincide");
  });

  it("3. Importe no coincide en más de S/0.10 → error", () => {
    const doc = { total: 90.00 }; // Diferencia: S/5
    const result = validarRecuperacion(doc, BASE_CTX);
    expect(result.ok).toBe(false);
    expect((result as any).razon).toContain("Importe no coincide");
  });

  it("4. Moneda no es PEN (1) → error", () => {
    const doc = { moneda: 2 }; // USD
    const result = validarRecuperacion(doc, BASE_CTX);
    expect(result.ok).toBe(false);
    expect((result as any).razon).toContain("Moneda no coincide");
  });

  it("5. Fecha de emisión no coincide → error", () => {
    const doc = { fecha_de_emision: "25-12-2026" }; // Ayer
    const result = validarRecuperacion(doc, BASE_CTX);
    expect(result.ok).toBe(false);
    expect((result as any).razon).toContain("Fecha de emisión no coincide");
  });

  it("6. RUC del receptor no coincide (factura) → error con mensaje de conciliación", () => {
    const doc = {
      tipo_de_comprobante: 1,
      cliente_numero_de_documento: "20100012345",
    };
    const result = validarRecuperacion(doc, {
      ...BASE_CTX,
      tipoCode: 1,
      receptorDoc: "20999999999",
    });
    expect(result.ok).toBe(false);
    expect((result as any).razon).toContain("Documento del receptor no coincide");
    expect((result as any).razon).toContain("conciliación manual");
  });

  it("7. Boleta consumidor final (receptorDoc='-') → no valida receptor → ok:true", () => {
    const doc = {
      tipo_de_comprobante: 2,
      cliente_numero_de_documento: "-",
    };
    const result = validarRecuperacion(doc, { ...BASE_CTX, receptorDoc: "-" });
    expect(result.ok).toBe(true);
  });

  it("8. Tolerancia de importe ≤ S/0.10 → ok:true", () => {
    const doc = { total: 85.09 }; // Diferencia: S/0.09
    const result = validarRecuperacion(doc, BASE_CTX);
    expect(result.ok).toBe(true);
  });

  it("9. Documento recuperado null → error explícito", () => {
    const result = validarRecuperacion(null, BASE_CTX);
    expect(result.ok).toBe(false);
    expect((result as any).razon).toContain("vacío");
  });

  it("9b. Documento recuperado como string → error explícito", () => {
    const result = validarRecuperacion("not-an-object", BASE_CTX);
    expect(result.ok).toBe(false);
  });

  it("10. Campos ausentes en documento recuperado → no falla (campos opcionales)", () => {
    const doc = { serie: "BBB1", numero: 17 }; // sin total/moneda/fecha
    const result = validarRecuperacion(doc, BASE_CTX);
    expect(result.ok).toBe(true);
  });
});

// ── checkDemoGuards ────────────────────────────────────────────────────────────

describe("checkDemoGuards — protección en modo demo", () => {
  const savedEnv: Record<string, string | undefined> = {};
  const ENV_KEYS = [
    "NUBEFACT_DEMO_ENABLED",
    "NUBEFACT_DEMO_URL",
    "NUBEFACT_DEMO_TOKEN",
  ];

  beforeEach(() => {
    ENV_KEYS.forEach((k) => { savedEnv[k] = process.env[k]; });
    vi.mocked(getBillingMode).mockReturnValue("demo");
    process.env.NUBEFACT_DEMO_ENABLED = "true";
    process.env.NUBEFACT_DEMO_URL     = "https://demo.nubefact.com/api/1/abc";
    process.env.NUBEFACT_DEMO_TOKEN   = "demo-token";
  });

  afterEach(() => {
    ENV_KEYS.forEach((k) => {
      if (savedEnv[k] === undefined) delete process.env[k];
      else process.env[k] = savedEnv[k];
    });
    vi.useRealTimers();
  });

  it("11. NUBEFACT_DEMO_ENABLED ausente → guard falla con status 503", () => {
    delete process.env.NUBEFACT_DEMO_ENABLED;
    const result = checkDemoGuards();
    expect(result.ok).toBe(false);
    expect(result.status).toBe(503);
    expect(result.error).toContain("NUBEFACT_DEMO_ENABLED");
  });

  it("12. BILLING_MODE=production → guard falla con status 409", () => {
    vi.mocked(getBillingMode).mockReturnValue("production");
    const result = checkDemoGuards();
    expect(result.ok).toBe(false);
    expect(result.status).toBe(409);
    expect(result.error).toContain("production");
  });

  it("13. Fecha expirada (2027-01-15) → guard falla con status 403", () => {
    // Lima es UTC-5 — fijamos el reloj en un día definitivamente posterior a 2026-12-31.
    // NUBEFACT_DEMO_EXPIRY es ahora configurable (default 2027-03-31).
    // Para el test, configuramos la expiración en 2027-01-14 — un día antes de la fecha del reloj.
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-15T18:00:00Z")); // 2027-01-15 13:00 Lima
    const originalExpiry = process.env.NUBEFACT_DEMO_EXPIRY;
    process.env.NUBEFACT_DEMO_EXPIRY = "2027-01-14"; // expirado un día antes
    const result = checkDemoGuards();
    if (originalExpiry !== undefined) {
      process.env.NUBEFACT_DEMO_EXPIRY = originalExpiry;
    } else {
      delete process.env.NUBEFACT_DEMO_EXPIRY;
    }
    expect(result.ok).toBe(false);
    expect(result.status).toBe(403);
    expect(result.error).toContain("vencido");
  });

  it("14. Todos los guards pasan → ok:true", () => {
    const result = checkDemoGuards();
    expect(result.ok).toBe(true);
  });

  it("15. Credenciales ausentes → guard falla con status 503", () => {
    delete process.env.NUBEFACT_DEMO_URL;
    delete process.env.NUBEFACT_DEMO_TOKEN;
    const result = checkDemoGuards();
    expect(result.ok).toBe(false);
    expect(result.status).toBe(503);
    expect(result.error).toContain("Credenciales");
  });
});
