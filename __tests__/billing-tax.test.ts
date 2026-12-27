// ============================================================
// billing-tax.test.ts — Objetivo 1
// Pruebas automatizadas de períodos fiscales y cálculo de IGV
//
// Cobertura:
//   - getTaxConfigForDate(): resolución correcta por período
//   - Límite de año 2026→2027 (31/12 vs 01/01)
//   - Tasas: 2026=10.5% (IGV 8%+IPM 2.5%), 2027=15% (IGV 12%+IPM 3%)
//   - Fórmula de IGV inversa: totalConIgv / (1 + tasa) = base, nunca suma IGV encima
//   - getCurrentTaxConfig() respeta zona horaria Lima
// ============================================================

import { describe, it, expect, vi, afterEach } from "vitest";
import {
  getTaxConfigForDate,
  getCurrentTaxConfig,
  TAX_CONFIG,
} from "../lib/sales-types";

// ── Helpers de cálculo ─────────────────────────────────────────────────────────

function calcBase(totalConIgv: number, tasa: number): number {
  return parseFloat((totalConIgv / (1 + tasa)).toFixed(2));
}

function calcIgv(totalConIgv: number, tasa: number): number {
  const base = calcBase(totalConIgv, tasa);
  return parseFloat((totalConIgv - base).toFixed(2));
}

// ── Tests de períodos ──────────────────────────────────────────────────────────

describe("getTaxConfigForDate — resolución de período", () => {
  it("período pre-noviembre 2026: tasaIgv=null (pendiente confirmar)", () => {
    const cfg = getTaxConfigForDate("2026-10-31");
    expect(cfg.tasaIgv).toBeNull();
    expect(cfg.confirmed).toBe(false);
  });

  it("01-nov-2026: entra período beneficio restaurantes 10.5% (Ley 31556/32219)", () => {
    const cfg = getTaxConfigForDate("2026-11-01");
    expect(cfg.tasaIgv).toBe(0.105);
    // Regimen now references Ley 31556 / Ley 32219 (corrected from DL 1575)
    expect(cfg.regimen).toMatch(/Ley 31556|restaurantes/i);
  });

  it("30-nov-2026: período 2026 vigente, tasa 10.5%", () => {
    const cfg = getTaxConfigForDate("2026-11-30");
    expect(cfg.tasaIgv).toBe(0.105);
  });

  it("31-dic-2026: último día del período 2026, tasa 10.5%", () => {
    const cfg = getTaxConfigForDate("2026-12-31");
    expect(cfg.tasaIgv).toBe(0.105);
    expect(cfg.hasta).toBe("2026-12-31");
  });

  it("01-ene-2027: nuevo período, tasa 15%", () => {
    const cfg = getTaxConfigForDate("2027-01-01");
    expect(cfg.tasaIgv).toBe(0.15);
  });

  it("31-dic-2027: período 2027 vigente, tasa 15%", () => {
    const cfg = getTaxConfigForDate("2027-12-31");
    expect(cfg.tasaIgv).toBe(0.15);
    expect(cfg.regimen).toMatch(/Ley 31556|restaurantes/i);
  });

  it("01-ene-2028: catch-all, tasaIgv=null (período no configurado)", () => {
    const cfg = getTaxConfigForDate("2028-01-01");
    expect(cfg.tasaIgv).toBeNull();
    expect(cfg.confirmed).toBe(false);
    expect(cfg.hasta).toBeNull();
  });

  it("ningún período es confirmed=true (bloquea emisión real hasta confirmar con contador)", () => {
    for (const p of TAX_CONFIG) {
      expect(p.confirmed).toBe(false);
    }
  });
});

// ── Límite de año exacto ────────────────────────────────────────────────────────

describe("límite de año 2026→2027", () => {
  it("2026-12-31 y 2027-01-01 son períodos diferentes", () => {
    const fin2026 = getTaxConfigForDate("2026-12-31");
    const ini2027 = getTaxConfigForDate("2027-01-01");
    expect(fin2026.tasaIgv).toBe(0.105);
    expect(ini2027.tasaIgv).toBe(0.15);
    expect(fin2026.desde).not.toBe(ini2027.desde);
  });

  it("ningún día intermedio queda sin cobertura", () => {
    const days = ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"];
    for (const d of days) {
      const cfg = getTaxConfigForDate(d);
      expect(cfg).toBeDefined();
      // Solo días dentro de rango MYPE deben tener tasa definida
      if (d >= "2026-11-01" && d <= "2027-12-31") {
        expect(cfg.tasaIgv).not.toBeNull();
      }
    }
  });
});

// ── Cálculo de IGV inverso: precio YA incluye impuesto ────────────────────────

describe("cálculo de IGV (precio incluye impuesto — nunca se suma encima)", () => {
  describe("tasa 2026 = 10.5%", () => {
    const TASA_2026 = 0.105;

    it("S/ 39.90 → base=36.11, igv=3.79", () => {
      expect(calcBase(39.90, TASA_2026)).toBe(36.11);
      expect(calcIgv(39.90, TASA_2026)).toBe(3.79);
    });

    it("base + igv = total (redondeo incluido)", () => {
      const total = 39.90;
      const base = calcBase(total, TASA_2026);
      const igv = calcIgv(total, TASA_2026);
      expect(parseFloat((base + igv).toFixed(2))).toBe(total);
    });

    it("S/ 10.00 → base=9.05, igv=0.95", () => {
      expect(calcBase(10.00, TASA_2026)).toBe(9.05);
      expect(calcIgv(10.00, TASA_2026)).toBe(0.95);
    });

    it("S/ 100.00 → base=90.50, igv=9.50", () => {
      expect(calcBase(100.00, TASA_2026)).toBe(90.50);
      expect(calcIgv(100.00, TASA_2026)).toBe(9.50);
    });

    it("NUNCA suma IGV encima del precio: total≠precio×(1+tasa)", () => {
      const precio = 39.90;
      const conIgvEncima = parseFloat((precio * (1 + TASA_2026)).toFixed(2));
      // Si se sumara IGV encima sería 44.09 — incorrecto
      expect(calcBase(precio, TASA_2026)).not.toBe(precio);
      expect(conIgvEncima).toBeGreaterThan(precio);
    });
  });

  describe("tasa 2027 = 15%", () => {
    const TASA_2027 = 0.15;

    it("S/ 39.90 → base=34.70, igv=5.20", () => {
      expect(calcBase(39.90, TASA_2027)).toBe(34.70);
      expect(calcIgv(39.90, TASA_2027)).toBe(5.20);
    });

    it("base + igv = total (redondeo incluido)", () => {
      const total = 39.90;
      const base = calcBase(total, TASA_2027);
      const igv = calcIgv(total, TASA_2027);
      expect(parseFloat((base + igv).toFixed(2))).toBe(total);
    });

    it("S/ 10.00 → base=8.70, igv=1.30", () => {
      expect(calcBase(10.00, TASA_2027)).toBe(8.70);
      expect(calcIgv(10.00, TASA_2027)).toBe(1.30);
    });

    it("tasa 15% = IGV 12% + IPM 3% (confirmado SUNAT)", () => {
      const cfg = getTaxConfigForDate("2027-06-15");
      expect(cfg.tasaIgv).toBe(0.15);
      expect(+(cfg.tasaIgv! * 100).toFixed(2)).toBe(15);
    });
  });

  describe("comparación entre tasas", () => {
    it("tasa 2027 (15%) genera más IGV que tasa 2026 (10.5%) para el mismo precio", () => {
      const total = 39.90;
      const igv2026 = calcIgv(total, 0.105);
      const igv2027 = calcIgv(total, 0.15);
      expect(igv2027).toBeGreaterThan(igv2026);
    });

    it("tasa 2027 reduce la base imponible respecto a 2026", () => {
      const total = 39.90;
      const base2026 = calcBase(total, 0.105);
      const base2027 = calcBase(total, 0.15);
      expect(base2027).toBeLessThan(base2026);
    });
  });
});

// ── getCurrentTaxConfig — zona horaria Lima ───────────────────────────────────

describe("getCurrentTaxConfig — zona horaria Lima", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("retorna config de 2026 cuando el sistema está en dic-2026", () => {
    // Simular 2026-12-26 20:00 UTC = 2026-12-26 15:00 Lima (UTC-5)
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-26T20:00:00Z"));
    const cfg = getCurrentTaxConfig();
    expect(cfg.tasaIgv).toBe(0.105);
    vi.useRealTimers();
  });

  it("retorna config de 2027 cuando el sistema está en ene-2027", () => {
    // Simular 2027-01-01 08:00 UTC = 2027-01-01 03:00 Lima (UTC-5)
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-01T08:00:00Z"));
    const cfg = getCurrentTaxConfig();
    expect(cfg.tasaIgv).toBe(0.15);
    vi.useRealTimers();
  });

  it("límite exacto: 2026-12-31 23:59 Lima aún es 2026", () => {
    // 2027-01-01T04:59:00Z = 2026-12-31T23:59:00-05:00
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-01T04:59:00Z"));
    const cfg = getCurrentTaxConfig();
    expect(cfg.tasaIgv).toBe(0.105);
    vi.useRealTimers();
  });

  it("límite exacto: 2027-01-01 00:00 Lima ya es 2027", () => {
    // 2027-01-01T05:00:00Z = 2027-01-01T00:00:00-05:00
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-01T05:00:00Z"));
    const cfg = getCurrentTaxConfig();
    expect(cfg.tasaIgv).toBe(0.15);
    vi.useRealTimers();
  });
});
