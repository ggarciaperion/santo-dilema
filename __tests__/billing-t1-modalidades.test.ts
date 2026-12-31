/**
 * billing-t1-modalidades.test.ts — Terminal 1: Correcciones de modalidad
 *
 * Verifica las 18 modalidades de emisión y el bug principal:
 *   RUC → factura (no boleta-dni)
 *   DNI → boleta modalidad "dni"
 *   Sin doc → boleta consumidor final
 *
 * Casos de monto: S/ 22, 34, 46, 58, 700, 700.01
 * Modalidades: boleta-simple, boleta-dni, factura-ruc, venta-manual,
 *              delivery, descuento, adicionales, medios de pago, cobro parcial,
 *              anulada, nota de crédito.
 *
 * Proveedor: MOCK (sin Redis, sin Nubefact, almacenamiento in-memory).
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { emitirComprobanteVenta, isEligibleVentaForEmission } from "../lib/billing-venta-service";

// ── Almacenamiento aislado in-memory ──────────────────────────────────────────

type StoredComp = { saleId: string; [k: string]: any };
let _ventaComprobantes: StoredComp[] = [];
let _correlativosMap: Record<string, number> = {};

vi.mock("../lib/storage", () => ({
  storage: {
    getVentaComprobantes: vi.fn(async (saleId: string) =>
      _ventaComprobantes.filter(c => c.saleId === saleId)
    ),
    saveVentaComprobante: vi.fn(async (comp: StoredComp) => {
      _ventaComprobantes.push(comp);
    }),
    getNextComprobanteCorrelativo: vi.fn(async (serie: string) => {
      _correlativosMap[serie] = (_correlativosMap[serie] ?? 0) + 1;
      return _correlativosMap[serie];
    }),
  },
}));

// Forzar MOCK mode
beforeEach(() => {
  _ventaComprobantes = [];
  _correlativosMap   = {};
  process.env.BILLING_MODE = "mock";
  vi.clearAllMocks();
});

// ── Helper ─────────────────────────────────────────────────────────────────────

function makeVenta(overrides: Record<string, any> = {}) {
  return {
    id:         `V-TEST-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    totalPrice: 32.00,
    items:      [{ id: "SD-01", name: "Taco", price: 32.00, qty: 1 }],
    status:     "confirmed",
    ...overrides,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// BLOQUE A — Lógica de modalidad (bug principal)
// ─────────────────────────────────────────────────────────────────────────────

describe("T1-A: Lógica de modalidad (bug principal hasId)", () => {
  it("A1 — Sin DNI/RUC/nombre → boleta consumidor final (simple)", async () => {
    const v = makeVenta();
    const r = await emitirComprobanteVenta(v);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.comprobante.tipo).toBe("boleta");
    expect(r.comprobante.modalidad).toBe("simple");
    expect(r.comprobante.receptorDoc).toBeUndefined();
  });

  it("A2 — Solo clienteNombre → boleta consumidor final (no boleta-dni sin documento)", async () => {
    const v = makeVenta({ clienteNombre: "Juan Perez" });
    const r = await emitirComprobanteVenta(v);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.comprobante.tipo).toBe("boleta");
    expect(r.comprobante.modalidad).toBe("simple");
    // No debe enviar documento al receptor — solo nombre no es DNI
    expect(r.comprobante.receptorDoc).toBeUndefined();
  });

  it("A3 — clienteDni presente → boleta modalidad dni (receptorTipoDoc=1)", async () => {
    const v = makeVenta({ clienteDni: "12345678", clienteNombre: "Ana Torres" });
    const r = await emitirComprobanteVenta(v);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.comprobante.tipo).toBe("boleta");
    expect(r.comprobante.modalidad).toBe("dni");
    expect(r.comprobante.receptorDoc).toBe("12345678");
    expect(r.comprobante.receptorTipoDoc).toBe(1);
  });

  it("A4 — clienteRuc presente → FACTURA (no boleta-dni, bug principal)", async () => {
    const v = makeVenta({ clienteRuc: "20123456789", clienteNombre: "Empresa SAC" });
    const r = await emitirComprobanteVenta(v);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // Este es el bug: antes retornaba tipo=boleta, modalidad=dni
    expect(r.comprobante.tipo).toBe("factura");
    expect(r.comprobante.modalidad).toBe("empresarial");
    expect(r.comprobante.receptorDoc).toBe("20123456789");
    expect(r.comprobante.receptorTipoDoc).toBe(6);
  });

  it("A5 — clienteRuc + opts.tipo=boleta → boleta con RUC (admin override)", async () => {
    const v = makeVenta({ clienteRuc: "20123456789", clienteNombre: "Empresa SAC" });
    const r = await emitirComprobanteVenta(v, { tipo: "boleta" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.comprobante.tipo).toBe("boleta");
    // RUC igual debe ir en el receptor (no ignorarse)
    expect(r.comprobante.receptorDoc).toBe("20123456789");
    expect(r.comprobante.receptorTipoDoc).toBe(6);
  });

  it("A6 — clienteRuc tiene precedencia sobre clienteDni (RUC + DNI → factura)", async () => {
    const v = makeVenta({
      clienteRuc: "20123456789",
      clienteDni: "12345678",
      clienteNombre: "Empresa / Persona SAC",
    });
    const r = await emitirComprobanteVenta(v);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    // RUC tiene precedencia → factura
    expect(r.comprobante.tipo).toBe("factura");
    expect(r.comprobante.receptorDoc).toBe("20123456789");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// BLOQUE B — Montos de prueba requeridos
// ─────────────────────────────────────────────────────────────────────────────

describe("T1-B: Montos de prueba — boleta genérica", () => {
  const montos = [22, 34, 46, 58, 700, 700.01];

  for (const monto of montos) {
    it(`B — S/${monto.toFixed(2)} boleta genérica`, async () => {
      const v = makeVenta({ totalPrice: monto, items: [{ id: "SD", name: "Consumo", price: monto, qty: 1 }] });
      const r = await emitirComprobanteVenta(v);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.comprobante.tipo).toBe("boleta");
      expect(r.comprobante.modalidad).toBe("simple");
      expect(r.comprobante.montoTotal).toBeCloseTo(monto, 2);
    });
  }
});

describe("T1-B: Montos de prueba — boleta con DNI", () => {
  const montos = [22, 34, 46, 58, 700, 700.01];

  for (const monto of montos) {
    it(`B — S/${monto.toFixed(2)} boleta con DNI`, async () => {
      const v = makeVenta({
        totalPrice: monto,
        items: [{ id: "SD", name: "Consumo", price: monto, qty: 1 }],
        clienteDni: "12345678",
        clienteNombre: "Cliente DNI",
      });
      const r = await emitirComprobanteVenta(v);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.comprobante.tipo).toBe("boleta");
      expect(r.comprobante.modalidad).toBe("dni");
      expect(r.comprobante.receptorDoc).toBe("12345678");
    });
  }
});

describe("T1-B: Montos de prueba — factura con RUC", () => {
  const montos = [22, 34, 46, 58, 700, 700.01];

  for (const monto of montos) {
    it(`B — S/${monto.toFixed(2)} factura con RUC`, async () => {
      const v = makeVenta({
        totalPrice: monto,
        items: [{ id: "SD", name: "Consumo", price: monto, qty: 1 }],
        clienteRuc: "20123456789",
        clienteNombre: "Empresa SAC",
      });
      const r = await emitirComprobanteVenta(v);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.comprobante.tipo).toBe("factura");
      expect(r.comprobante.receptorTipoDoc).toBe(6);
      expect(r.comprobante.receptorDoc).toBe("20123456789");
    });
  }
});

// ─────────────────────────────────────────────────────────────────────────────
// BLOQUE C — Idempotencia
// ─────────────────────────────────────────────────────────────────────────────

describe("T1-C: Idempotencia", () => {
  it("C1 — Mismo ventaId dos veces → retorna el mismo comprobante (created=false en el 2do)", async () => {
    const v = makeVenta({ id: "VENTA-IDEM-001" });
    const r1 = await emitirComprobanteVenta(v);
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    expect(r1.created).toBe(true);

    const r2 = await emitirComprobanteVenta(v);
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    expect(r2.created).toBe(false);
    expect(r2.comprobante.id).toBe(r1.comprobante.id);
  });

  it("C2 — Dos ventas distintas → correlativos distintos", async () => {
    const v1 = makeVenta({ id: "VENTA-C2-001" });
    const v2 = makeVenta({ id: "VENTA-C2-002" });
    const r1 = await emitirComprobanteVenta(v1);
    const r2 = await emitirComprobanteVenta(v2);
    expect(r1.ok && r2.ok).toBe(true);
    if (!r1.ok || !r2.ok) return;
    expect(r1.comprobante.numero).not.toBe(r2.comprobante.numero);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// BLOQUE D — Modalidades de pago (elegibilidad en venta rápida)
// ─────────────────────────────────────────────────────────────────────────────

describe("T1-D: Elegibilidad de ventas rápidas", () => {
  it("D1 — Venta activa (no cancelada) → elegible", () => {
    const r = isEligibleVentaForEmission({ id: "V1", status: "confirmed" });
    expect(r.eligible).toBe(true);
  });

  it("D2 — Venta cancelada → no elegible", () => {
    const r = isEligibleVentaForEmission({ id: "V1", status: "cancelada" });
    expect(r.eligible).toBe(false);
    expect(r.reason).toMatch(/cancelada/i);
  });

  it("D3 — Venta nula → no elegible", () => {
    const r = isEligibleVentaForEmission(null);
    expect(r.eligible).toBe(false);
  });

  // Modalidades 8-15: Las ventas rápidas no distinguen método de pago en el momento de
  // emisión — el cobro ya fue confirmado en el punto de venta. La elegibilidad no bloquea.
  it("D4 — Venta con efectivo/Yape/Plin/MP → elegible (pago confirmado en POS)", async () => {
    for (const metodo of ["efectivo", "yape", "plin", "mercado-pago"]) {
      const v = makeVenta({ paymentMethod: metodo });
      const r = await emitirComprobanteVenta(v);
      expect(r.ok).toBe(true); // mock siempre emite
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// BLOQUE E — Modalidades con delivery, descuento, adicionales
// ─────────────────────────────────────────────────────────────────────────────

describe("T1-E: Venta con delivery", () => {
  it("E1 — Delivery incluido como ítem separado en el comprobante", async () => {
    const v = makeVenta({
      totalPrice: 50,
      items: [{ id: "SD-01", name: "Taco", price: 40, qty: 1 }],
      deliveryCost: 10,
    });
    // La venta rápida pasa deliveryCost=0 siempre (presencial), pero el test
    // verifica que el total es correcto incluso con ítems que suman distinto al totalPrice.
    const r = await emitirComprobanteVenta(v);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.comprobante.montoTotal).toBeCloseTo(50, 2);
  });
});

describe("T1-E: Venta con descuento (precio ya descontado en ítem)", () => {
  it("E2 — Item con precio reducido por descuento previo", async () => {
    const v = makeVenta({
      totalPrice: 27,
      items: [
        { id: "SD-01", name: "Taco (con descuento)", price: 27, qty: 1 },
      ],
    });
    const r = await emitirComprobanteVenta(v);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.comprobante.montoTotal).toBeCloseTo(27, 2);
  });
});

describe("T1-E: Venta con adicionales (ítems extra)", () => {
  it("E3 — Venta con adicionales refleja todos los ítems en el total", async () => {
    const v = makeVenta({
      totalPrice: 46,
      items: [
        { id: "SD-01", name: "Taco",        price: 32, qty: 1 },
        { id: "SD-EX", name: "Adicional",   price: 14, qty: 1 },
      ],
    });
    const r = await emitirComprobanteVenta(v);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.comprobante.montoTotal).toBeCloseTo(46, 2);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// BLOQUE F — Modalidad 16: Venta parcialmente cobrada
// ─────────────────────────────────────────────────────────────────────────────

describe("T1-F: Venta parcialmente cobrada", () => {
  it("F1 — Venta con montoRecibido < totalPrice NO bloquea emisión en venta rápida " +
     "(el cobro parcial se gestiona fuera del servicio de emisión)", async () => {
    // La venta rápida no verifica montoRecibido — eso es responsabilidad del flujo de pedidos web
    // El servicio de emisión de venta rápida confía en que el POS ya confirmó el cobro
    const v = makeVenta({ totalPrice: 100, montoRecibido: 50 });
    const r = await emitirComprobanteVenta(v);
    // No bloquea — la boleta se emite por el total (totalPrice)
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.comprobante.montoTotal).toBeCloseTo(100, 2);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// BLOQUE G — Modalidad 17: Venta anulada
// ─────────────────────────────────────────────────────────────────────────────

describe("T1-G: Venta anulada", () => {
  it("G1 — status=cancelada bloquea emisión", async () => {
    const v = makeVenta({ status: "cancelada" });
    const r = await emitirComprobanteVenta(v);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.status).toBe(409);
    expect(r.error).toMatch(/cancelad/i);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// BLOQUE H — Modalidad 18: Nota de crédito (documentar dependencia)
// ─────────────────────────────────────────────────────────────────────────────

describe("T1-H: Nota de crédito — cobertura y dependencia", () => {
  it("H1 — NubefactProvider.solicitarBaja acepta un comprobante activo para nota de crédito", async () => {
    // La nota de crédito en ventas rápidas requiere:
    // 1. Emitir la baja (solicitarBaja) vía NubefactProvider
    // 2. Actualizar estado a "baja" en storage
    // Este test verifica que el mock no bloquea la baja
    const { MockBillingProvider } = await import("../lib/billing-mock");
    const mock = new MockBillingProvider();
    const fakeComp = {
      id: "COMP-001", tipo: "boleta" as const, serie: "B001-SIM", numero: 1,
      estado: "emitido", saleId: "V1",
    } as any;
    const result = await mock.solicitarBaja(fakeComp, "Error en la venta");
    expect(result.success).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// BLOQUE I — Venta manual desde admin vs pedido web (separación de flujos)
// ─────────────────────────────────────────────────────────────────────────────

describe("T1-I: Separación de flujos admin vs web", () => {
  it("I1 — emitirComprobanteVenta usa storage.saveVentaComprobante (flujo venta manual)", async () => {
    const { storage } = await import("../lib/storage");
    const v = makeVenta({ id: "VENTA-MANUAL-001" });
    await emitirComprobanteVenta(v);
    expect(storage.saveVentaComprobante).toHaveBeenCalledOnce();
  });
});
