/**
 * PRUEBA DE ACEPTACIÓN FINANCIERA — 2 DÍAS (Obj 6, Fase 1 Aceptación Final)
 *
 * Escenario exacto:
 *   Día 1 (DIA1):
 *     Venta A  S/400  — cobrada efectivo  S/400
 *     Venta B  S/300  — cobrada Yape      S/300
 *     Venta C  S/300  — cobrada Plin      S/200  · pendiente S/100
 *     Compra   S/350  — pagada efectivo   S/200  · pendiente S/150
 *     Gasto    S/150  — pagado  Yape      S/100  · pendiente S/50
 *
 *   Día 2 (DIA2):
 *     Cobro Venta C   S/100  Yape
 *     Pago  Compra    S/150  transferencia
 *     Pago  Gasto     S/50   efectivo
 *
 * Valores esperados exactos (todos vía API real, sin hardcodear resultados):
 *
 *   Cierre Día 1 (delta sobre baseline):
 *     ventas S/1000 · cobros S/900 · CxC S/100
 *     compras S/350 · gastos S/150 · desembolsos S/300 · CxP S/200
 *     flujoNeto S/600
 *     cobros por medio: efectivo S/400 · yape S/300 · plin S/200
 *     desembolsos por medio: efectivo S/200 · yape S/100
 *
 *   Cierre Día 2 (delta sobre baseline):
 *     ventas S/0 · cobros S/100 · CxC S/0
 *     compras S/0 · gastos S/0 · desembolsos S/200 · CxP S/0
 *     flujoNeto S/-100
 *
 *   Acumulado Día 1-2 (delta sobre baseline):
 *     ventas S/1000 · cobros S/1000 · compras S/350 · gastos S/150
 *     desembolsos S/500 · flujoNeto S/500 · CxC S/0 · CxP S/0
 *
 *   Histórico Día 1 inmutable (re-consulta tras pagos Día 2):
 *     cobros S/900 · desembolsos S/300 · CxC S/100 · CxP S/200 · flujo S/600
 *
 * Todos los valores son DELTA respecto al estado previo de esas fechas,
 * lo que hace el test resiliente a ejecuciones repetidas.
 *
 * Ejecutar: node --test __tests__/aceptacion-financiera.test.mjs
 * Requisito: servidor corriendo en localhost:3030
 */

import { describe, test, before } from "node:test";
import assert from "node:assert/strict";

const BASE = "http://localhost:3030";

// ── Fechas del escenario (bien al pasado, sin uso en otros tests) ─────────────
const DIA1 = "2025-11-01";
const DIA2 = "2025-11-02";

// ── Autenticación ─────────────────────────────────────────────────────────────
let _token = null;
async function getToken() {
  if (_token) return _token;
  const res = await fetch(`${BASE}/api/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "DevLocal2026" }),
  });
  const data = await res.json();
  _token = data.token;
  if (!_token) throw new Error(`Auth fallida: ${JSON.stringify(data)}`);
  return _token;
}

async function api(path, opts = {}) {
  const token = await getToken();
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(opts.headers ?? {}),
    },
  });
  let body;
  try { body = await res.json(); } catch { body = {}; }
  return { status: res.status, body };
}

let _counter = 0;
function idem(tag) {
  return `ACEPT-${DIA1}-${tag}-${Date.now()}-${++_counter}`;
}

// ── Productos para armar totales exactos ─────────────────────────────────────
// 8 × santo-pecado (S/46) + 8 × coca-cola (S/4) = S/368 + S/32 = S/400
// 6 × santo-pecado (S/46) + 6 × coca-cola (S/4) = S/276 + S/24 = S/300
const CART_400 = [
  { id: "santo-pecado", qty: 8, price: 46.00 },
  { id: "coca-cola",    qty: 8, price: 4.00  },
];
const CART_300 = [
  { id: "santo-pecado", qty: 6, price: 46.00 },
  { id: "coca-cola",    qty: 6, price: 4.00  },
];

// ── Estado compartido entre bloques ──────────────────────────────────────────
let baseline1, baseline2, baselineCum;
let ventaAId, ventaBId, ventaCId, compraId, gastoId;

// ═══════════════════════════════════════════════════════════════════════════════
// BASELINE — Capturar estado previo de DIA1 y DIA2 antes de cualquier operación
// ═══════════════════════════════════════════════════════════════════════════════

describe("DA-00: Capturar baseline (estado previo de DIA1 y DIA2)", () => {
  before(async () => {
    const [r1, r2, rc] = await Promise.all([
      api(`/api/reportes/periodo?desde=${DIA1}&hasta=${DIA1}`),
      api(`/api/reportes/periodo?desde=${DIA2}&hasta=${DIA2}`),
      api(`/api/reportes/periodo?desde=${DIA1}&hasta=${DIA2}`),
    ]);
    baseline1   = r1.body;
    baseline2   = r2.body;
    baselineCum = rc.body;
  });

  test("DA-00a: Endpoint /api/reportes/periodo responde 200", async () => {
    const { status } = await api(`/api/reportes/periodo?desde=${DIA1}&hasta=${DIA1}`);
    assert.equal(status, 200, "El endpoint debe responder 200");
  });

  test("DA-00b: Baseline DIA1 tiene estructura válida", () => {
    assert.ok(typeof baseline1.ventas?.total === "number", "baseline1.ventas.total debe ser número");
    assert.ok(typeof baseline1.cobros?.total === "number", "baseline1.cobros.total debe ser número");
    assert.ok(typeof baseline1.cuentasPorCobrar === "number");
    assert.ok(typeof baseline1.cuentasPorPagar === "number");
    assert.ok(typeof baseline1.flujoNeto === "number");
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// DÍA 1 — Crear operaciones con fecha DIA1
// ═══════════════════════════════════════════════════════════════════════════════

describe("DA-01..10: Setup Día 1 — Crear ventas, compra y gasto", () => {
  test("DA-01: Crear Venta A — S/400 (8×santo-pecado + 8×coca-cola)", async () => {
    const { status, body } = await api("/api/ventas", {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: idem("venta-a"),
        clienteName: "Cliente Acept A",
        cart: CART_400,
        deliveryModality: "recojo",
        fecha: DIA1,
      }),
    });
    assert.equal(status, 201, `DA-01: ${JSON.stringify(body)}`);
    assert.equal(body.sale?.totalPrice, 400.00, `Esperaba S/400, got S/${body.sale?.totalPrice}`);
    ventaAId = body.sale.id;
  });

  test("DA-02: Cobrar Venta A — S/400 efectivo (fechaEfectiva=DIA1)", async () => {
    const { status, body } = await api(`/api/ventas/${ventaAId}/pagos`, {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: idem("pago-a"),
        method: "efectivo",
        amount: 400.00,
        fecha: DIA1,
      }),
    });
    assert.equal(status, 201, `DA-02: ${JSON.stringify(body)}`);
    assert.equal(body.paymentState, "pagado", "Venta A debe quedar pagada");
    assert.equal(body.pago?.fechaEfectiva, DIA1, "fechaEfectiva debe ser DIA1");
    assert.equal(body.saldoPendiente, 0.00);
  });

  test("DA-03: Crear Venta B — S/300 (6×santo-pecado + 6×coca-cola)", async () => {
    const { status, body } = await api("/api/ventas", {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: idem("venta-b"),
        clienteName: "Cliente Acept B",
        cart: CART_300,
        deliveryModality: "recojo",
        fecha: DIA1,
      }),
    });
    assert.equal(status, 201, `DA-03: ${JSON.stringify(body)}`);
    assert.equal(body.sale?.totalPrice, 300.00, `Esperaba S/300, got S/${body.sale?.totalPrice}`);
    ventaBId = body.sale.id;
  });

  test("DA-04: Cobrar Venta B — S/300 Yape (fechaEfectiva=DIA1)", async () => {
    const { status, body } = await api(`/api/ventas/${ventaBId}/pagos`, {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: idem("pago-b"),
        method: "yape",
        amount: 300.00,
        fecha: DIA1,
      }),
    });
    assert.equal(status, 201, `DA-04: ${JSON.stringify(body)}`);
    assert.equal(body.paymentState, "pagado", "Venta B debe quedar pagada");
    assert.equal(body.pago?.fechaEfectiva, DIA1);
  });

  test("DA-05: Crear Venta C — S/300 (pago parcial: Plin S/200 + pendiente S/100)", async () => {
    const { status, body } = await api("/api/ventas", {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: idem("venta-c"),
        clienteName: "Cliente Acept C",
        cart: CART_300,
        deliveryModality: "recojo",
        fecha: DIA1,
      }),
    });
    assert.equal(status, 201, `DA-05: ${JSON.stringify(body)}`);
    assert.equal(body.sale?.totalPrice, 300.00);
    ventaCId = body.sale.id;
  });

  test("DA-06: Cobrar Venta C — S/200 Plin (parcial, fechaEfectiva=DIA1)", async () => {
    const { status, body } = await api(`/api/ventas/${ventaCId}/pagos`, {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: idem("pago-c"),
        method: "plin",
        amount: 200.00,
        fecha: DIA1,
      }),
    });
    assert.equal(status, 201, `DA-06: ${JSON.stringify(body)}`);
    assert.equal(body.paymentState, "parcial", "Venta C debe quedar parcial");
    assert.equal(body.saldoPendiente, 100.00, "Saldo pendiente debe ser S/100");
    assert.equal(body.pago?.fechaEfectiva, DIA1);
  });

  test("DA-07: Crear Compra — S/350 crédito (proveedor Distribuidora Test)", async () => {
    const { status, body } = await api("/api/compras", {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: idem("compra"),
        proveedorNombre: "Distribuidora Test Acept",
        fecha: DIA1,
        modalidadPago: "credito",
        fechaVencimiento: "2025-12-01",
        items: [
          { nombre: "Insumos aceptación", cantidad: 1, precioUnitario: 350.00 },
        ],
      }),
    });
    assert.equal(status, 201, `DA-07: ${JSON.stringify(body)}`);
    assert.equal(body.compra?.total, 350.00, `Esperaba S/350, got S/${body.compra?.total}`);
    assert.equal(body.compra?.estadoPago, "pendiente");
    compraId = body.compra.id;
  });

  test("DA-08: Pagar Compra — S/200 efectivo (fechaEfectiva=DIA1)", async () => {
    const { status, body } = await api(`/api/compras/${compraId}/pagos`, {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: idem("pago-compra"),
        importe: 200.00,
        medio: "efectivo",
        fechaEfectiva: DIA1,
      }),
    });
    assert.equal(status, 201, `DA-08: ${JSON.stringify(body)}`);
    assert.equal(body.saldoPendiente, 150.00, "Saldo compra debe ser S/150");
  });

  test("DA-09: Crear Gasto — S/150 crédito (movilidad)", async () => {
    const { status, body } = await api("/api/gastos", {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: idem("gasto"),
        fecha: DIA1,
        categoria: "movilidad",
        concepto: "Gasto aceptación día 1",
        importe: 150.00,
        modalidadPago: "credito",
        fechaVencimiento: "2025-12-01",
      }),
    });
    assert.equal(status, 201, `DA-09: ${JSON.stringify(body)}`);
    assert.equal(body.gasto?.importe, 150.00);
    assert.equal(body.gasto?.estadoPago, "pendiente");
    gastoId = body.gasto.id;
  });

  test("DA-10: Pagar Gasto — S/100 Yape (fechaEfectiva=DIA1)", async () => {
    const { status, body } = await api(`/api/gastos/${gastoId}/pagos`, {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: idem("pago-gasto"),
        importe: 100.00,
        medio: "yape",
        fechaEfectiva: DIA1,
      }),
    });
    assert.equal(status, 201, `DA-10: ${JSON.stringify(body)}`);
    assert.equal(body.saldoPendiente, 50.00, "Saldo gasto debe ser S/50");
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// CIERRE DÍA 1 — Verificar KPIs exactos (delta sobre baseline)
// ═══════════════════════════════════════════════════════════════════════════════

describe("DA-11..24: Cierre Día 1 — KPIs exactos (Tabla de Comparación)", () => {
  let r;

  before(async () => {
    const { body } = await api(`/api/reportes/periodo?desde=${DIA1}&hasta=${DIA1}`);
    r = body;
  });

  // ── Ventas ────────────────────────────────────────────────────────────────
  test("DA-11: ventas.total DELTA = S/1000 [Esperado: 1000 | Resultado: OK/FALLO]", () => {
    const delta = r.ventas.total - baseline1.ventas.total;
    assert.equal(delta, 1000.00,
      `ventas.total delta: esperaba +1000, got +${delta} (actual ${r.ventas.total}, baseline ${baseline1.ventas.total})`);
  });

  test("DA-12: ventas.count DELTA = 3", () => {
    const delta = r.ventas.count - baseline1.ventas.count;
    assert.equal(delta, 3,
      `ventas.count delta: esperaba +3, got +${delta}`);
  });

  // ── Cobros ────────────────────────────────────────────────────────────────
  test("DA-13: cobros.total DELTA = S/900 [Esperado: 900 | Resultado: OK/FALLO]", () => {
    const delta = r.cobros.total - baseline1.cobros.total;
    assert.equal(delta, 900.00,
      `cobros.total delta: esperaba +900, got +${delta} (actual ${r.cobros.total}, baseline ${baseline1.cobros.total})`);
  });

  test("DA-14: cobros.porMedio.efectivo DELTA = S/400", () => {
    const actual = r.cobros.porMedio?.efectivo ?? 0;
    const base   = baseline1.cobros?.porMedio?.efectivo ?? 0;
    const delta  = actual - base;
    assert.equal(delta, 400.00,
      `cobros efectivo delta: esperaba +400, got +${delta} (actual ${actual}, baseline ${base})`);
  });

  test("DA-15: cobros.porMedio.yape DELTA = S/300", () => {
    const actual = r.cobros.porMedio?.yape ?? 0;
    const base   = baseline1.cobros?.porMedio?.yape ?? 0;
    const delta  = actual - base;
    assert.equal(delta, 300.00,
      `cobros yape delta: esperaba +300, got +${delta}`);
  });

  test("DA-16: cobros.porMedio.plin DELTA = S/200", () => {
    const actual = r.cobros.porMedio?.plin ?? 0;
    const base   = baseline1.cobros?.porMedio?.plin ?? 0;
    const delta  = actual - base;
    assert.equal(delta, 200.00,
      `cobros plin delta: esperaba +200, got +${delta}`);
  });

  // ── Cuentas por cobrar ────────────────────────────────────────────────────
  test("DA-17: cuentasPorCobrar DELTA = S/100 [Esperado: 100 | Resultado: OK/FALLO]", () => {
    const delta = r.cuentasPorCobrar - baseline1.cuentasPorCobrar;
    assert.equal(delta, 100.00,
      `CxC delta: esperaba +100, got +${delta} (actual ${r.cuentasPorCobrar}, baseline ${baseline1.cuentasPorCobrar})`);
  });

  // ── Compras y Gastos ──────────────────────────────────────────────────────
  test("DA-18: compras.total DELTA = S/350 [Esperado: 350 | Resultado: OK/FALLO]", () => {
    const delta = r.compras.total - baseline1.compras.total;
    assert.equal(delta, 350.00,
      `compras.total delta: esperaba +350, got +${delta}`);
  });

  test("DA-19: gastos.total DELTA = S/150 [Esperado: 150 | Resultado: OK/FALLO]", () => {
    const delta = r.gastos.total - baseline1.gastos.total;
    assert.equal(delta, 150.00,
      `gastos.total delta: esperaba +150, got +${delta}`);
  });

  // ── Desembolsos ───────────────────────────────────────────────────────────
  test("DA-20: desembolsos.total DELTA = S/300 [Esperado: 300 | Resultado: OK/FALLO]", () => {
    const delta = r.desembolsos.total - baseline1.desembolsos.total;
    assert.equal(delta, 300.00,
      `desembolsos.total delta: esperaba +300, got +${delta}`);
  });

  test("DA-21: desembolsos.porMedio.efectivo DELTA = S/200", () => {
    const actual = r.desembolsos.porMedio?.efectivo ?? 0;
    const base   = baseline1.desembolsos?.porMedio?.efectivo ?? 0;
    const delta  = actual - base;
    assert.equal(delta, 200.00,
      `desembolsos efectivo delta: esperaba +200, got +${delta}`);
  });

  test("DA-22: desembolsos.porMedio.yape DELTA = S/100", () => {
    const actual = r.desembolsos.porMedio?.yape ?? 0;
    const base   = baseline1.desembolsos?.porMedio?.yape ?? 0;
    const delta  = actual - base;
    assert.equal(delta, 100.00,
      `desembolsos yape delta: esperaba +100, got +${delta}`);
  });

  // ── Cuentas por pagar ─────────────────────────────────────────────────────
  test("DA-23: cuentasPorPagar DELTA = S/200 [Esperado: 200 | Resultado: OK/FALLO]", () => {
    const delta = r.cuentasPorPagar - baseline1.cuentasPorPagar;
    assert.equal(delta, 200.00,
      `CxP delta: esperaba +200, got +${delta} (actual ${r.cuentasPorPagar}, baseline ${baseline1.cuentasPorPagar})`);
  });

  // ── Flujo neto ────────────────────────────────────────────────────────────
  test("DA-24: flujoNeto DELTA = S/600 [Esperado: 600 | Resultado: OK/FALLO]", () => {
    const delta = r.flujoNeto - baseline1.flujoNeto;
    assert.equal(delta, 600.00,
      `flujoNeto delta: esperaba +600, got +${delta} (actual ${r.flujoNeto}, baseline ${baseline1.flujoNeto})`);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// DÍA 2 — Cobrar y pagar saldos pendientes
// ═══════════════════════════════════════════════════════════════════════════════

describe("DA-25..27: Setup Día 2 — Cobrar y pagar saldos pendientes", () => {
  test("DA-25: Cobrar Venta C — S/100 Yape (fechaEfectiva=DIA2)", async () => {
    const { status, body } = await api(`/api/ventas/${ventaCId}/pagos`, {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: idem("pago-c-dia2"),
        method: "yape",
        amount: 100.00,
        fecha: DIA2,
      }),
    });
    assert.equal(status, 201, `DA-25: ${JSON.stringify(body)}`);
    assert.equal(body.paymentState, "pagado", "Venta C debe quedar completamente pagada");
    assert.equal(body.saldoPendiente, 0.00, "Saldo Venta C debe ser cero");
    assert.equal(body.pago?.fechaEfectiva, DIA2, "fechaEfectiva debe ser DIA2");
  });

  test("DA-26: Pagar Compra saldo — S/150 transferencia (fechaEfectiva=DIA2)", async () => {
    const { status, body } = await api(`/api/compras/${compraId}/pagos`, {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: idem("pago-compra-dia2"),
        importe: 150.00,
        medio: "transferencia",
        fechaEfectiva: DIA2,
      }),
    });
    assert.equal(status, 201, `DA-26: ${JSON.stringify(body)}`);
    assert.equal(body.saldoPendiente, 0.00, "Saldo Compra debe ser cero");
    assert.equal(body.estadoPago, "pagado", "Compra debe quedar pagada");
  });

  test("DA-27: Pagar Gasto saldo — S/50 efectivo (fechaEfectiva=DIA2)", async () => {
    const { status, body } = await api(`/api/gastos/${gastoId}/pagos`, {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: idem("pago-gasto-dia2"),
        importe: 50.00,
        medio: "efectivo",
        fechaEfectiva: DIA2,
      }),
    });
    assert.equal(status, 201, `DA-27: ${JSON.stringify(body)}`);
    assert.equal(body.saldoPendiente, 0.00, "Saldo Gasto debe ser cero");
    assert.equal(body.estadoPago, "pagado", "Gasto debe quedar pagado");
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// CIERRE DÍA 2 — KPIs exactos
// ═══════════════════════════════════════════════════════════════════════════════

describe("DA-28..35: Cierre Día 2 — KPIs exactos", () => {
  let r;

  before(async () => {
    const { body } = await api(`/api/reportes/periodo?desde=${DIA2}&hasta=${DIA2}`);
    r = body;
  });

  test("DA-28: ventas.total DELTA = S/0 (sin ventas en Día 2) [Esperado: 0]", () => {
    const delta = r.ventas.total - baseline2.ventas.total;
    assert.equal(delta, 0.00,
      `ventas día2 delta: esperaba 0, got ${delta}`);
  });

  test("DA-29: cobros.total DELTA = S/100 (Yape Venta C) [Esperado: 100]", () => {
    const delta = r.cobros.total - baseline2.cobros.total;
    assert.equal(delta, 100.00,
      `cobros día2 delta: esperaba +100, got +${delta}`);
  });

  test("DA-30: compras.total DELTA = S/0 (sin compras en Día 2) [Esperado: 0]", () => {
    const delta = r.compras.total - baseline2.compras.total;
    assert.equal(delta, 0.00,
      `compras día2 delta: esperaba 0, got ${delta}`);
  });

  test("DA-31: gastos.total DELTA = S/0 (sin gastos en Día 2) [Esperado: 0]", () => {
    const delta = r.gastos.total - baseline2.gastos.total;
    assert.equal(delta, 0.00,
      `gastos día2 delta: esperaba 0, got ${delta}`);
  });

  test("DA-32: desembolsos.total DELTA = S/200 (transferencia S/150 + efectivo S/50) [Esperado: 200]", () => {
    const delta = r.desembolsos.total - baseline2.desembolsos.total;
    assert.equal(delta, 200.00,
      `desembolsos día2 delta: esperaba +200, got +${delta}`);
  });

  test("DA-33: flujoNeto DELTA = S/-100 (cobros S/100 − desembolsos S/200) [Esperado: -100]", () => {
    const delta = r.flujoNeto - baseline2.flujoNeto;
    assert.equal(delta, -100.00,
      `flujoNeto día2 delta: esperaba -100, got ${delta}`);
  });

  test("DA-34: cuentasPorCobrar DELTA = S/0 (todo cobrado) [Esperado: 0]", () => {
    const delta = r.cuentasPorCobrar - baseline2.cuentasPorCobrar;
    assert.equal(delta, 0.00,
      `CxC día2 delta: esperaba 0, got ${delta}`);
  });

  test("DA-35: cuentasPorPagar DELTA = S/0 (todo pagado) [Esperado: 0]", () => {
    const delta = r.cuentasPorPagar - baseline2.cuentasPorPagar;
    assert.equal(delta, 0.00,
      `CxP día2 delta: esperaba 0, got ${delta}`);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// ACUMULADO DÍA 1-2 — KPIs consolidados
// ═══════════════════════════════════════════════════════════════════════════════

describe("DA-36..43: Acumulado Día 1-2 — KPIs consolidados", () => {
  let r;

  before(async () => {
    const { body } = await api(`/api/reportes/periodo?desde=${DIA1}&hasta=${DIA2}`);
    r = body;
  });

  test("DA-36: ventas.total DELTA = S/1000 [Esperado: 1000]", () => {
    const delta = r.ventas.total - baselineCum.ventas.total;
    assert.equal(delta, 1000.00,
      `ventas acumulado delta: esperaba +1000, got +${delta}`);
  });

  test("DA-37: cobros.total DELTA = S/1000 [Esperado: 1000]", () => {
    const delta = r.cobros.total - baselineCum.cobros.total;
    assert.equal(delta, 1000.00,
      `cobros acumulado delta: esperaba +1000, got +${delta}`);
  });

  test("DA-38: compras.total DELTA = S/350 [Esperado: 350]", () => {
    const delta = r.compras.total - baselineCum.compras.total;
    assert.equal(delta, 350.00,
      `compras acumulado delta: esperaba +350, got +${delta}`);
  });

  test("DA-39: gastos.total DELTA = S/150 [Esperado: 150]", () => {
    const delta = r.gastos.total - baselineCum.gastos.total;
    assert.equal(delta, 150.00,
      `gastos acumulado delta: esperaba +150, got +${delta}`);
  });

  test("DA-40: desembolsos.total DELTA = S/500 [Esperado: 500]", () => {
    const delta = r.desembolsos.total - baselineCum.desembolsos.total;
    assert.equal(delta, 500.00,
      `desembolsos acumulado delta: esperaba +500, got +${delta}`);
  });

  test("DA-41: flujoNeto DELTA = S/500 [Esperado: 500]", () => {
    const delta = r.flujoNeto - baselineCum.flujoNeto;
    assert.equal(delta, 500.00,
      `flujoNeto acumulado delta: esperaba +500, got +${delta}`);
  });

  test("DA-42: cuentasPorCobrar = S/0 al cierre DIA2 [Esperado: 0]", () => {
    // CxC al cierre de DIA2 = todo cobrado → debe ser igual al baseline (nada nuevo sin cobrar)
    const delta = r.cuentasPorCobrar - baselineCum.cuentasPorCobrar;
    assert.equal(delta, 0.00,
      `CxC acumulado delta: esperaba 0, got ${delta} (actual ${r.cuentasPorCobrar}, baseline ${baselineCum.cuentasPorCobrar})`);
  });

  test("DA-43: cuentasPorPagar = S/0 al cierre DIA2 [Esperado: 0]", () => {
    const delta = r.cuentasPorPagar - baselineCum.cuentasPorPagar;
    assert.equal(delta, 0.00,
      `CxP acumulado delta: esperaba 0, got ${delta}`);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// INMUTABILIDAD HISTÓRICA — Re-consultar DIA1 tras los pagos de DIA2
// Los KPIs de DIA1 deben ser idénticos a los calculados antes de DIA2
// ═══════════════════════════════════════════════════════════════════════════════

describe("DA-44..48: Histórico Día 1 inmutable tras pagos de Día 2", () => {
  let rDia1Despues;

  before(async () => {
    // Re-query DIA1 DESPUÉS de que todos los pagos de DIA2 fueron registrados
    const { body } = await api(`/api/reportes/periodo?desde=${DIA1}&hasta=${DIA1}`);
    rDia1Despues = body;
  });

  test("DA-44: cobros.total DIA1 sigue siendo DELTA +900 (pagos DIA2 no contaminan DIA1)", () => {
    const delta = rDia1Despues.cobros.total - baseline1.cobros.total;
    assert.equal(delta, 900.00,
      `cobros DIA1 histórico delta: esperaba +900, got +${delta} (actual ${rDia1Despues.cobros.total})`);
  });

  test("DA-45: desembolsos.total DIA1 sigue siendo DELTA +300", () => {
    const delta = rDia1Despues.desembolsos.total - baseline1.desembolsos.total;
    assert.equal(delta, 300.00,
      `desembolsos DIA1 histórico delta: esperaba +300, got +${delta}`);
  });

  test("DA-46: cuentasPorCobrar al cierre DIA1 sigue siendo DELTA +100 (S/100 sin cobrar en DIA1)", () => {
    const delta = rDia1Despues.cuentasPorCobrar - baseline1.cuentasPorCobrar;
    assert.equal(delta, 100.00,
      `CxC DIA1 histórico delta: esperaba +100, got +${delta} (actual ${rDia1Despues.cuentasPorCobrar}, baseline ${baseline1.cuentasPorCobrar})`);
  });

  test("DA-47: cuentasPorPagar al cierre DIA1 sigue siendo DELTA +200 (S/200 sin pagar en DIA1)", () => {
    const delta = rDia1Despues.cuentasPorPagar - baseline1.cuentasPorPagar;
    assert.equal(delta, 200.00,
      `CxP DIA1 histórico delta: esperaba +200, got +${delta} (actual ${rDia1Despues.cuentasPorPagar}, baseline ${baseline1.cuentasPorPagar})`);
  });

  test("DA-48: flujoNeto DIA1 sigue siendo DELTA +600 (cobros S/900 − desembolsos S/300)", () => {
    const delta = rDia1Despues.flujoNeto - baseline1.flujoNeto;
    assert.equal(delta, 600.00,
      `flujoNeto DIA1 histórico delta: esperaba +600, got +${delta}`);
  });
});
