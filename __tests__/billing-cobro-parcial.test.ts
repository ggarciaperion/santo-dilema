/**
 * Tests for isCobradoCompleto() — centralized payment completeness check.
 * Uses integer centavo arithmetic (zero tolerance for partial payments).
 */
import { describe, it, expect } from "vitest";
import { isCobradoCompleto } from "../lib/billing-eligibility";

describe("isCobradoCompleto — centavo exacto, tolerancia cero", () => {
  const price = 32.00;

  // ── Cobros completos ──────────────────────────────────────────────────────
  it("S/32.00 sobre S/32.00 → cobrado completo", () =>
    expect(isCobradoCompleto(32.00, price)).toBe(true));

  it("S/32.01 sobre S/32.00 → cobrado (exceso = vuelto)", () =>
    expect(isCobradoCompleto(32.01, price)).toBe(true));

  it("S/50.00 sobre S/32.00 → cobrado (exceso grande)", () =>
    expect(isCobradoCompleto(50.00, price)).toBe(true));

  it('"32.00" string → cobrado completo', () =>
    expect(isCobradoCompleto("32.00", price)).toBe(true));

  it('"32.5" string → cobrado completo', () =>
    expect(isCobradoCompleto("32.5", price)).toBe(true));

  // ── Cobros parciales — ninguno debe pasar ────────────────────────────────
  it("S/31.99 sobre S/32.00 → NO cobrado (1 centavo faltante)", () =>
    expect(isCobradoCompleto(31.99, price)).toBe(false));

  it("S/31.98 sobre S/32.00 → NO cobrado (2 centavos faltantes)", () =>
    expect(isCobradoCompleto(31.98, price)).toBe(false));

  it("S/31.00 sobre S/32.00 → NO cobrado (1 sol faltante)", () =>
    expect(isCobradoCompleto(31.00, price)).toBe(false));

  it("S/1.00 sobre S/32.00 → NO cobrado (pago simbólico)", () =>
    expect(isCobradoCompleto(1.00, price)).toBe(false));

  it("S/0.00 sobre S/32.00 → NO cobrado (cero)", () =>
    expect(isCobradoCompleto(0.00, price)).toBe(false));

  it('"31.99" string → NO cobrado', () =>
    expect(isCobradoCompleto("31.99", price)).toBe(false));

  // ── Sin evidencia de pago ─────────────────────────────────────────────────
  it("undefined → NO cobrado (sin evidencia)", () =>
    expect(isCobradoCompleto(undefined, price)).toBe(false));

  it("null → NO cobrado (sin evidencia)", () =>
    expect(isCobradoCompleto(null, price)).toBe(false));

  it("NaN → NO cobrado (valor inválido)", () =>
    expect(isCobradoCompleto(NaN, price)).toBe(false));

  it("Infinity → NO cobrado (valor inválido)", () =>
    expect(isCobradoCompleto(Infinity, price)).toBe(false));

  // ── Negativos ─────────────────────────────────────────────────────────────
  it("-1 → NO cobrado (importe negativo)", () =>
    expect(isCobradoCompleto(-1, price)).toBe(false));

  it("-32 → NO cobrado (aunque igual en magnitud)", () =>
    expect(isCobradoCompleto(-32, price)).toBe(false));

  // ── Float precision edge cases ────────────────────────────────────────────
  it("S/10.1 + S/10.1 + S/11.8 = S/32.0 — float imprecision handled", () => {
    // 10.1 + 10.1 + 11.8 = 32.00000...0004 in floating point
    const sum = 10.1 + 10.1 + 11.8;
    expect(isCobradoCompleto(sum, 32.00)).toBe(true);
  });

  it("precio S/0.01 — centavo mínimo cobrado", () =>
    expect(isCobradoCompleto(0.01, 0.01)).toBe(true));

  it("precio S/0.01, pagado S/0.00 → NO cobrado", () =>
    expect(isCobradoCompleto(0.00, 0.01)).toBe(false));
});
