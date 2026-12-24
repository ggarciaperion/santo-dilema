/**
 * Fase 3 — Integración Financiera Completa
 * Jornada comercial real: 5 ventas + compras + gastos + retiro + devolución
 *
 * ISOLATION: All test entities use fecha = TEST_DATE ("1900-01-15") to avoid
 * contaminating real data. The financial service filters by fecha so test
 * results are completely isolated from production data.
 *
 * SCENARIO (Objetivo 6):
 *   Fondo inicial: S/100
 *   Venta A: pequeño-dilema×4 + chiguan-alitas×1 = S/100 → pago efectivo
 *   Venta B: santo-pecado×3 + chiguan-alitas×1  = S/150 → pago Yape
 *   Venta C: duo-dilema×2 + chiguan-alitas×1    = S/80  → pago Plin
 *   Venta D: pequeño-dilema×3 + (santo-pecado+extras) = S/120 → transferencia
 *   Venta E: (pequeño+extras) + (chiguan+extras) = S/50 → S/30 efectivo + S/20 pendiente
 *
 *   Compra A: S/100 efectivo (contado)
 *   Compra B: S/80 crédito
 *   Gasto Gas: S/30 efectivo (contado)
 *   Gasto Publicidad: S/20 Yape (contado)
 *   Retiro propietario: S/40 efectivo
 *   Devolución Venta B: S/10 Yape
 *
 * EXPECTED RESULTS:
 *   Ventas brutas          = S/500
 *   Devoluciones           = S/10
 *   Ventas netas           = S/490
 *   Cobros brutos          = S/480
 *   Cobros netos           = S/470
 *   Compras registradas    = S/180
 *   Compras pagadas        = S/100
 *   Gastos pagados         = S/50
 *   Efectivo cobrado       = S/130
 *   Efectivo esperado      = S/60
 *   Neto Yape              = S/120
 *   Neto Plin              = S/80
 *   Neto Transferencia     = S/120
 *   Saldo consolidado      = fondoInicial (100) + netos (60+120+80+120) = S/380
 *   Cuenta por cobrar      = S/20
 *   Cuenta por pagar       = S/80
 *
 * DÍA 2 (TEST_DATE2 = "1900-01-16"):
 *   Cobrar S/20 pendiente de Venta E
 *   Pagar S/80 de Compra B
 *   Verify: Day-1 cierre intacto, Day-2 data isolated
 *
 * Run: node __tests__/fase3-integracion.test.mjs
 * Requires: server running at http://localhost:3030
 */

const BASE = "http://localhost:3030";

// ── Unique test dates per run ────────────────────────────────────────────────
// Use Math.random() for a large date space (1800–1899, 36,000 slots) so
// the probability of two runs sharing the same TEST_DATE is negligible.
// This prevents historical CxC/CxP from accumulating across runs.
{
  // Pick random day within 1800–1899: 100 years × 12 months × 25 safe days = 30,000 slots
  const _r  = Math.floor(Math.random() * 30000);
  const _yr = 1800 + Math.floor(_r / 300);           // 1800–1899
  const _mo = Math.floor((_r % 300) / 25) + 1;       // 1–12
  const _dy = (_r % 25) + 1;                          // 1–25 (always safe for +1)
  globalThis.TEST_DATE  = `${_yr}-${String(_mo).padStart(2,"0")}-${String(_dy).padStart(2,"0")}`;
  globalThis.TEST_DATE2 = `${_yr}-${String(_mo).padStart(2,"0")}-${String(_dy + 1).padStart(2,"0")}`;
}
const TEST_DATE  = globalThis.TEST_DATE;
const TEST_DATE2 = globalThis.TEST_DATE2;

let pass = 0;
let fail = 0;
let skipped = 0;

function ok(label, cond, extra = "") {
  if (cond) { console.log(`  ✓ ${label}`); pass++; }
  else { console.error(`  ✗ ${label}${extra ? " — " + extra : ""}`); fail++; }
}
function skip(label, reason) {
  console.log(`  — SKIP ${label} [${reason}]`);
  skipped++;
}
function step(n, label) { console.log(`\nStep ${n}: ${label}`); }
function header(title) { console.log(`\n${"═".repeat(60)}\n${title}\n${"═".repeat(60)}`); }

async function auth() {
  const r = await fetch(`${BASE}/api/dev-autologin`);
  const { token } = await r.json();
  return token;
}

async function api(token, method, path, body) {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  return { status: r.status, body: data };
}

function idKey(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function near(a, b, tol = 0.01) {
  return Math.abs(a - b) <= tol;
}

// ══════════════════════════════════════════════════════════════════════════════
// AUTH
header("AUTENTICACIÓN");
const token = await auth();
ok("auth token obtained", !!token);

// Close any leftover test caja (1800s era) so our apertura can proceed
{
  const r = await api(token, "GET", "/api/caja?estado=abierta&limit=1");
  const existing = r.body.cajas?.[0];
  if (existing && existing.fechaComercial?.startsWith("18")) {
    console.log(`  ℹ Closing leftover test caja: ${existing.id} (${existing.fechaComercial})`);
    await api(token, "POST", `/api/caja/${existing.id}/cierre`, {
      efectivoContado: existing.fondoInicial,
      justificacionDiferencia: "cleanup_prev_test",
    });
  } else if (existing) {
    console.log(`  ⚠ Real caja is open: ${existing.id}. Tests that need apertura will fail.`);
  }
}

// ── Baseline CxC/CxP snapshot BEFORE creating any test data ──────────────────
// Historical snapshots accumulate across test runs; assertions use delta from baseline.
let baseCxC = 0;
let baseCxP = 0;
{
  // Query with a non-existent cajaId so we get pure CxC/CxP without caja-specific data
  const rb = await api(token, "GET", `/api/caja/resumen?fecha=${TEST_DATE}&cajaId=__baseline__`);
  baseCxC = rb.body.cuentas?.porCobrar ?? 0;
  baseCxP = rb.body.cuentas?.porPagar  ?? 0;
  console.log(`  ℹ Baseline CxC=${baseCxC} CxP=${baseCxP} (accumulated historical at ${TEST_DATE})`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("DÍA 1 — APERTURA");

let cajaId1 = null;
let ventaAId, ventaBId, ventaCId, ventaDId, ventaEId;
let compraAId, compraBId;
let gastoGasId, gastoPubliId;

step(1, "Apertura de caja con fondo inicial S/100");
{
  const r = await api(token, "POST", "/api/caja", {
    fondoInicial:   100,
    responsable:    "cajera_test",
    observaciones:  "Día 1 — test integración",
    idempotencyKey: idKey("aper-dia1"),
    fechaComercial: TEST_DATE,
  });
  ok("apertura 201", r.status === 201, `got ${r.status} ${r.body.error}`);
  ok("fondoInicial = 100", r.body.caja?.fondoInicial === 100);
  ok("estado = abierta", r.body.caja?.estado === "abierta");
  cajaId1 = r.body.caja?.id;
  ok("cajaId1 assigned", !!cajaId1, cajaId1);
}

// ══════════════════════════════════════════════════════════════════════════════
header("DÍA 1 — VENTAS");
// Product combinations verified to yield exact totals:
// A: pequeño-dilema×4 (88) + chiguan-alitas×1 (12) = 100
// B: santo-pecado×3 (138) + chiguan-alitas×1 (12) = 150
// C: duo-dilema×2 (68) + chiguan-alitas×1 (12) = 80
// D: pequeño-dilema×3 (66) + santo-pecado×1 with [extra-papas,extra-salsa] (46+8=54) = 120
// E: pequeño-dilema×1 with [extra-papas,extra-papas] (22+10=32) + chiguan-alitas×1 with [extra-salsa,extra-salsa] (12+6=18) = 50

const baseBody = (cart, ikey, fecha = TEST_DATE) => ({
  cart,
  clienteName:      "Cliente Test F3",
  deliveryModality: "recojo",
  channel:          "presencial",
  idempotencyKey:   ikey,
  fecha,
});

step(2, "Venta A — S/100 efectivo");
{
  const r = await api(token, "POST", "/api/ventas", baseBody([
    { id: "pequeno-dilema", qty: 4, price: 22 },
    { id: "chiguan-alitas", qty: 1, price: 12 },
  ], idKey("vA")));
  ok("venta A 201", r.status === 201, `${r.status} ${r.body.error}`);
  ok("venta A totalPrice = 100", near(r.body.sale?.totalPrice, 100), `got ${r.body.sale?.totalPrice}`);
  ventaAId = r.body.sale?.id;

  const pr = await api(token, "POST", `/api/ventas/${ventaAId}/pagos`, {
    method: "efectivo", amount: 100, idempotencyKey: idKey("pA"),
    importeRecibido: 100, fecha: TEST_DATE,
  });
  ok("pago venta A 201", pr.status === 201, `${pr.status} ${pr.body.error}`);
  ok("venta A paymentState = pagado", pr.body.paymentState === "pagado");
}

step(3, "Venta B — S/150 Yape");
{
  const r = await api(token, "POST", "/api/ventas", baseBody([
    { id: "santo-pecado",   qty: 3, price: 46 },
    { id: "chiguan-alitas", qty: 1, price: 12 },
  ], idKey("vB")));
  ok("venta B 201", r.status === 201, `${r.status} ${r.body.error}`);
  ok("venta B totalPrice = 150", near(r.body.sale?.totalPrice, 150), `got ${r.body.sale?.totalPrice}`);
  ventaBId = r.body.sale?.id;

  const pr = await api(token, "POST", `/api/ventas/${ventaBId}/pagos`, {
    method: "yape", amount: 150, idempotencyKey: idKey("pB"), fecha: TEST_DATE,
  });
  ok("pago venta B 201", pr.status === 201, `${pr.status} ${pr.body.error}`);
  ok("venta B paymentState = pagado", pr.body.paymentState === "pagado");
}

step(4, "Venta C — S/80 Plin");
{
  const r = await api(token, "POST", "/api/ventas", baseBody([
    { id: "duo-dilema",     qty: 2, price: 34 },
    { id: "chiguan-alitas", qty: 1, price: 12 },
  ], idKey("vC")));
  ok("venta C 201", r.status === 201, `${r.status} ${r.body.error}`);
  ok("venta C totalPrice = 80", near(r.body.sale?.totalPrice, 80), `got ${r.body.sale?.totalPrice}`);
  ventaCId = r.body.sale?.id;

  const pr = await api(token, "POST", `/api/ventas/${ventaCId}/pagos`, {
    method: "plin", amount: 80, idempotencyKey: idKey("pC"), fecha: TEST_DATE,
  });
  ok("pago venta C 201", pr.status === 201);
}

step(5, "Venta D — S/120 transferencia");
{
  const r = await api(token, "POST", "/api/ventas", baseBody([
    { id: "pequeno-dilema", qty: 3, price: 22 },
    { id: "santo-pecado",   qty: 1, price: 54, extras: ["extra-papas", "extra-salsa"] },
  ], idKey("vD")));
  ok("venta D 201", r.status === 201, `${r.status} ${r.body.error}`);
  ok("venta D totalPrice = 120", near(r.body.sale?.totalPrice, 120), `got ${r.body.sale?.totalPrice}`);
  ventaDId = r.body.sale?.id;

  const pr = await api(token, "POST", `/api/ventas/${ventaDId}/pagos`, {
    method: "transferencia", amount: 120, idempotencyKey: idKey("pD"), fecha: TEST_DATE,
  });
  ok("pago venta D 201", pr.status === 201);
}

step(6, "Venta E — S/50, pago parcial S/30 efectivo (S/20 pendiente)");
{
  const r = await api(token, "POST", "/api/ventas", baseBody([
    { id: "pequeno-dilema", qty: 1, price: 32, extras: ["extra-papas", "extra-papas"] },
    { id: "chiguan-alitas", qty: 1, price: 18, extras: ["extra-salsa", "extra-salsa"] },
  ], idKey("vE")));
  ok("venta E 201", r.status === 201, `${r.status} ${r.body.error}`);
  ok("venta E totalPrice = 50", near(r.body.sale?.totalPrice, 50), `got ${r.body.sale?.totalPrice}`);
  ventaEId = r.body.sale?.id;

  const pr = await api(token, "POST", `/api/ventas/${ventaEId}/pagos`, {
    method: "efectivo", amount: 30, importeRecibido: 30, idempotencyKey: idKey("pE"), fecha: TEST_DATE,
  });
  ok("pago parcial venta E 201", pr.status === 201);
  ok("venta E paymentState = parcial", pr.body.paymentState === "parcial",
    `got ${pr.body.paymentState}`);
  ok("venta E saldoPendiente = 20", near(pr.body.saldoPendiente, 20),
    `got ${pr.body.saldoPendiente}`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("DÍA 1 — COMPRAS");

step(7, "Compra A — S/100 efectivo (contado)");
{
  const r = await api(token, "POST", "/api/compras", {
    proveedorNombre: "Proveedor Test F3",
    fecha:          TEST_DATE,
    modalidadPago:  "contado",
    medio:          "efectivo",
    items: [{ nombre: "Pollo test", cantidad: 1, unidad: "kg", precioUnitario: 100, importe: 100 }],
    idempotencyKey: idKey("cA"),
  });
  ok("compra A 201", r.status === 201, `${r.status} ${r.body.error}`);
  ok("compra A total = 100", near(r.body.compra?.total, 100), `got ${r.body.compra?.total}`);
  ok("compra A estadoPago = pagado", r.body.compra?.estadoPago === "pagado",
    `got ${r.body.compra?.estadoPago}`);
  compraAId = r.body.compra?.id;
}

step(8, "Compra B — S/80 crédito (sin pago inmediato)");
{
  const r = await api(token, "POST", "/api/compras", {
    proveedorNombre: "Proveedor Test F3",
    fecha:          TEST_DATE,
    modalidadPago:  "credito",
    items: [{ nombre: "Papas test", cantidad: 1, unidad: "kg", precioUnitario: 80, importe: 80 }],
    idempotencyKey: idKey("cB"),
  });
  ok("compra B 201", r.status === 201, `${r.status} ${r.body.error}`);
  ok("compra B total = 80", near(r.body.compra?.total, 80), `got ${r.body.compra?.total}`);
  ok("compra B estadoPago = pendiente", r.body.compra?.estadoPago === "pendiente",
    `got ${r.body.compra?.estadoPago}`);
  compraBId = r.body.compra?.id;
}

// ══════════════════════════════════════════════════════════════════════════════
header("DÍA 1 — GASTOS");

step(9, "Gasto Gas — S/30 efectivo (contado)");
{
  const r = await api(token, "POST", "/api/gastos", {
    categoria:      "operativos",
    concepto:       "Gas test F3",
    importe:        30,
    fecha:          TEST_DATE,
    modalidadPago:  "contado",
    medio:          "efectivo",
    idempotencyKey: idKey("gG"),
  });
  ok("gasto gas 201", r.status === 201, `${r.status} ${r.body.error}`);
  ok("gasto gas importe = 30", near(r.body.gasto?.importe, 30));
  ok("gasto gas estadoPago = pagado", r.body.gasto?.estadoPago === "pagado",
    `got ${r.body.gasto?.estadoPago}`);
  gastoGasId = r.body.gasto?.id;
}

step(10, "Gasto Publicidad — S/20 Yape (contado)");
{
  const r = await api(token, "POST", "/api/gastos", {
    categoria:      "marketing",
    concepto:       "Publicidad test F3",
    importe:        20,
    fecha:          TEST_DATE,
    modalidadPago:  "contado",
    medio:          "yape",
    idempotencyKey: idKey("gP"),
  });
  ok("gasto publicidad 201", r.status === 201, `${r.status} ${r.body.error}`);
  ok("gasto publicidad importe = 20", near(r.body.gasto?.importe, 20));
  gastoPubliId = r.body.gasto?.id;
}

// ══════════════════════════════════════════════════════════════════════════════
header("DÍA 1 — MOVIMIENTOS Y DEVOLUCIÓN");

step(11, "Retiro propietario — S/40 efectivo");
{
  const r = await api(token, "POST", `/api/caja/${cajaId1}/movimientos`, {
    tipo:           "retiro_propietario",
    importe:        40,
    medioOrigen:    "efectivo",
    motivo:         "Retiro test F3",
    idempotencyKey: idKey("ret"),
  });
  ok("retiro 201", r.status === 201, `${r.status} ${r.body.error}`);
  ok("retiro importe = 40", near(r.body.movimiento?.importe, 40));
}

step(12, "Devolución comercial Venta B — S/10 Yape");
{
  const r = await api(token, "POST", `/api/ventas/${ventaBId}/devolucion`, {
    importe:        10,
    medio:          "yape",
    motivo:         "Devolución test F3",
    fechaEfectiva:  TEST_DATE,
    idempotencyKey: idKey("dev"),
  });
  ok("devolucion 201 or 200", r.status === 200 || r.status === 201,
    `${r.status} ${r.body.error}`);
  ok("devolucion importe = 10", near(r.body.devolucion?.importe, 10),
    `got ${r.body.devolucion?.importe}`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("DÍA 1 — RESUMEN FINANCIERO ANTES DE CIERRE");

step(13, "Verificar resumen con todos los indicadores exactos");
{
  const r = await api(token, "GET", `/api/caja/resumen?fecha=${TEST_DATE}&cajaId=${cajaId1}`);
  ok("resumen 200", r.status === 200, `${r.status}`);

  const v = r.body.ventas;
  const d = r.body.dinero;
  const c = r.body.compras;
  const g = r.body.gastos;
  const f = r.body.flujos;
  const cu = r.body.cuentas;

  // ── VENTAS ──
  ok("ventas brutas = 500",     near(v?.brutas, 500),  `got ${v?.brutas}`);
  ok("devoluciones ventas = 10",near(v?.devoluciones, 10), `got ${v?.devoluciones}`);
  ok("ventas netas = 490",      near(v?.netas, 490),   `got ${v?.netas}`);
  ok("cobros brutos = 480",     near(v?.totalCobrado, 480), `got ${v?.totalCobrado}`);
  ok("cobros netos = 470",      near(v?.cobradoNeto, 470), `got ${v?.cobradoNeto}`);
  ok("transacciones = 5",       v?.transacciones === 5, `got ${v?.transacciones}`);

  // ── COBROS POR MEDIO ──
  ok("cobrado efectivo = 130",       near(v?.cobradoPorMedio?.efectivo, 130), `got ${v?.cobradoPorMedio?.efectivo}`);
  ok("cobrado yape = 150",           near(v?.cobradoPorMedio?.yape, 150), `got ${v?.cobradoPorMedio?.yape}`);
  ok("cobrado plin = 80",            near(v?.cobradoPorMedio?.plin, 80), `got ${v?.cobradoPorMedio?.plin}`);
  ok("cobrado transferencia = 120",  near(v?.cobradoPorMedio?.transferencia, 120), `got ${v?.cobradoPorMedio?.transferencia}`);

  // ── COMPRAS ──
  ok("compras registradas = 180",  near(c?.registradas, 180), `got ${c?.registradas}`);
  ok("compras pagadas = 100",      near(c?.pagadasHoy, 100), `got ${c?.pagadasHoy}`);
  ok("compras saldo pendiente = 80", near(c?.saldoPendiente, 80), `got ${c?.saldoPendiente}`);

  // ── GASTOS ──
  ok("gastos pagados = 50",  near(g?.pagadosHoy, 50), `got ${g?.pagadosHoy}`);

  // ── EFECTIVO ──
  ok("efectivo cobrado = 130",       near(d?.efectivoCobrado, 130), `got ${d?.efectivoCobrado}`);
  ok("efectivo pagado compras = 100",near(d?.efectivoPagadoCompras, 100), `got ${d?.efectivoPagadoCompras}`);
  ok("efectivo pagado gastos = 30",  near(d?.efectivoPagadoGastos, 30), `got ${d?.efectivoPagadoGastos}`);
  ok("efectivo retiros = 40",        near(d?.efectivoRetiros, 40), `got ${d?.efectivoRetiros}`);
  ok("efectivo esperado = 60",       near(d?.efectivoEsperado, 60), `got ${d?.efectivoEsperado}`);

  // ── NETOS POR MEDIO (conciliación) ──
  const mp = d?.movimientosPorMedio;
  ok("neto yape = 120",         near(mp?.yape?.saldoNeto, 120), `got ${mp?.yape?.saldoNeto}`);
  ok("neto plin = 80",          near(mp?.plin?.saldoNeto, 80), `got ${mp?.plin?.saldoNeto}`);
  ok("neto transferencia = 120",near(mp?.transferencia?.saldoNeto, 120), `got ${mp?.transferencia?.saldoNeto}`);
  // efectivo saldoNeto = cobrado(130) - pagosCompras(100) - pagosGastos(30) - retiros(40) = -40
  // fondoInicial (100) is tracked separately → efectivoEsperado = fondoInicial + saldoNeto = 60
  ok("neto efectivo saldoNeto = -40 (fondoInicial separado)",
    near(mp?.efectivo?.saldoNeto, -40), `got ${mp?.efectivo?.saldoNeto}`);

  // ── CUENTAS (delta from baseline to isolate from accumulated historical data) ──
  ok("cuentas por cobrar delta = 20", near((cu?.porCobrar ?? 0) - baseCxC, 20), `got delta=${(cu?.porCobrar ?? 0) - baseCxC} (raw=${cu?.porCobrar})`);
  ok("cuentas por pagar delta = 80",  near((cu?.porPagar  ?? 0) - baseCxP, 80), `got delta=${(cu?.porPagar  ?? 0) - baseCxP} (raw=${cu?.porPagar})`);

  // ── FLUJOS ──
  // flujoOperativo = cobradoNeto - comprasPagadas - gastosPagados = 470 - 100 - 50 = 320
  ok("flujo operativo = 320", near(f?.flujoOperativo, 320), `got ${f?.flujoOperativo}`);
  // variacionNeta = flujoOperativo - retiros = 320 - 40 = 280
  ok("variacion neta = 280", near(f?.variacionNeta, 280), `got ${f?.variacionNeta}`);
  // saldoConsolidado = fondoInicial (100) + saldo efectivo (60) + yape (120) + plin (80) + transferencia (120) = 380
  // Note: fondoInicial is ADDED separately to efectivo saldoNeto in the formula
  ok("saldo consolidado = 380", near(f?.saldoConsolidado, 380), `got ${f?.saldoConsolidado}`);

  // Cross-check: 60 + 120 + 80 + 120 = 380 ✓ (efectivoEsperado + yapeNeto + plinNeto + transNeto)
  const crossCheck = (d?.efectivoEsperado ?? 0) + (mp?.yape?.saldoNeto ?? 0)
                   + (mp?.plin?.saldoNeto ?? 0) + (mp?.transferencia?.saldoNeto ?? 0);
  ok("cross-check 60+120+80+120 = 380", near(crossCheck, 380), `got ${crossCheck}`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("DÍA 1 — CIERRE DE CAJA");

step(14, "Cierre con efectivo contado = S/60 (diferencia esperada = S/0)");
let cierreDataDia1 = null;
{
  const r = await api(token, "POST", `/api/caja/${cajaId1}/cierre`, {
    efectivoContado: 60,
    // No justificacion needed: diferencia should be 0
  });
  ok("cierre 200", r.status === 200, `${r.status} ${r.body.error ?? JSON.stringify(r.body).slice(0, 100)}`);
  ok("caja estado = cerrada", r.body.caja?.estado === "cerrada");
  ok("diferencia = 0", near(r.body.cierreData?.diferencia, 0), `got ${r.body.cierreData?.diferencia}`);
  ok("efectivoEsperado = 60", near(r.body.cierreData?.efectivoEsperado, 60),
    `got ${r.body.cierreData?.efectivoEsperado}`);
  ok("totalVendido = 500", near(r.body.cierreData?.totalVendido, 500),
    `got ${r.body.cierreData?.totalVendido}`);
  ok("comprasPagadas = 100", near(r.body.cierreData?.comprasPagadas, 100),
    `got ${r.body.cierreData?.comprasPagadas}`);
  ok("gastosPagados = 50", near(r.body.cierreData?.gastosPagados, 50),
    `got ${r.body.cierreData?.gastosPagados}`);
  ok("efectivoRetiros = 40", near(r.body.cierreData?.efectivoRetiros, 40),
    `got ${r.body.cierreData?.efectivoRetiros}`);
  cierreDataDia1 = r.body.cierreData;
}

step(15, "Conciliaciones generadas automáticamente");
{
  const r = await api(token, "GET", `/api/conciliacion?cajaId=${cajaId1}`);
  ok("conciliaciones 200", r.status === 200);
  ok("tiene conciliaciones", r.body.total >= 4, `got ${r.body.total}`);

  const concs = r.body.conciliaciones ?? [];
  const yaupe = concs.find(c => c.medio === "yape");
  const plin  = concs.find(c => c.medio === "plin");
  const trans = concs.find(c => c.medio === "transferencia");
  const efect = concs.find(c => c.medio === "efectivo");

  ok("concil. yape importeEsperado = 120",
    yaupe && near(yaupe.importeEsperado, 120), `got ${yaupe?.importeEsperado}`);
  ok("concil. plin importeEsperado = 80",
    plin  && near(plin.importeEsperado, 80),  `got ${plin?.importeEsperado}`);
  ok("concil. transf importeEsperado = 120",
    trans && near(trans.importeEsperado, 120), `got ${trans?.importeEsperado}`);
  ok("concil. efectivo importeEsperado = 60",
    efect && near(efect.importeEsperado, 60), `got ${efect?.importeEsperado}`);

  // Verify conciliacion detail includes net components
  if (yaupe?.detalle) {
    ok("detalle yape cobrado = 150", near(yaupe.detalle.cobrado, 150), `got ${yaupe.detalle.cobrado}`);
    ok("detalle yape devuelto = 10", near(yaupe.detalle.devuelto, 10), `got ${yaupe.detalle.devuelto}`);
    ok("detalle yape pagosGastos = 20", near(yaupe.detalle.pagosGastos, 20), `got ${yaupe.detalle.pagosGastos}`);
  }
}

step(16, "Verificar conciliación — exacta vs con discrepancia");
{
  const r = await api(token, "GET", `/api/conciliacion?cajaId=${cajaId1}`);
  const yaupe = r.body.conciliaciones?.find(c => c.medio === "yape");

  if (yaupe) {
    // Verificar con importe exacto → conciliado
    const r1 = await api(token, "POST", "/api/conciliacion", {
      id: yaupe.id, importeVerificado: 120,
    });
    ok("conciliado exacto → estado conciliado", r1.body.conciliacion?.estado === "conciliado");
    ok("diferencia exacta = 0", near(r1.body.conciliacion?.diferencia, 0));

    // Verificar con discrepancia → discrepancia
    const r2 = await api(token, "POST", "/api/conciliacion", {
      id: yaupe.id, importeVerificado: 115, notas: "Ajuste por comisión digital",
    });
    ok("discrepancia → estado discrepancia", r2.body.conciliacion?.estado === "discrepancia");
    ok("diferencia = -5", near(r2.body.conciliacion?.diferencia, -5), `got ${r2.body.conciliacion?.diferencia}`);
  } else {
    skip("conciliacion yape verify (no conciliacion found)", "data issue");
    skip("conciliacion yape verify (no conciliacion found)", "data issue");
    skip("conciliacion yape verify (no conciliacion found)", "data issue");
    skip("conciliacion yape verify (no conciliacion found)", "data issue");
  }
}

// ══════════════════════════════════════════════════════════════════════════════
header("ESCENARIO 2 — DIFERENCIA DE CAJA S/5");

let cajaId2 = null;
step(17, "Apertura caja escenario 2 (fecha = TEST_DATE + suffix para no colisionar)");
{
  // Use a third test date to avoid conflicts
  const r = await api(token, "POST", "/api/caja", {
    fondoInicial:   100,
    responsable:    "cajera_test",
    idempotencyKey: idKey("aper-esc2"),
    fechaComercial: "1900-01-17",
  });
  ok("apertura esc2 201", r.status === 201, `${r.status} ${r.body.error}`);
  cajaId2 = r.body.caja?.id;
}

step(18, "Cierre esc2 — efectivoContado = S/105 (diferencia = S/+5)");
{
  // With fondoInicial=100 and no ventas/payments: efectivoEsperado = 100
  // effectivoContado = 105 → diferencia = +5
  const rBad = await api(token, "POST", `/api/caja/${cajaId2}/cierre`, {
    efectivoContado: 105,
    // No justificacion → should fail with 422
  });
  ok("sin justificacion → 422", rBad.status === 422, `got ${rBad.status}`);
  ok("error includes diferencia info", rBad.body.diferencia != null, `body: ${JSON.stringify(rBad.body).slice(0,100)}`);

  const rOk = await api(token, "POST", `/api/caja/${cajaId2}/cierre`, {
    efectivoContado:         105,
    justificacionDiferencia: "Encontré dinero extra en gaveta",
  });
  ok("con justificacion → 200", rOk.status === 200, `${rOk.status} ${rOk.body.error}`);
  ok("diferencia = 5", near(rOk.body.cierreData?.diferencia, 5), `got ${rOk.body.cierreData?.diferencia}`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("DÍA 2 — COBRO PENDIENTE Y PAGO A PROVEEDOR");

let cajaId3 = null;
step(19, "Apertura caja Día 2");
{
  const r = await api(token, "POST", "/api/caja", {
    fondoInicial:   50,
    idempotencyKey: idKey("aper-dia2"),
    fechaComercial: TEST_DATE2,
  });
  ok("apertura día 2 201", r.status === 201, `${r.status} ${r.body.error}`);
  cajaId3 = r.body.caja?.id;
}

step(20, "Cobrar S/20 pendientes de Venta E (createdAt = now = Día 2 test)");
let pagoEDia2 = null;
{
  const ikey = idKey("pE-dia2");
  const r = await api(token, "POST", `/api/ventas/${ventaEId}/pagos`, {
    method: "efectivo", amount: 20, importeRecibido: 20, idempotencyKey: ikey, fecha: TEST_DATE2,
  });
  ok("cobro pendiente 201", r.status === 201, `${r.status} ${r.body.error}`);
  ok("venta E ahora pagado", r.body.paymentState === "pagado", `got ${r.body.paymentState}`);
  ok("venta E saldoPendiente = 0", near(r.body.saldoPendiente, 0), `got ${r.body.saldoPendiente}`);
  pagoEDia2 = { saleId: ventaEId, amount: 20, method: "efectivo" };
}

step(21, "Pagar S/80 a proveedor (Compra B)");
{
  const r = await api(token, "POST", `/api/compras/${compraBId}/pagos`, {
    importe:        80,
    medio:          "efectivo",
    fechaEfectiva:  TEST_DATE2,
    idempotencyKey: idKey("cpB-dia2"),
  });
  ok("pago proveedor 201 or 200", r.status === 201 || r.status === 200,
    `${r.status} ${r.body.error}`);
  ok("compra B ahora pagado", r.body.estadoPago === "pagado", `got ${r.body.estadoPago}`);
  ok("compra B saldoPendiente = 0", near(r.body.saldoPendiente, 0), `got ${r.body.saldoPendiente}`);
}

step(22, "Verificar que Día 1 cierre permanece intacto");
{
  const r = await api(token, "GET", `/api/caja/${cajaId1}`);
  ok("caja día 1 estado = cerrada", r.body.caja?.estado === "cerrada");
  ok("caja día 1 cierre intacto", !!r.body.caja?.cierre?.fechaCierre);
  ok("caja día 1 efectivoEsperado sin cambio = 60",
    near(r.body.caja?.cierre?.efectivoEsperado, 60),
    `got ${r.body.caja?.cierre?.efectivoEsperado}`);
  ok("caja día 1 diferencia sin cambio = 0",
    near(r.body.caja?.cierre?.diferencia, 0),
    `got ${r.body.caja?.cierre?.diferencia}`);
}

step(23, "Cross-day payment attribution — cobro S/20 aparece en Día 2 (no en Día 1)");
{
  // The S/20 payment for Venta E was made with fecha=TEST_DATE2.
  // After the payment-date attribution rewrite, it must appear ONLY in Day-2's report.
  // Day-1's cobros must remain immutable at S/480 (not S/500).
  const r2 = await api(token, "GET", `/api/caja/resumen?fecha=${TEST_DATE2}&cajaId=${cajaId3}`);
  ok("día 2 resumen 200", r2.status === 200);

  const v2 = r2.body.ventas;
  const c2 = r2.body.compras;

  // S/20 payment attributed to Day 2 by fechaEfectiva=TEST_DATE2
  ok("día 2: cobrado total = 20",    near(v2?.totalCobrado, 20), `got ${v2?.totalCobrado}`);
  ok("día 2: cobrado efectivo = 20", near(v2?.cobradoPorMedio?.efectivo, 20), `got ${v2?.cobradoPorMedio?.efectivo}`);

  // S/80 compra B payment attributed to Day 2 by fechaEfectiva=TEST_DATE2
  ok("día 2: compras pagadas = 80",  near(c2?.pagadasHoy, 80), `got ${c2?.pagadasHoy}`);

  // Day-1 cobros must be immutable (S/480, NOT including Day-2 payment)
  const r1 = await api(token, "GET", `/api/caja/resumen?fecha=${TEST_DATE}&cajaId=${cajaId1}`);
  ok("día 1: cobros inmutables = 480", near(r1.body.ventas?.totalCobrado, 480), `got ${r1.body.ventas?.totalCobrado}`);
  ok("día 1: cobrado efectivo = 130", near(r1.body.ventas?.cobradoPorMedio?.efectivo, 130), `got ${r1.body.ventas?.cobradoPorMedio?.efectivo}`);
}

step(24, "Cuentas históricas — snapshot por fecha (inmutabilidad del reporte cerrado)");
{
  // Historical snapshot at end of Day 1:
  //   delta(CxC) = +20 from baseline (Venta E's S/20 not yet paid — payment on Day 2)
  //   delta(CxP) = +80 from baseline (Compra B's S/80 not yet paid — payment on Day 2)
  const r1 = await api(token, "GET", `/api/caja/resumen?fecha=${TEST_DATE}&cajaId=${cajaId1}`);
  ok("día 1 histórico: CxC delta = +20 (venta E pendiente)",
    near((r1.body.cuentas?.porCobrar ?? 0) - baseCxC, 20),
    `got delta=${(r1.body.cuentas?.porCobrar ?? 0) - baseCxC} (raw=${r1.body.cuentas?.porCobrar})`);
  ok("día 1 histórico: CxP delta = +80 (compra B pendiente)",
    near((r1.body.cuentas?.porPagar ?? 0) - baseCxP, 80),
    `got delta=${(r1.body.cuentas?.porPagar ?? 0) - baseCxP} (raw=${r1.body.cuentas?.porPagar})`);

  // Historical snapshot at end of Day 2:
  //   delta(CxC) = 0 from baseline (Venta E fully paid by TEST_DATE2)
  //   delta(CxP) = 0 from baseline (Compra B fully paid by TEST_DATE2)
  const r2 = await api(token, "GET", `/api/caja/resumen?fecha=${TEST_DATE2}&cajaId=${cajaId3}`);
  ok("día 2: CxC delta = 0 (venta E cobrada)",
    near((r2.body.cuentas?.porCobrar ?? 0) - baseCxC, 0),
    `got delta=${(r2.body.cuentas?.porCobrar ?? 0) - baseCxC} (raw=${r2.body.cuentas?.porCobrar})`);
  ok("día 2: CxP delta = 0 (compra B pagada)",
    near((r2.body.cuentas?.porPagar ?? 0) - baseCxP, 0),
    `got delta=${(r2.body.cuentas?.porPagar ?? 0) - baseCxP} (raw=${r2.body.cuentas?.porPagar})`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("PRUEBAS DE BORDE — CONCURRENCIA Y ROBUSTEZ");

// Close cajaId3 (Día 2) before concurrency tests so we can open new test cajas
if (cajaId3) {
  const rCheck = await api(token, "GET", `/api/caja/${cajaId3}`);
  if (rCheck.body.caja?.estado === "abierta") {
    await api(token, "POST", `/api/caja/${cajaId3}/cierre`, {
      efectivoContado: 70, justificacionDiferencia: "cleanup antes pruebas borde",
    });
  }
  cajaId3 = null; // prevent double-close at end
}

step(25, "Doble apertura simultánea bloqueada");
{
  const ikey1 = idKey("aper-conc1");
  const ikey2 = idKey("aper-conc2");

  // Open one test caja
  const r1 = await api(token, "POST", "/api/caja", {
    fondoInicial: 50, idempotencyKey: ikey1, fechaComercial: "1900-02-01",
  });

  // Try to open another concurrently — should 409
  const r2 = await api(token, "POST", "/api/caja", {
    fondoInicial: 75, idempotencyKey: ikey2, fechaComercial: "1900-02-01",
  });
  ok("doble apertura → 409", r2.status === 409, `got ${r2.status}`);

  // Clean up — close whatever is open
  const cleanup = await api(token, "GET", "/api/caja?estado=abierta&limit=1");
  const toClose = cleanup.body.cajas?.[0];
  if (toClose) {
    await api(token, "POST", `/api/caja/${toClose.id}/cierre`, {
      efectivoContado: toClose.fondoInicial,
      justificacionDiferencia: "cleanup_test",
    });
  }
}

step(26, "Inmutabilidad del historial de cierre Día 1");
{
  // Try to close an already-closed caja
  const r = await api(token, "POST", `/api/caja/${cajaId1}/cierre`, {
    efectivoContado: 999,
  });
  ok("cierre doble → 409", r.status === 409, `got ${r.status}`);

  // Verify the original cierreData is unchanged
  const r2 = await api(token, "GET", `/api/caja/${cajaId1}`);
  ok("cierreData original intacto", near(r2.body.caja?.cierre?.efectivoContado, 60),
    `got ${r2.body.caja?.cierre?.efectivoContado}`);
}

step(27, "Venta con pago parcial — estado intermedio");
{
  const v = await api(token, "POST", "/api/ventas", baseBody([
    { id: "duo-dilema", qty: 1, price: 34 },
  ], idKey("v-parcial"), TEST_DATE2));
  ok("venta parcial creada", v.status === 201);
  const vid = v.body.sale?.id;

  // Pay half: S/17 of S/34 — no change (paid < saldo)
  const p1 = await api(token, "POST", `/api/ventas/${vid}/pagos`, {
    method: "efectivo", amount: 17, idempotencyKey: idKey("pp1"),
  });
  ok("pago parcial 1 → parcial", p1.body.paymentState === "parcial",
    `got ${p1.body.paymentState}`);

  // Pay remainder with overpayment: S/20 on S/17 remaining → vuelto = S/3
  // vuelto = Max(0, receivedCents - saldoCents) = Max(0, 2000 - 1700) = 300 → S/3
  const p2 = await api(token, "POST", `/api/ventas/${vid}/pagos`, {
    method: "efectivo", amount: 20, idempotencyKey: idKey("pp2"),
  });
  ok("vuelto calculado", near(p2.body.vuelto, 3), `got ${p2.body.vuelto}`);
  ok("pago restante → pagado", p2.body.paymentState === "pagado",
    `got ${p2.body.paymentState}`);
}

step(28, "Movimiento en caja cerrada rechazado");
{
  const r = await api(token, "POST", `/api/caja/${cajaId1}/movimientos`, {
    tipo: "ajuste", importe: 5, motivo: "post-cierre",
    idempotencyKey: idKey("post-close"),
  });
  ok("movimiento post-cierre → 409", r.status === 409, `got ${r.status}`);
}

step(29, "Validación: comprasPagadas manual IGNORADO en cierre");
{
  // Attempt to open a new caja and close with manual comprasPagadas
  // The backend should ignore it and calculate from records
  const r = await api(token, "POST", "/api/caja", {
    fondoInicial: 0, idempotencyKey: idKey("aper-val"),
    fechaComercial: "1900-03-01",
  });
  const vid = r.body.caja?.id;
  if (vid) {
    const cr = await api(token, "POST", `/api/caja/${vid}/cierre`, {
      efectivoContado: 0,
      comprasPagadas:  9999,  // Should be ignored
      gastosPagados:   9999,  // Should be ignored
    });
    ok("cierre ignora comprasPagadas manual", cr.status === 200,
      `${cr.status} ${cr.body.error}`);
    // efectivoEsperado should be 0 (no actual payments), not affected by manual values
    ok("efectivoEsperado from records (not manual)", near(cr.body.cierreData?.efectivoEsperado, 0),
      `got ${cr.body.cierreData?.efectivoEsperado}`);
  } else {
    ok("caja para validacion created", false);
    ok("efectivoEsperado from records (not manual)", false);
  }
}

// ══════════════════════════════════════════════════════════════════════════════
header("PRUEBAS DE FECHAS");

step(30, "limaDateFromISO no desplaza fechas comerciales YYYY-MM-DD");
{
  // Test by checking that a venta with fecha="2026-12-23" appears in the
  // resumen for "2026-12-23", not "2026-12-22"
  // We test this by calling GET /api/ventas and checking the venta we created
  // has fecha = TEST_DATE (not shifted)
  const r = await api(token, "GET", `/api/ventas?desde=${TEST_DATE}&hasta=${TEST_DATE}`);
  // Note: ventas route filters by createdAt (Lima time), not by fecha
  // So we verify via the financial service instead
  const resR = await api(token, "GET", `/api/caja/resumen?fecha=${TEST_DATE}&cajaId=${cajaId1}`);
  ok("ventas de TEST_DATE aparecen en su resumen correcto",
    near(resR.body.ventas?.brutas, 500), `got ${resR.body.ventas?.brutas}`);

  // And NOT in the previous date's resumen
  const prevDate = "1900-01-14";
  const prevR = await api(token, "GET", `/api/caja/resumen?fecha=${prevDate}`);
  ok("ventas de TEST_DATE NO aparecen en fecha anterior",
    near(prevR.body.ventas?.brutas, 0), `got ${prevR.body.ventas?.brutas}`);
}

step(31, "Fecha comercial a principios de mes (límite de mes)");
{
  // 1900-02-01 — verify resumen works without error on month boundary
  const r = await api(token, "GET", "/api/caja/resumen?fecha=1900-02-01");
  ok("resumen first-of-month 200", r.status === 200);
  ok("resumen first-of-month zero ventas", near(r.body.ventas?.brutas, 0));
}

step(32, "Resumen de hoy con estructura completa");
{
  const { limaToday } = await import(`file:///Users/gianpierre/Desktop/Santo%20Dilema/santo-dilema/lib/money.ts`).catch(() => ({ limaToday: () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" }) }));
  const today = typeof limaToday === "function" ? limaToday() : new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
  const r = await api(token, "GET", `/api/caja/resumen?fecha=${today}`);
  ok("resumen hoy 200", r.status === 200);
  ok("resumen hoy tiene ventas section", typeof r.body.ventas === "object");
  ok("resumen hoy tiene dinero section", typeof r.body.dinero === "object");
  ok("resumen hoy tiene rentabilidad section", typeof r.body.rentabilidad === "object");
  ok("resumen hoy tiene flujos section", typeof r.body.flujos === "object");
  ok("resumen hoy tiene cuentas section", typeof r.body.cuentas === "object");
}

// ══════════════════════════════════════════════════════════════════════════════
// CLOSE DAY 2 (cleanup)
if (cajaId3) {
  const cr3 = await api(token, "POST", `/api/caja/${cajaId3}/cierre`, {
    efectivoContado: 70, justificacionDiferencia: "test cleanup día 2",
  });
  if (cr3.status !== 200) {
    console.log(`  ℹ Warning: could not close cajaId3: ${cr3.status} ${cr3.body.error}`);
  }
}

// ══════════════════════════════════════════════════════════════════════════════
console.log(`\n${"═".repeat(60)}`);
console.log(`RESULTADOS FASE 3 — INTEGRACIÓN FINANCIERA`);
console.log(`${"═".repeat(60)}`);
console.log(`${pass} passed  |  ${fail} failed  |  ${skipped} skipped`);

if (fail > 0) {
  console.error(`\n⚠️  ${fail} assertion(s) FAILED — see ✗ marks above`);
  process.exitCode = 1;
} else {
  console.log(`\n✅ All assertions passed`);
}
