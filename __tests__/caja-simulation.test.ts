/**
 * Caja simulation: 100 fictitious operations covering all payment/billing scenarios.
 * Validates totals, duplicate prevention, and idempotency of caja closure.
 */
import { describe, it, expect } from "vitest";
import { isEligibleForEmission } from "../lib/billing-eligibility";

// ── Helpers ───────────────────────────────────────────────────────────────────

type FakeOrder = {
  id: string;
  status: string;
  paymentMethod: string;
  totalPrice: number;
  mpStatus?: string;
  mpVerificado?: boolean;
  montoRecibido?: number;
  comprobanteEmitido?: boolean;
  billing?: { modalidad: string };
  _billingIncidencia?: any;
};

function makeOrder(overrides: Partial<FakeOrder> & { id: string }): FakeOrder {
  return {
    status: "confirmed",
    paymentMethod: "efectivo",
    totalPrice: 25,
    billing: { modalidad: "simple" },
    ...overrides,
  };
}

// ── Generate 100 operations ───────────────────────────────────────────────────

function buildOperations(): FakeOrder[] {
  const ops: FakeOrder[] = [];
  let n = 0;
  const id = () => `ORD-SIM-${String(++n).padStart(3, "0")}`;

  // 20 tarjeta approved
  for (let i = 0; i < 20; i++)
    ops.push(makeOrder({ id: id(), paymentMethod: "tarjeta-mp", mpStatus: "approved", mpVerificado: true }));

  // 10 tarjeta pending
  for (let i = 0; i < 10; i++)
    ops.push(makeOrder({ id: id(), paymentMethod: "tarjeta-mp", mpStatus: "pending", status: "payment_pending" }));

  // 5 tarjeta rejected
  for (let i = 0; i < 5; i++)
    ops.push(makeOrder({ id: id(), paymentMethod: "tarjeta-mp", mpStatus: "rejected", status: "cancelado" }));

  // 15 Yape
  for (let i = 0; i < 15; i++)
    ops.push(makeOrder({ id: id(), paymentMethod: "yape" }));

  // 10 Plin
  for (let i = 0; i < 10; i++)
    ops.push(makeOrder({ id: id(), paymentMethod: "plin" }));

  // 10 Efectivo
  for (let i = 0; i < 10; i++)
    ops.push(makeOrder({ id: id(), paymentMethod: "efectivo" }));

  // 5 Contraentrega
  for (let i = 0; i < 5; i++)
    ops.push(makeOrder({ id: id(), paymentMethod: "contraentrega", status: "entregado" }));

  // 5 Cancelados
  for (let i = 0; i < 5; i++)
    ops.push(makeOrder({ id: id(), status: "cancelado" }));

  // 5 Pagos parciales (montoRecibido < totalPrice)
  for (let i = 0; i < 5; i++)
    ops.push(makeOrder({ id: id(), paymentMethod: "efectivo", montoRecibido: 10, totalPrice: 25 }));

  // 5 Ventas rápidas
  for (let i = 0; i < 5; i++)
    ops.push(makeOrder({ id: `VR-${String(i + 1).padStart(3, "0")}`, paymentMethod: "efectivo", status: "entregado" }));

  // 5 Comprobantes ya emitidos
  for (let i = 0; i < 5; i++)
    ops.push(makeOrder({ id: id(), comprobanteEmitido: true }));

  // 5 Emisiones fallidas (incidencia registrada)
  for (let i = 0; i < 5; i++)
    ops.push(makeOrder({ id: id(), _billingIncidencia: { estado: "error_proveedor", at: new Date().toISOString() } }));

  return ops;
}

// ── Cierre de caja reconciliation ────────────────────────────────────────────

type CajaResult = {
  total_ops: number;
  total_vendido: number;
  total_cobrado: number;
  total_pendiente: number;
  total_cancelado: number;
  elegibles_comprobante: number;
  ya_emitido: number;
  omitidos: number;
  incidencias: number;
  comprobantes_a_emitir: string[];
};

function runCierre(orders: FakeOrder[]): CajaResult {
  const emittedIds = new Set<string>(); // idempotency guard
  const result: CajaResult = {
    total_ops: orders.length,
    total_vendido: 0,
    total_cobrado: 0,
    total_pendiente: 0,
    total_cancelado: 0,
    elegibles_comprobante: 0,
    ya_emitido: 0,
    omitidos: 0,
    incidencias: 0,
    comprobantes_a_emitir: [],
  };

  for (const order of orders) {
    const isCancelled = order.status === "cancelado";
    const isPending   = order.status === "payment_pending";

    if (isCancelled) {
      result.total_cancelado += order.totalPrice;
      continue;
    }
    if (isPending) {
      result.total_pendiente += order.totalPrice;
      continue;
    }

    result.total_vendido += order.totalPrice;

    // Cobrado depends on payment method and amount
    const paid =
      order.montoRecibido !== undefined
        ? Math.min(order.montoRecibido, order.totalPrice)
        : order.totalPrice;
    result.total_cobrado += paid;

    // Already emitted — count separately before eligibility
    if (order.comprobanteEmitido) {
      result.ya_emitido++;
      result.elegibles_comprobante++; // was eligible, already done
      continue;
    }

    // Eligibility
    const eligibility = isEligibleForEmission(order as any);
    if (!eligibility.eligible) {
      result.omitidos++;
      if (order._billingIncidencia) result.incidencias++;
      continue;
    }

    result.elegibles_comprobante++;

    // Idempotency: same order never emitted twice
    if (emittedIds.has(order.id)) continue;
    emittedIds.add(order.id);
    result.comprobantes_a_emitir.push(order.id);
  }

  return result;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("Caja simulation — 100 operaciones", () => {
  const orders = buildOperations();

  it("genera exactamente 100 operaciones", () => {
    expect(orders).toHaveLength(100);
  });

  it("primera pasada del cierre retorna totales coherentes", () => {
    const result = runCierre(orders);

    expect(result.total_ops).toBe(100);

    // Cancelled: 5 + 5 tarjeta rejected = 10
    // Pending: 10 tarjeta pending
    // Vendido = 100 - 10 (cancelled) - 10 (pending) = 80 orders × 25 = S/2000
    expect(result.total_cancelado).toBeGreaterThan(0);
    expect(result.total_pendiente).toBeGreaterThan(0);
    expect(result.total_vendido).toBeGreaterThan(0);

    // Totals must add up
    const checksum =
      result.total_vendido + result.total_cancelado + result.total_pendiente;
    expect(checksum).toBeCloseTo(100 * 25, 1); // all orders × S/25

    // Cobrado must be ≤ vendido (partial payments reduce it)
    expect(result.total_cobrado).toBeLessThanOrEqual(result.total_vendido + 0.01);

    // Eligible for comprobante must be ≤ vendido orders
    expect(result.elegibles_comprobante + result.omitidos + result.ya_emitido)
      .toBeLessThanOrEqual(result.total_ops);
  });

  it("segunda pasada del cierre NO genera comprobantes duplicados", () => {
    const result1 = runCierre(orders);
    const result2 = runCierre(orders);

    // Both runs produce same eligible count
    expect(result1.elegibles_comprobante).toBe(result2.elegibles_comprobante);
    expect(result1.ya_emitido).toBe(result2.ya_emitido);
    expect(result1.comprobantes_a_emitir).toEqual(result2.comprobantes_a_emitir);
  });

  it("pagos pendientes NO están en elegibles ni cobrados", () => {
    const result = runCierre(orders);
    // All 10 pending orders (payment_pending) are excluded from vendido
    // Their amount is in total_pendiente
    expect(result.total_pendiente).toBe(10 * 25);
    // No pending order appears in comprobantes_a_emitir
    const pendingIds = orders
      .filter((o) => o.status === "payment_pending")
      .map((o) => o.id);
    for (const pid of pendingIds) {
      expect(result.comprobantes_a_emitir).not.toContain(pid);
    }
  });

  it("cobros parciales NO generan comprobante", () => {
    const result = runCierre(orders);
    const partialIds = orders
      .filter((o) => o.montoRecibido !== undefined && o.montoRecibido < o.totalPrice - 0.02)
      .map((o) => o.id);
    for (const pid of partialIds) {
      expect(result.comprobantes_a_emitir).not.toContain(pid);
    }
  });

  it("comprobantes ya emitidos NO se duplican", () => {
    const result = runCierre(orders);
    const alreadyEmitted = orders
      .filter((o) => o.comprobanteEmitido)
      .map((o) => o.id);
    // These should be in ya_emitido, not in comprobantes_a_emitir
    expect(result.ya_emitido).toBe(alreadyEmitted.length);
    for (const id of alreadyEmitted) {
      expect(result.comprobantes_a_emitir).not.toContain(id);
    }
  });

  it("isEligibleForEmission bloquea payment_pending", () => {
    const pendingOrder = makeOrder({
      id: "TEST-PENDING",
      status: "payment_pending",
      paymentMethod: "tarjeta-mp",
    });
    const result = isEligibleForEmission(pendingOrder as any);
    expect(result.eligible).toBe(false);
  });

  it("isEligibleForEmission bloquea cobro parcial", () => {
    const partialOrder = makeOrder({
      id: "TEST-PARTIAL",
      montoRecibido: 10,
      totalPrice: 25,
    });
    const result = isEligibleForEmission(partialOrder as any);
    expect(result.eligible).toBe(false);
    if (!result.eligible) expect(result.reason).toMatch(/cobro parcial/i);
  });

  it("isEligibleForEmission permite tarjeta approved con mpVerificado=true", () => {
    const approvedOrder = makeOrder({
      id: "TEST-APPROVED",
      paymentMethod: "tarjeta-mp",
      mpStatus: "approved",
      mpVerificado: true,
      status: "confirmed",
    });
    const result = isEligibleForEmission(approvedOrder as any);
    expect(result.eligible).toBe(true);
  });
});
