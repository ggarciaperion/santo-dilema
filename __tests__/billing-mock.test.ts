// ============================================================
// billing-mock.test.ts — Objetivo 5
// 16 escenarios de validación con MockBillingProvider
//
// Escenarios:
//   1.  Boleta simple (consumidor final, sin doc)
//   2.  Boleta con DNI
//   3.  Factura con RUC
//   4.  Combo (múltiples items)
//   5.  Items adicionales (precio incluye extras)
//   6.  Delivery incluido
//   7.  División / importe parcial
//   8.  Múltiples cantidades (qty > 1)
//   9.  Venta presencial
//   10. Pedido web con orderId
//   11. idempotencyKey preservado en resultado
//   12. Correlativo asignado correctamente
//   13. Tasa 2026 (10.5%) — verificación matemática
//   14. Tasa 2027 (15%) — verificación matemática
//   15. Redondeo: base + igv = total exacto
//   16. Baja de comprobante (solicitarBaja) — mock siempre retorna ok
// ============================================================

import { describe, it, expect, vi, afterEach } from "vitest";
import { MockBillingProvider } from "../lib/billing-mock";
import type { Sale, EmitComprobanteRequest, SaleCartItem } from "../lib/sales-types";

// ── Helpers ────────────────────────────────────────────────────────────────────

function makeSale(overrides: Partial<Sale> = {}): Sale {
  return {
    id: "VENTA-20261226-001",
    correlativo: 1,
    idempotencyKey: "idem-test-001",
    channel: "presencial",
    clienteName: "Cliente Test",
    deliveryModality: "recojo",
    deliveryCost: 0,
    cart: [
      { id: "SD-01", name: "Taco Santo", price: 10.00, qty: 1 },
    ],
    totalItems: 1,
    subtotal: 10.00,
    totalPrice: 10.00,
    status: "confirmada",
    paymentState: "pagado",
    totalPaid: 10.00,
    saldoPendiente: 0,
    auditTrail: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function makeRequest(overrides: Partial<EmitComprobanteRequest> = {}): EmitComprobanteRequest {
  return {
    tipo: "boleta",
    ...overrides,
  };
}

// Redondear a 2 decimales (como lo hace el provider)
function r2(n: number): number {
  return parseFloat(n.toFixed(2));
}

// ── Setup: usar tasa 2026 (10.5%) para todos los tests ────────────────────────
// Excepto escenarios 13 y 14 que prueban cambio de tasa explícitamente

const TASA_2026 = 0.105;
const TASA_2027 = 0.15;

// Fijar fecha en 2026-12-26 (tasa 10.5%) para todos los tests excepto 14
function setDate2026() {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-26T15:00:00Z")); // 10:00 Lima
}

function setDate2027() {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-06-15T15:00:00Z")); // 10:00 Lima
}

afterEach(() => {
  vi.useRealTimers();
});

const provider = new MockBillingProvider();

// ── Escenario 1: Boleta simple ─────────────────────────────────────────────────

describe("Escenario 1 — Boleta simple (consumidor final, sin doc)", () => {
  it("emite boleta con receptorTipoDoc=0 y serie B001-SIM", async () => {
    setDate2026();
    const sale = makeSale();
    const req = makeRequest({ tipo: "boleta" });
    const result = await provider.emitirComprobante(sale, req, 1);

    expect(result.success).toBe(true);
    const c = result.comprobante!;
    expect(c.tipo).toBe("boleta");
    expect(c.serie).toBe("B001-SIM");
    expect(c.receptorTipoDoc).toBe(0);
    expect(c.receptorDoc).toBeUndefined();
    expect(c.simulacionNota).toContain("SIMULACIÓN");
    expect(c.estado).toBe("simulado");
  });
});

// ── Escenario 2: Boleta con DNI ────────────────────────────────────────────────

describe("Escenario 2 — Boleta con DNI (8 dígitos)", () => {
  it("receptorTipoDoc=1 cuando receptorDoc tiene 8 chars", async () => {
    setDate2026();
    const sale = makeSale();
    const req = makeRequest({
      tipo: "boleta",
      receptorDoc: "12345678",
      receptorNombre: "Juan Pérez",
    });
    const result = await provider.emitirComprobante(sale, req, 2);

    expect(result.success).toBe(true);
    const c = result.comprobante!;
    expect(c.receptorTipoDoc).toBe(1);
    expect(c.receptorDoc).toBe("12345678");
    expect(c.receptorNombre).toBe("Juan Pérez");
  });
});

// ── Escenario 3: Factura con RUC ──────────────────────────────────────────────

describe("Escenario 3 — Factura con RUC empresarial", () => {
  it("tipo=factura → serie F001-SIM, receptorTipoDoc=6", async () => {
    setDate2026();
    const sale = makeSale({ requiereFactura: true });
    const req = makeRequest({
      tipo: "factura",
      receptorTipoDoc: 6,
      receptorDoc: "20100000001",
      receptorNombre: "EMPRESA SAC",
      receptorDireccion: "AV. LIMA 123",
    });
    const result = await provider.emitirComprobante(sale, req, 3);

    expect(result.success).toBe(true);
    const c = result.comprobante!;
    expect(c.tipo).toBe("factura");
    expect(c.serie).toBe("F001-SIM");
    expect(c.receptorTipoDoc).toBe(6);
    expect(c.receptorDoc).toBe("20100000001");
    expect(c.receptorDireccion).toBe("AV. LIMA 123");
  });
});

// ── Escenario 4: Combo (múltiples items) ──────────────────────────────────────

describe("Escenario 4 — Combo múltiples items", () => {
  it("3 items → 3 line items en comprobante", async () => {
    setDate2026();
    const cart: SaleCartItem[] = [
      { id: "SD-01", name: "Taco Santo", price: 10.00, qty: 1 },
      { id: "SD-02", name: "Taco Crujiente", price: 10.00, qty: 1 },
      { id: "SD-10", name: "Limonada", price: 8.00, qty: 1 },
    ];
    const sale = makeSale({
      cart,
      totalItems: 3,
      subtotal: 28.00,
      totalPrice: 28.00,
    });
    const result = await provider.emitirComprobante(sale, makeRequest(), 4);

    expect(result.success).toBe(true);
    expect(result.comprobante!.items).toHaveLength(3);
    expect(result.comprobante!.items[0].descripcion).toBe("Taco Santo");
    expect(result.comprobante!.items[2].descripcion).toBe("Limonada");
  });
});

// ── Escenario 5: Items adicionales (precio incluye extras) ────────────────────

describe("Escenario 5 — Items adicionales (precio ya incluye extras)", () => {
  it("precio unitario incluye extras — el total es qty×price exacto", async () => {
    setDate2026();
    const cart: SaleCartItem[] = [
      { id: "SD-01", name: "Taco Santo + Extra Queso", price: 12.50, qty: 2, extras: ["queso"] },
    ];
    const sale = makeSale({ cart, totalItems: 2, subtotal: 25.00, totalPrice: 25.00 });
    const result = await provider.emitirComprobante(sale, makeRequest(), 5);

    expect(result.success).toBe(true);
    const item = result.comprobante!.items[0];
    expect(item.precioUnitario).toBe(12.50);
    expect(item.cantidad).toBe(2);
    expect(item.total).toBe(25.00);
  });
});

// ── Escenario 6: Delivery incluido ────────────────────────────────────────────

describe("Escenario 6 — Delivery alrededores (S/5 extra)", () => {
  it("delivery agrega line item DELIVERY-* al comprobante", async () => {
    setDate2026();
    const cart: SaleCartItem[] = [
      { id: "SD-01", name: "Taco Santo", price: 10.00, qty: 1 },
    ];
    const sale = makeSale({
      cart,
      deliveryModality: "delivery-alrededores",
      deliveryCost: 5.00,
      totalItems: 1,
      subtotal: 10.00,
      totalPrice: 15.00,
    });
    const result = await provider.emitirComprobante(sale, makeRequest(), 6);

    expect(result.success).toBe(true);
    const items = result.comprobante!.items;
    expect(items).toHaveLength(2);
    expect(items[1].codigo).toContain("DELIVERY");
    expect(items[1].precioUnitario).toBe(5.00);
    expect(items[1].total).toBe(5.00);
  });
});

// ── Escenario 7: División / importe parcial ───────────────────────────────────

describe("Escenario 7 — División de comprobante (importe parcial)", () => {
  it("importe parcial genera summary line en lugar de cart completo", async () => {
    setDate2026();
    const sale = makeSale({ totalPrice: 50.00 });
    // Solo S/30 de los S/50 van a este comprobante
    const req = makeRequest({ importe: 30.00 });
    const result = await provider.emitirComprobante(sale, req, 7);

    expect(result.success).toBe(true);
    const c = result.comprobante!;
    expect(c.importe).toBe(30.00);
    expect(c.montoTotal).toBe(30.00);
    expect(c.items).toHaveLength(1);
    expect(c.items[0].codigo).toBe("SUMA");
    expect(c.items[0].total).toBe(30.00);
  });
});

// ── Escenario 8: Múltiples cantidades ─────────────────────────────────────────

describe("Escenario 8 — Múltiples cantidades (qty > 1)", () => {
  it("qty=3 → item.cantidad=3, total=3×precio", async () => {
    setDate2026();
    const cart: SaleCartItem[] = [
      { id: "SD-01", name: "Taco Santo", price: 10.00, qty: 3 },
    ];
    const sale = makeSale({ cart, totalItems: 3, subtotal: 30.00, totalPrice: 30.00 });
    const result = await provider.emitirComprobante(sale, makeRequest(), 8);

    expect(result.success).toBe(true);
    const item = result.comprobante!.items[0];
    expect(item.cantidad).toBe(3);
    expect(item.total).toBe(30.00);
    expect(item.precioUnitario).toBe(10.00);
  });
});

// ── Escenario 9: Venta presencial ─────────────────────────────────────────────

describe("Escenario 9 — Venta presencial (channel=presencial)", () => {
  it("venta presencial genera comprobante igual que otros canales", async () => {
    setDate2026();
    const sale = makeSale({ channel: "presencial", clienteName: "Pedro García" });
    const result = await provider.emitirComprobante(sale, makeRequest(), 9);

    expect(result.success).toBe(true);
    expect(result.comprobante!.saleId).toBe(sale.id);
  });
});

// ── Escenario 10: Pedido web ───────────────────────────────────────────────────

describe("Escenario 10 — Pedido web (channel=web, orderId presente)", () => {
  it("venta desde web con orderId produce comprobante válido", async () => {
    setDate2026();
    const sale = makeSale({
      channel: "web",
      orderId: "ORDER-20261226-001",
      clienteName: "Ana López",
    });
    const result = await provider.emitirComprobante(sale, makeRequest(), 10);

    expect(result.success).toBe(true);
    expect(result.comprobante!.saleId).toBe(sale.id);
    // orderId no se traslada al comprobante (es dato de la venta, no del comp.)
    expect(result.comprobante).not.toHaveProperty("orderId");
  });
});

// ── Escenario 11: idempotencyKey preservado ────────────────────────────────────

describe("Escenario 11 — idempotencyKey preservado en resultado", () => {
  it("el comprobante guarda la clave de idempotencia del request", async () => {
    setDate2026();
    const sale = makeSale();
    const idem = "unique-key-abc-123";
    const req = makeRequest({ idempotencyKey: idem });
    const result = await provider.emitirComprobante(sale, req, 11);

    expect(result.success).toBe(true);
    expect(result.comprobante!.idempotencyKey).toBe(idem);
  });
});

// ── Escenario 12: Correlativo asignado ────────────────────────────────────────

describe("Escenario 12 — Correlativo asignado correctamente", () => {
  it("numero en comprobante coincide con el correlativo pasado", async () => {
    setDate2026();
    const sale = makeSale();

    const r42 = await provider.emitirComprobante(sale, makeRequest(), 42);
    expect(r42.comprobante!.numero).toBe(42);

    const r99 = await provider.emitirComprobante(sale, makeRequest(), 99);
    expect(r99.comprobante!.numero).toBe(99);
  });
});

// ── Escenario 13: Tasa 2026 = 10.5% ──────────────────────────────────────────

describe("Escenario 13 — Tasa fiscal 2026 = 10.5%", () => {
  it("S/39.90 → montoBase=36.11, montoIgv=3.79", async () => {
    setDate2026();
    const sale = makeSale({
      cart: [{ id: "SD-01", name: "Taco Santo", price: 39.90, qty: 1 }],
      totalPrice: 39.90,
      subtotal: 39.90,
      totalItems: 1,
    });
    const result = await provider.emitirComprobante(sale, makeRequest(), 13);

    expect(result.success).toBe(true);
    const c = result.comprobante!;
    expect(c.montoBase).toBe(36.11);
    expect(c.montoIgv).toBe(3.79);
    expect(c.montoTotal).toBe(39.90);
  });

  it("S/10.00 → montoBase=9.05, montoIgv=0.95", async () => {
    setDate2026();
    const sale = makeSale({ totalPrice: 10.00 });
    const result = await provider.emitirComprobante(sale, makeRequest(), 13);

    expect(result.comprobante!.montoBase).toBe(9.05);
    expect(result.comprobante!.montoIgv).toBe(0.95);
  });
});

// ── Escenario 14: Tasa 2027 = 15% ────────────────────────────────────────────

describe("Escenario 14 — Tasa fiscal 2027 = 15% (IGV 12% + IPM 3%)", () => {
  it("S/39.90 → montoBase=34.70, montoIgv=5.20", async () => {
    setDate2027();
    const sale = makeSale({
      cart: [{ id: "SD-01", name: "Taco Santo", price: 39.90, qty: 1 }],
      totalPrice: 39.90,
      subtotal: 39.90,
      totalItems: 1,
    });
    const result = await provider.emitirComprobante(sale, makeRequest(), 14);

    expect(result.success).toBe(true);
    const c = result.comprobante!;
    expect(c.montoBase).toBe(34.70);
    expect(c.montoIgv).toBe(5.20);
    expect(c.montoTotal).toBe(39.90);
  });

  it("S/10.00 → montoBase=8.70, montoIgv=1.30", async () => {
    setDate2027();
    const sale = makeSale({ totalPrice: 10.00 });
    const result = await provider.emitirComprobante(sale, makeRequest(), 14);

    expect(result.comprobante!.montoBase).toBe(8.70);
    expect(result.comprobante!.montoIgv).toBe(1.30);
  });
});

// ── Escenario 15: Redondeo — base + igv = total exacto ────────────────────────

describe("Escenario 15 — Redondeo: base + igv = total siempre", () => {
  const precios = [7.00, 9.90, 12.50, 19.90, 25.00, 39.90, 50.00, 99.90];

  for (const precio of precios) {
    it(`S/${precio.toFixed(2)} (tasa 10.5%): base + igv = total`, async () => {
      setDate2026();
      const sale = makeSale({
        cart: [{ id: "SD-01", name: "Item", price: precio, qty: 1 }],
        totalPrice: precio,
        subtotal: precio,
        totalItems: 1,
      });
      const result = await provider.emitirComprobante(sale, makeRequest(), 15);

      const c = result.comprobante!;
      const suma = r2(c.montoBase + (c.montoIgv ?? 0));
      expect(suma).toBe(r2(precio));
    });
  }
});

// ── Escenario 16: Baja de comprobante ─────────────────────────────────────────

describe("Escenario 16 — Baja de comprobante (solicitarBaja)", () => {
  it("mock siempre retorna success=true en baja", async () => {
    setDate2026();
    const sale = makeSale();
    const emitResult = await provider.emitirComprobante(sale, makeRequest(), 16);
    const comprobante = emitResult.comprobante!;

    const bajaResult = await provider.solicitarBaja(comprobante, "Error en pedido");
    expect(bajaResult.success).toBe(true);
    expect(bajaResult.error).toBeUndefined();
  });

  it("baja de factura también retorna success=true", async () => {
    setDate2026();
    const sale = makeSale({ requiereFactura: true });
    const req = makeRequest({ tipo: "factura", receptorTipoDoc: 6, receptorDoc: "20100000001" });
    const emitResult = await provider.emitirComprobante(sale, req, 16);

    const bajaResult = await provider.solicitarBaja(emitResult.comprobante!, "Devolución");
    expect(bajaResult.success).toBe(true);
  });
});
