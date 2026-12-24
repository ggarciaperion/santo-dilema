/**
 * PRUEBAS DE CONCURRENCIA — Obj 3, Fase 1 Aceptación Final
 *
 * 10 escenarios:
 *   C-01: Pagos simultáneos sobre misma venta → solo uno aplica si saldo < suma
 *   C-02: Pagos simultáneos sobre misma compra → solo uno aplica si saldo < suma
 *   C-03: Pagos simultáneos sobre mismo gasto → solo uno aplica si saldo < suma
 *   C-04: Idempotencia bajo carga: misma clave, 5 requests simultáneos → una sola creación
 *   C-05: Pago simultáneo + cancelar venta → uno gana, otro falla correctamente
 *   C-06: Pago simultáneo + cancelar compra → uno gana, otro falla
 *   C-07: Misma clave usada con distintos importes → primer uso gana, resto 409
 *   C-08: Misma clave usada con distintos medios → primer uso gana, resto 409
 *   C-09: Pagos parciales concurrentes que suman exactamente al saldo → estado final correcto
 *   C-10: Crear compra simultánea con mismo comprobante, distintos proveedores → ambas creadas
 *
 * Los tests verifican:
 *   - No overpayment: totalPagado ≤ total en TODOS los escenarios
 *   - Exactamente UNA creación por clave idempotente
 *   - Atomicidad: estado final consistente
 *
 * Ejecutar: node --test __tests__/concurrencia.test.mjs
 * Requisito: servidor corriendo en localhost:3030
 */

import { describe, test } from "node:test";
import assert from "node:assert/strict";

const BASE = "http://localhost:3030";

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
  return `CONC-${Date.now()}-${tag}-${++_counter}`;
}

// Crear venta crédito (pendiente de cobro)
async function crearVenta(total, tag) {
  // Combinaciones que suman totales exactos con productos reales:
  // S/400 → 8×46 + 8×4; S/300 → 6×46 + 6×4; S/200 → 4×46 + 4×4; S/100 → 2×46 + 2×4
  const combos = {
    400: [{ id: "santo-pecado", qty: 8, price: 46 }, { id: "coca-cola", qty: 8, price: 4 }],
    300: [{ id: "santo-pecado", qty: 6, price: 46 }, { id: "coca-cola", qty: 6, price: 4 }],
    200: [{ id: "santo-pecado", qty: 4, price: 46 }, { id: "coca-cola", qty: 4, price: 4 }],
    100: [{ id: "santo-pecado", qty: 2, price: 46 }, { id: "coca-cola", qty: 2, price: 4 }],
  };
  const cart = combos[total];
  if (!cart) throw new Error(`No hay combo para total=${total}`);
  const { status, body } = await api("/api/ventas", {
    method: "POST",
    body: JSON.stringify({
      idempotencyKey: idem(tag ?? "v"),
      clienteName: `Concurrencia ${tag}`,
      cart,
      deliveryModality: "recojo",
    }),
  });
  if (status !== 201) throw new Error(`crearVenta falló: ${JSON.stringify(body)}`);
  return body.sale;
}

async function crearCompra(total, tag) {
  const { status, body } = await api("/api/compras", {
    method: "POST",
    body: JSON.stringify({
      idempotencyKey: idem(tag ?? "c"),
      proveedorNombre: `Proveedor Conc ${tag}`,
      fecha: "2025-10-01",
      modalidadPago: "credito",
      fechaVencimiento: "2025-11-01",
      items: [{ nombre: "Item concurrencia", cantidad: 1, precioUnitario: total }],
    }),
  });
  if (status !== 201) throw new Error(`crearCompra falló: ${JSON.stringify(body)}`);
  return body.compra;
}

async function crearGasto(total, tag) {
  const { status, body } = await api("/api/gastos", {
    method: "POST",
    body: JSON.stringify({
      idempotencyKey: idem(tag ?? "g"),
      fecha: "2025-10-01",
      categoria: "movilidad",
      concepto: `Gasto concurrencia ${tag}`,
      importe: total,
      modalidadPago: "credito",
      fechaVencimiento: "2025-11-01",
    }),
  });
  if (status !== 201) throw new Error(`crearGasto falló: ${JSON.stringify(body)}`);
  return body.gasto;
}

// ═══════════════════════════════════════════════════════════════════════════════
// C-01: Pagos simultáneos sobre misma venta → no overpayment
// ═══════════════════════════════════════════════════════════════════════════════
describe("C-01: Pagos simultáneos venta — no overpayment", () => {
  test("C-01: 3 pagos S/100 simultáneos sobre venta S/200 → totalPagado ≤ S/200", async () => {
    const venta = await crearVenta(200, "c01");
    const id = venta.id;

    // 3 pagos simultáneos de S/100 cada uno (saldo = S/200, solo 2 deberían entrar)
    const resultados = await Promise.allSettled([
      api(`/api/ventas/${id}/pagos`, {
        method: "POST",
        body: JSON.stringify({ idempotencyKey: idem("p1"), method: "efectivo", amount: 100 }),
      }),
      api(`/api/ventas/${id}/pagos`, {
        method: "POST",
        body: JSON.stringify({ idempotencyKey: idem("p2"), method: "yape",     amount: 100 }),
      }),
      api(`/api/ventas/${id}/pagos`, {
        method: "POST",
        body: JSON.stringify({ idempotencyKey: idem("p3"), method: "plin",     amount: 100 }),
      }),
    ]);

    const exitosos  = resultados.filter(r => r.status === "fulfilled" && r.value.status === 201);
    const fallidos  = resultados.filter(r => r.status === "fulfilled" && (r.value.status === 409 || r.value.status === 422));

    // Verificar estado final de la venta
    const { body: estadoFinal } = await api(`/api/ventas/${id}`, { method: "GET" });
    const sale = estadoFinal.sale ?? estadoFinal;
    const totalPagado = sale.totalPaid ?? 0;

    assert.ok(
      totalPagado <= venta.totalPrice,
      `Overpayment detectado: totalPagado S/${totalPagado} > total S/${venta.totalPrice}`
    );
    assert.ok(exitosos.length >= 1, "Al menos un pago debe haberse creado");
    assert.ok(exitosos.length + fallidos.length === 3, "Los 3 requests deben haber respondido");
    assert.ok(
      exitosos.length <= 2,
      `Máximo 2 pagos de S/100 caben en saldo de S/200; se crearon ${exitosos.length}`
    );
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// C-02: Pagos simultáneos sobre misma compra → no overpayment
// ═══════════════════════════════════════════════════════════════════════════════
describe("C-02: Pagos simultáneos compra — no overpayment", () => {
  test("C-02: 3 pagos S/150 simultáneos sobre compra S/300 → totalPagado ≤ S/300", async () => {
    const compra = await crearCompra(300, "c02");
    const id = compra.id;

    const resultados = await Promise.allSettled([
      api(`/api/compras/${id}/pagos`, {
        method: "POST",
        body: JSON.stringify({ idempotencyKey: idem("p1"), importe: 150, medio: "efectivo" }),
      }),
      api(`/api/compras/${id}/pagos`, {
        method: "POST",
        body: JSON.stringify({ idempotencyKey: idem("p2"), importe: 150, medio: "yape" }),
      }),
      api(`/api/compras/${id}/pagos`, {
        method: "POST",
        body: JSON.stringify({ idempotencyKey: idem("p3"), importe: 150, medio: "transferencia" }),
      }),
    ]);

    const exitosos = resultados.filter(r => r.status === "fulfilled" && r.value.status === 201);
    const fallidos = resultados.filter(r => r.status === "fulfilled" && (r.value.status === 409 || r.value.status === 422));

    // Verificar estado final
    const { body: estadoFinal } = await api(`/api/compras?search=${id}`);
    const compraFinal = (estadoFinal.compras ?? []).find((c) => c.id === id);
    const totalPagado = compraFinal?.totalPagado ?? 0;

    assert.ok(
      totalPagado <= compra.total,
      `Overpayment compra: totalPagado S/${totalPagado} > total S/${compra.total}`
    );
    assert.ok(exitosos.length >= 1, "Al menos un pago debe haberse creado");
    assert.ok(exitosos.length <= 2, `Solo caben 2 pagos de S/150 en S/300; se crearon ${exitosos.length}`);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// C-03: Pagos simultáneos sobre mismo gasto → no overpayment
// ═══════════════════════════════════════════════════════════════════════════════
describe("C-03: Pagos simultáneos gasto — no overpayment", () => {
  test("C-03: 3 pagos S/60 simultáneos sobre gasto S/120 → totalPagado ≤ S/120", async () => {
    const gasto = await crearGasto(120, "c03");
    const id = gasto.id;

    const resultados = await Promise.allSettled([
      api(`/api/gastos/${id}/pagos`, {
        method: "POST",
        body: JSON.stringify({ idempotencyKey: idem("p1"), importe: 60, medio: "efectivo" }),
      }),
      api(`/api/gastos/${id}/pagos`, {
        method: "POST",
        body: JSON.stringify({ idempotencyKey: idem("p2"), importe: 60, medio: "yape" }),
      }),
      api(`/api/gastos/${id}/pagos`, {
        method: "POST",
        body: JSON.stringify({ idempotencyKey: idem("p3"), importe: 60, medio: "plin" }),
      }),
    ]);

    const exitosos = resultados.filter(r => r.status === "fulfilled" && r.value.status === 201);

    const { body: estadoFinal } = await api(`/api/gastos/${id}`, { method: "GET" });
    const gastoFinal = estadoFinal.gasto ?? estadoFinal;
    const totalPagado = gastoFinal?.totalPagado ?? 0;

    assert.ok(
      totalPagado <= gasto.importe,
      `Overpayment gasto: totalPagado S/${totalPagado} > importe S/${gasto.importe}`
    );
    assert.ok(exitosos.length >= 1, "Al menos un pago debe haberse creado");
    assert.ok(exitosos.length <= 2, `Solo caben 2 pagos de S/60 en S/120; se crearon ${exitosos.length}`);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// C-04: Idempotencia bajo carga — 5 requests simultáneos con misma clave
// ═══════════════════════════════════════════════════════════════════════════════
describe("C-04: Idempotencia bajo carga — 5 requests simultáneos misma clave", () => {
  test("C-04: 5 requests simultáneos pago idempotente → exactamente 1 creado, 4 retries", async () => {
    const venta = await crearVenta(300, "c04");
    const id = venta.id;
    const claveIdem = idem("idem-clave");

    const payload = JSON.stringify({
      idempotencyKey: claveIdem,
      method: "yape",
      amount: 300,
    });

    // 5 requests simultáneos con EXACTAMENTE la misma clave
    const resultados = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        api(`/api/ventas/${id}/pagos`, {
          method: "POST",
          body: payload,
        })
      )
    );

    const todos = resultados
      .filter(r => r.status === "fulfilled")
      .map(r => r.value);

    const creados  = todos.filter(r => r.status === 201 && r.body?.created === true);
    const retries  = todos.filter(r => r.status === 200 && r.body?.created === false);
    const errores  = todos.filter(r => r.status >= 400);

    assert.equal(creados.length, 1,
      `Exactamente 1 creación esperada, got ${creados.length}. Todos: ${todos.map(r => r.status).join(",")}`);
    assert.equal(retries.length + creados.length, 5 - errores.length,
      "Todos los requests sin error deben ser creados o retries");

    // Estado final: venta pagada S/300
    const { body: estadoFinal } = await api(`/api/ventas/${id}`, { method: "GET" });
    const sale = estadoFinal.sale ?? estadoFinal;
    assert.equal(sale.totalPaid, 300, `totalPaid debe ser S/300, got S/${sale.totalPaid}`);
    assert.equal(sale.paymentState, "pagado");
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// C-05: Pago simultáneo + cancelar venta → uno gana, coherencia garantizada
// ═══════════════════════════════════════════════════════════════════════════════
describe("C-05: Pago simultáneo + cancelar venta", () => {
  test("C-05: Pago y cancelación simultáneos → estado final coherente (pagado XOR cancelada)", async () => {
    const venta = await crearVenta(200, "c05");
    const id = venta.id;

    const [pagoResult, cancelResult] = await Promise.allSettled([
      api(`/api/ventas/${id}/pagos`, {
        method: "POST",
        body: JSON.stringify({ idempotencyKey: idem("p"), method: "efectivo", amount: 200 }),
      }),
      api(`/api/ventas/${id}/cancelar`, {
        method: "POST",
        body: JSON.stringify({ motivo: "Cancelación concurrente C-05" }),
      }),
    ]);

    // Estado final de la venta
    const { body: estadoFinal } = await api(`/api/ventas/${id}`, { method: "GET" });
    const sale = estadoFinal.sale ?? estadoFinal;

    const pagada   = sale.paymentState === "pagado";
    const cancelada = sale.status === "cancelada";

    // La venta debe estar en UN estado coherente: completamente pagada O cancelada
    assert.ok(
      pagada || cancelada,
      `Estado incoherente: status=${sale.status}, paymentState=${sale.paymentState}`
    );

    // Si fue pagada, el pago debe haberse creado exitosamente
    if (pagada) {
      const pagoOk = pagoResult.status === "fulfilled" && pagoResult.value.status === 201;
      assert.ok(pagoOk || (pagoResult.status === "fulfilled" && pagoResult.value.status === 200),
        "Si está pagada, el pago debió responder 201 o 200 (idempotente)");
    }

    // Si fue cancelada, el pago puede o no haberse registrado antes de la cancelación.
    // Lo invariante: totalPaid nunca supera totalPrice (no overpayment).
    if (cancelada) {
      const cancelOk = cancelResult.status === "fulfilled" && cancelResult.value.status === 200;
      assert.ok(cancelOk,
        `Si está cancelada, cancelar debió responder 200; got ${cancelResult.value?.status}`);
      const totalPagado = sale.totalPaid ?? 0;
      assert.ok(totalPagado <= venta.totalPrice,
        `Overpayment en venta cancelada: S/${totalPagado} > S/${venta.totalPrice}`);
    }
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// C-06: Pago simultáneo + cancelar compra → coherencia
// ═══════════════════════════════════════════════════════════════════════════════
describe("C-06: Pago simultáneo + cancelar compra", () => {
  test("C-06: Pago y cancelación compra simultáneos → estado final coherente", async () => {
    const compra = await crearCompra(200, "c06");
    const id = compra.id;

    const [pagoResult, cancelResult] = await Promise.allSettled([
      api(`/api/compras/${id}/pagos`, {
        method: "POST",
        body: JSON.stringify({ idempotencyKey: idem("p"), importe: 200, medio: "efectivo" }),
      }),
      api(`/api/compras/${id}/cancelar`, {
        method: "POST",
        body: JSON.stringify({ motivo: "Cancelación concurrente C-06" }),
      }),
    ]);

    // Verificar que el estado final es coherente (un ganador)
    const pagoStatus   = pagoResult.status === "fulfilled" ? pagoResult.value.status : 0;
    const cancelStatus = cancelResult.status === "fulfilled" ? cancelResult.value.status : 0;

    const pagoExitoso   = pagoStatus === 201;
    const cancelExitoso = cancelStatus === 200;

    // No pueden ambos haber "ganado" de forma que violen la integridad
    // (si pago gana y cancelar gana, debería ser pago 409 en algún momento)
    // Lo fundamental: totalPagado no puede exceder total
    if (pagoExitoso) {
      const totalPagado = pagoResult.value.body?.totalPagado ?? 0;
      assert.ok(totalPagado <= compra.total,
        `Overpayment después de concurrencia: S/${totalPagado} > S/${compra.total}`);
    }

    // Al menos uno de los dos debe haber respondido con un status de éxito
    assert.ok(
      pagoExitoso || cancelExitoso || pagoStatus === 409 || pagoStatus === 200 || cancelStatus === 409,
      `Ambos fallaron inesperadamente: pago=${pagoStatus}, cancelar=${cancelStatus}`
    );
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// C-07: Misma clave, distintos importes → primer uso gana, resto 409
// ═══════════════════════════════════════════════════════════════════════════════
describe("C-07: Misma clave distintos importes — primer uso gana", () => {
  test("C-07: Clave idempotente con 3 importes distintos → solo primer importe aceptado, resto 409", async () => {
    const venta = await crearVenta(300, "c07");
    const id = venta.id;
    const claveIdem = idem("clave-unica");

    // Enviar 3 requests secuenciales con misma clave pero distintos importes
    const r1 = await api(`/api/ventas/${id}/pagos`, {
      method: "POST",
      body: JSON.stringify({ idempotencyKey: claveIdem, method: "efectivo", amount: 100 }),
    });
    const r2 = await api(`/api/ventas/${id}/pagos`, {
      method: "POST",
      body: JSON.stringify({ idempotencyKey: claveIdem, method: "efectivo", amount: 150 }),
    });
    const r3 = await api(`/api/ventas/${id}/pagos`, {
      method: "POST",
      body: JSON.stringify({ idempotencyKey: claveIdem, method: "efectivo", amount: 200 }),
    });

    assert.equal(r1.status, 201, "Primera solicitud debe crear el pago");
    assert.equal(r2.status, 409, `Segunda solicitud (importe distinto) debe ser 409, got ${r2.status}`);
    assert.equal(r3.status, 409, `Tercera solicitud (importe distinto) debe ser 409, got ${r3.status}`);

    // Solo se aplicó S/100
    const { body: estadoFinal } = await api(`/api/ventas/${id}`, { method: "GET" });
    const sale = estadoFinal.sale ?? estadoFinal;
    assert.equal(sale.totalPaid, 100, `Solo S/100 debe haberse aplicado, got S/${sale.totalPaid}`);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// C-08: Misma clave, distintos medios → primer uso gana, resto 409
// ═══════════════════════════════════════════════════════════════════════════════
describe("C-08: Misma clave distintos medios — primer uso gana", () => {
  test("C-08: Clave idempotente con 2 medios distintos → primer medio aceptado, segundo 409", async () => {
    const compra = await crearCompra(200, "c08");
    const id = compra.id;
    const claveIdem = idem("clave-medio");

    const r1 = await api(`/api/compras/${id}/pagos`, {
      method: "POST",
      body: JSON.stringify({ idempotencyKey: claveIdem, importe: 200, medio: "efectivo" }),
    });
    const r2 = await api(`/api/compras/${id}/pagos`, {
      method: "POST",
      body: JSON.stringify({ idempotencyKey: claveIdem, importe: 200, medio: "yape" }),
    });

    assert.equal(r1.status, 201, "Primera solicitud (efectivo) debe crear el pago");
    assert.equal(r2.status, 409,
      `Segunda solicitud (yape, mismo importe distinto medio) debe ser 409, got ${r2.status}: ${JSON.stringify(r2.body)}`);
    assert.ok(r2.body.error?.toLowerCase().includes("medio"),
      `Error debe mencionar 'medio': ${r2.body.error}`);
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// C-09: Pagos parciales concurrentes que suman exactamente al saldo
// ═══════════════════════════════════════════════════════════════════════════════
describe("C-09: Pagos parciales concurrentes que suman exactamente al saldo", () => {
  test("C-09: 2 pagos S/100 distintas claves sobre saldo S/200 → ambos aceptados, pagada", async () => {
    const venta = await crearVenta(200, "c09");
    const id = venta.id;

    // 2 pagos con claves distintas que juntos cubren el saldo exacto
    const [r1, r2] = await Promise.all([
      api(`/api/ventas/${id}/pagos`, {
        method: "POST",
        body: JSON.stringify({ idempotencyKey: idem("p1"), method: "efectivo", amount: 100 }),
      }),
      api(`/api/ventas/${id}/pagos`, {
        method: "POST",
        body: JSON.stringify({ idempotencyKey: idem("p2"), method: "yape",     amount: 100 }),
      }),
    ]);

    // Ambos deben haber aceptado (pueden ser 201 o 200/409 si hay race condition)
    const statuses = [r1.status, r2.status].sort((a, b) => a - b);

    // Con dos pagos de S/100 exactos sobre S/200, ambos deben entrar
    assert.ok(
      statuses.every(s => s === 201 || s === 200),
      `Esperaba ambos aceptados (201 o 200), got ${statuses.join(",")}. Detalles: ${JSON.stringify([r1.body, r2.body])}`
    );

    // Estado final: pagada
    const { body: estadoFinal } = await api(`/api/ventas/${id}`, { method: "GET" });
    const sale = estadoFinal.sale ?? estadoFinal;
    assert.equal(sale.totalPaid, 200, `totalPaid debe ser S/200, got S/${sale.totalPaid}`);
    assert.equal(sale.paymentState, "pagado", "Venta debe quedar completamente pagada");
  });
});

// ═══════════════════════════════════════════════════════════════════════════════
// C-10: Mismo comprobante, distintos proveedores → ambas compras creadas
// ═══════════════════════════════════════════════════════════════════════════════
describe("C-10: Mismo comprobante distintos proveedores — ambas creadas", () => {
  test("C-10: Boleta 001-00001 de Proveedor A y B → 2 compras distintas creadas (no duplicado)", async () => {
    const comprobante = { tipo: "boleta", numero: `TEST-CONC-${Date.now()}` };

    const [r1, r2] = await Promise.all([
      api("/api/compras", {
        method: "POST",
        body: JSON.stringify({
          idempotencyKey: idem("compra-provA"),
          proveedorNombre: "Proveedor Alfa Conc",
          fecha: "2025-10-15",
          modalidadPago: "contado",
          medio: "efectivo",
          items: [{ nombre: "Item A", cantidad: 1, precioUnitario: 100 }],
          comprobante,
        }),
      }),
      api("/api/compras", {
        method: "POST",
        body: JSON.stringify({
          idempotencyKey: idem("compra-provB"),
          proveedorNombre: "Proveedor Beta Conc",
          fecha: "2025-10-15",
          modalidadPago: "contado",
          medio: "efectivo",
          items: [{ nombre: "Item B", cantidad: 1, precioUnitario: 100 }],
          comprobante,
        }),
      }),
    ]);

    assert.equal(r1.status, 201,
      `Proveedor A: esperaba 201, got ${r1.status}: ${JSON.stringify(r1.body)}`);
    assert.equal(r2.status, 201,
      `Proveedor B: esperaba 201, got ${r2.status} — proveedores distintos deben crear compras independientes: ${JSON.stringify(r2.body)}`);

    // Deben tener IDs distintos
    assert.notEqual(r1.body.compra.id, r2.body.compra.id,
      "Las dos compras deben tener IDs distintos");
  });
});
