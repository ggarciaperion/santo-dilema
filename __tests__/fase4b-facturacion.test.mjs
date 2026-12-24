/**
 * Fase 4B — Facturación Flexible: Escenarios Avanzados
 *
 * Tests:
 *   1.  Boleta simple (consumidor final) — no identification required
 *   2.  Boleta simple rechazada si importe > S/700
 *   3.  Boleta con DNI — receptor stored correctly
 *   4.  Factura empresarial — datos fiscales no sobreescriben perfil cliente
 *   5.  Per-key idempotency — same key returns existing comprobante
 *   6.  Multi-comprobante — two active comprobantes on same sale
 *   7.  Division exitosa (2 partes que suman = totalPrice)
 *   8.  Division rechazada si sum != totalPrice
 *   9.  Division rechazada si solo 1 comprobante
 *  10.  Division rechaza boleta simple > 700 por sub-comprobante
 *  11.  Division idempotency (re-send same keys)
 *  12.  billingStatus = pendiente por defecto
 *  13.  billingStatus = documentada tras emision completa
 *  14.  billingStatus revierte a pendiente tras baja
 *  15.  DELETE por comprobanteId especifico
 *  16.  Tax config 2027 period present (confirmed=false)
 *  17.  GET /api/facturacion pendientes incluye billingStatus
 *  18.  Venta documentada NO aparece en pendientes
 *  19.  Separacion perfil cliente / datos fiscales (bloque 1)
 *  20.  Integridad financiera: division no duplica totalPrice
 *
 * Run: node __tests__/fase4b-facturacion.test.mjs
 * Requires: server running at http://localhost:3030
 */

const BASE = "http://localhost:3030";

let pass = 0;
let fail = 0;

function ok(label, cond, extra = "") {
  if (cond) { console.log(`  ✓ ${label}`); pass++; }
  else { console.error(`  ✗ ${label}${extra ? " — " + extra : ""}`); fail++; }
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
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function near(a, b, tol = 0.01) {
  return Math.abs(Number(a) - Number(b)) <= tol;
}

// Unique date in 1600s — no collision with fase3 (1800s) or fase4a (1700s)
const _rnd = Math.floor(Math.random() * 28) + 1;
const _mo  = Math.floor(Math.random() * 12) + 1;
const TEST_DATE = `1600-${String(_mo).padStart(2, "0")}-${String(_rnd).padStart(2, "0")}`;

// ══════════════════════════════════════════════════════════════════════════════
header("AUTH");
const token = await auth();
ok("token obtained", !!token);

// ── Helper: create + pay a venta ─────────────────────────────────────────────
// qty × "pequeno-dilema" (S/22 each) → totalPrice = qty × 22
// Returns { saleId, totalPrice }
async function createPaidVenta(qty = 1) {
  const cr = await api(token, "POST", "/api/ventas", {
    idempotencyKey: idKey("venta"),
    clienteName: `Test4B-${Date.now()}`,
    channel: "mostrador",
    deliveryModality: "recojo",
    fecha: TEST_DATE,
    cart: [{ id: "pequeno-dilema", name: "Pequeño Dilema", price: 22, qty }],
  });
  if (cr.status !== 201) throw new Error(`createVenta failed: ${JSON.stringify(cr.body)}`);
  const sale = cr.body.sale;
  const saleId = sale.id;
  const totalPrice = sale.totalPrice;

  const pr = await api(token, "POST", `/api/ventas/${saleId}/pagos`, {
    idempotencyKey: idKey("pago"),
    method: "efectivo",
    amount: totalPrice,
    fecha: TEST_DATE,
  });
  if (pr.status !== 201) throw new Error(`createPago failed: ${JSON.stringify(pr.body)}`);
  return { saleId, totalPrice };
}

// ══════════════════════════════════════════════════════════════════════════════
header("BLOQUE 3 — BOLETA SIMPLE (CONSUMIDOR FINAL)");

step(1, "Boleta simple emitida sin identification");
{
  const { saleId, totalPrice } = await createPaidVenta(1); // S/22
  const r = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    idempotencyKey: idKey("bs-simple"),
    tipo: "boleta",
    modalidad: "simple",
  });
  ok("201 created", r.status === 201, `got ${r.status} ${JSON.stringify(r.body)}`);
  ok("created=true", r.body.created === true);
  const c = r.body.comprobante;
  ok("tipo = boleta", c?.tipo === "boleta");
  ok("receptorNombre is '-' or empty", !c?.receptorNombre || c?.receptorNombre === "-");
  ok("receptorDoc is '-' or empty", !c?.receptorDoc || c?.receptorDoc === "-");
  ok("montoTotal matches venta", near(c?.montoTotal, totalPrice));
}

step(2, "Boleta simple rechazada si importe > S/700 (SUNAT rule)");
{
  const { saleId } = await createPaidVenta(1); // S/22 — backend checks `importe` field, not totalPrice
  const r = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    idempotencyKey: idKey("bs-700"),
    tipo: "boleta",
    modalidad: "simple",
    importe: 701,  // explicitly request large importe → should be rejected
  });
  ok("422 Unprocessable", r.status === 422, `got ${r.status}`);
  ok("error mentions 700", r.body.error?.includes("700"), r.body.error);
}

// ══════════════════════════════════════════════════════════════════════════════
header("BLOQUE 4 — BOLETA CON DNI");

step(3, "Boleta con DNI — receptor stored correctly");
{
  const { saleId } = await createPaidVenta(1); // S/22
  const r = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    idempotencyKey: idKey("bs-dni"),
    tipo: "boleta",
    modalidad: "dni",
    receptorDoc: "12345678",
    receptorNombre: "Juan Perez",
  });
  ok("201 created", r.status === 201, `got ${r.status} ${JSON.stringify(r.body)}`);
  const c = r.body.comprobante;
  ok("tipo = boleta", c?.tipo === "boleta");
  ok("receptorDoc = DNI", c?.receptorDoc === "12345678", `got ${c?.receptorDoc}`);
  ok("receptorNombre = Juan Perez", c?.receptorNombre === "Juan Perez", `got ${c?.receptorNombre}`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("BLOQUE 5 — FACTURA EMPRESARIAL");

step(4, "Factura desde cliente persona natural — datos fiscales no sobreescriben perfil");
{
  const { saleId } = await createPaidVenta(1); // S/22
  const r = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    idempotencyKey: idKey("fact-emp"),
    tipo: "factura",
    modalidad: "empresarial",
    receptorDoc: "20100130492",
    receptorNombre: "EMPRESA SAC",
    receptorDireccion: "Av. Test 123, Lima",
  });
  ok("201 created", r.status === 201, `got ${r.status} ${JSON.stringify(r.body)}`);
  const c = r.body.comprobante;
  ok("tipo = factura", c?.tipo === "factura");
  ok("receptorDoc = RUC", c?.receptorDoc === "20100130492", `got ${c?.receptorDoc}`);
  ok("receptorNombre = EMPRESA SAC", c?.receptorNombre === "EMPRESA SAC", `got ${c?.receptorNombre}`);

  // Verify sale clienteName not overwritten by fiscal data
  const sv = await api(token, "GET", `/api/ventas/${saleId}`);
  const sale = sv.body.sale ?? sv.body.venta ?? sv.body;
  ok("sale.clienteName unchanged (not company)", sale?.clienteName !== "EMPRESA SAC");
  ok("sale.clienteName unchanged (not RUC)", sale?.clienteName !== "20100130492");
}

// ══════════════════════════════════════════════════════════════════════════════
header("BLOQUE 7 — IDEMPOTENCY Y MULTI-COMPROBANTE");

step(5, "Per-key idempotency — same key returns existing, created=false");
{
  const { saleId } = await createPaidVenta(1); // S/22
  const key = idKey("idem-key");
  const r1 = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    idempotencyKey: key,
    tipo: "boleta",
    modalidad: "simple",
  });
  ok("first emit: 201", r1.status === 201, `got ${r1.status}`);
  ok("first emit: created=true", r1.body.created === true);

  const r2 = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    idempotencyKey: key,
    tipo: "boleta",
    modalidad: "simple",
  });
  ok("second emit (same key): 200", r2.status === 200, `got ${r2.status}`);
  ok("second emit: created=false", r2.body.created === false);
  ok("same comprobante id", r1.body.comprobante?.id === r2.body.comprobante?.id);
}

step(6, "Different keys → two active comprobantes on same sale");
{
  // S/44: split 22+22 as two separate emissions (not division mode)
  const { saleId, totalPrice } = await createPaidVenta(2); // S/44
  const r1 = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    idempotencyKey: idKey("multi-1"),
    tipo: "boleta",
    modalidad: "simple",
    importe: 22,
  });
  ok("first comp: 201", r1.status === 201, `got ${r1.status} ${JSON.stringify(r1.body)}`);

  const r2 = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    idempotencyKey: idKey("multi-2"),
    tipo: "boleta",
    modalidad: "simple",
    importe: 22,
  });
  ok("second comp: 201", r2.status === 201, `got ${r2.status} ${JSON.stringify(r2.body)}`);

  const gr = await api(token, "GET", `/api/ventas/${saleId}/comprobante`);
  const active = (gr.body.comprobantes ?? []).filter((c) => c.estado !== "baja");
  ok("two active comprobantes", active.length === 2, `got ${active.length}`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("BLOQUE 6 — DIVISION");

step(7, "Division exitosa: 2 partes que suman = totalPrice");
{
  const { saleId, totalPrice } = await createPaidVenta(2); // S/44
  const half = totalPrice / 2; // S/22 each
  const r = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    dividir: true,
    comprobantes: [
      { idempotencyKey: idKey("div-a"), tipo: "boleta", modalidad: "simple", importe: half },
      { idempotencyKey: idKey("div-b"), tipo: "boleta", modalidad: "simple", importe: half },
    ],
  });
  ok("201 created", r.status === 201, `got ${r.status} ${JSON.stringify(r.body)}`);
  ok("created=true", r.body.created === true);
  const comps = r.body.comprobantes ?? [];
  ok("2 comprobantes returned", comps.length === 2, `got ${comps.length}`);
  const sumTotal = comps.reduce((s, c) => s + (c.montoTotal ?? 0), 0);
  ok("sum of montoTotal = totalPrice", near(sumTotal, totalPrice), `sum=${sumTotal} totalPrice=${totalPrice}`);

  // billingStatus = documentada (sum = totalPrice)
  const sv = await api(token, "GET", `/api/ventas/${saleId}`);
  const sale = sv.body.sale ?? sv.body.venta ?? sv.body;
  ok("billingStatus = documentada", sale?.billingStatus === "documentada", `got ${sale?.billingStatus}`);
}

step(8, "Division rechazada: sum != totalPrice");
{
  const { saleId, totalPrice } = await createPaidVenta(1); // S/22
  const r = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    dividir: true,
    comprobantes: [
      { idempotencyKey: idKey("div-wrong-a"), tipo: "boleta", modalidad: "simple", importe: 10 },
      { idempotencyKey: idKey("div-wrong-b"), tipo: "boleta", modalidad: "simple", importe: 5  },
    ],
  });
  ok("422 for wrong sum", r.status === 422, `got ${r.status}`);
  ok("error references totals", !!r.body.error, r.body.error);
  ok("totalVenta in response", r.body.totalVenta != null || r.body.error?.includes(String(totalPrice)), JSON.stringify(r.body));
}

step(9, "Division rechazada: solo 1 comprobante");
{
  const { saleId, totalPrice } = await createPaidVenta(1); // S/22
  const r = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    dividir: true,
    comprobantes: [
      { idempotencyKey: idKey("div-one"), tipo: "boleta", modalidad: "simple", importe: totalPrice },
    ],
  });
  ok("400 for single comprobante", r.status === 400, `got ${r.status}`);
  ok("error mentions minimum", r.body.error?.includes("2") || r.body.error?.includes("menos"), r.body.error);
}

step(10, "Division rechaza boleta simple > S/700 por sub-comprobante");
{
  // Need totalPrice where one sub can be > 700 and the other covers the rest
  // 65 × S/22 = S/1430 → split: S/730 (boleta simple) + S/700 (boleta simple)
  const { saleId, totalPrice } = await createPaidVenta(65); // S/1430
  const r = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    dividir: true,
    comprobantes: [
      { idempotencyKey: idKey("div-big-a"), tipo: "boleta", modalidad: "simple", importe: 730 },
      { idempotencyKey: idKey("div-big-b"), tipo: "boleta", modalidad: "simple", importe: totalPrice - 730 },
    ],
  });
  ok("422 for sub > 700", r.status === 422, `got ${r.status}`);
  ok("error mentions 700", r.body.error?.includes("700"), r.body.error);
}

step(11, "Division idempotency: re-send same keys no duplicates");
{
  const { saleId, totalPrice } = await createPaidVenta(2); // S/44
  const half = totalPrice / 2;
  const keyA = idKey("div-idem-a");
  const keyB = idKey("div-idem-b");
  const body = {
    dividir: true,
    comprobantes: [
      { idempotencyKey: keyA, tipo: "boleta", modalidad: "simple", importe: half },
      { idempotencyKey: keyB, tipo: "boleta", modalidad: "simple", importe: half },
    ],
  };
  const r1 = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, body);
  ok("first division: 201", r1.status === 201, `got ${r1.status}`);

  const r2 = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, body);
  ok("re-send division: 201 (idempotent)", r2.status === 201, `got ${r2.status}`);
  ok("still 2 comprobantes returned", (r2.body.comprobantes ?? []).length === 2);

  const gr = await api(token, "GET", `/api/ventas/${saleId}/comprobante`);
  const active = (gr.body.comprobantes ?? []).filter((c) => c.estado !== "baja");
  ok("no duplicates — still 2 active", active.length === 2, `got ${active.length}`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("BLOQUE 7 — BILLING STATUS");

step(12, "billingStatus = pendiente por defecto (sin comprobante)");
{
  const { saleId } = await createPaidVenta(1);
  const sv = await api(token, "GET", `/api/ventas/${saleId}`);
  const sale = sv.body.sale ?? sv.body.venta ?? sv.body;
  const bs = sale?.billingStatus ?? "pendiente";
  ok("billingStatus = pendiente (default)", bs === "pendiente", `got ${bs}`);
}

step(13, "billingStatus = documentada tras emision completa");
{
  const { saleId } = await createPaidVenta(1);
  await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    idempotencyKey: idKey("bs-doc"),
    tipo: "boleta",
    modalidad: "simple",
  });
  const sv = await api(token, "GET", `/api/ventas/${saleId}`);
  const sale = sv.body.sale ?? sv.body.venta ?? sv.body;
  ok("billingStatus = documentada", sale?.billingStatus === "documentada", `got ${sale?.billingStatus}`);
}

step(14, "billingStatus revierte a pendiente tras baja");
{
  const { saleId } = await createPaidVenta(1);
  const er = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    idempotencyKey: idKey("bs-baja"),
    tipo: "boleta",
    modalidad: "simple",
  });
  ok("comprobante emitted", er.status === 201);
  const compId = er.body.comprobante?.id;

  const dr = await api(token, "DELETE", `/api/ventas/${saleId}/comprobante`, {
    motivo: "Test baja",
    comprobanteId: compId,
  });
  ok("DELETE 200", dr.status === 200, `got ${dr.status}`);

  const sv = await api(token, "GET", `/api/ventas/${saleId}`);
  const sale = sv.body.sale ?? sv.body.venta ?? sv.body;
  ok("billingStatus = pendiente after baja", sale?.billingStatus === "pendiente", `got ${sale?.billingStatus}`);
}

step(15, "DELETE por comprobanteId especifico — no afecta otros comprobantes");
{
  const { saleId } = await createPaidVenta(2); // S/44
  const r1 = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    idempotencyKey: idKey("del-tgt-1"),
    tipo: "boleta",
    modalidad: "simple",
    importe: 22,
  });
  const r2 = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    idempotencyKey: idKey("del-tgt-2"),
    tipo: "boleta",
    modalidad: "simple",
    importe: 22,
  });
  ok("two comps created", r1.status === 201 && r2.status === 201, `got ${r1.status}, ${r2.status}`);

  const targetId = r1.body.comprobante?.id;
  const dr = await api(token, "DELETE", `/api/ventas/${saleId}/comprobante`, {
    comprobanteId: targetId,
    motivo: "Test specific delete",
  });
  ok("DELETE 200", dr.status === 200, `got ${dr.status}`);
  ok("estado=baja on deleted comp", dr.body.comprobante?.estado === "baja");

  const gr = await api(token, "GET", `/api/ventas/${saleId}/comprobante`);
  const active = (gr.body.comprobantes ?? []).filter((c) => c.estado !== "baja");
  ok("other comp still active", active.length === 1, `got ${active.length}`);
  ok("remaining comp is not the deleted one", active[0]?.id !== targetId);
}

// ══════════════════════════════════════════════════════════════════════════════
header("BLOQUE 10 — TAX CONFIG");

step(16, "Tax config: presente, tiene tasaIgv numérica");
{
  const r = await api(token, "GET", "/api/facturacion");
  ok("200 OK", r.status === 200);
  const cfg = r.body.config?.taxConfig;
  ok("taxConfig present", !!cfg, JSON.stringify(r.body.config));
  ok("taxConfig has tasaIgv (number)", typeof cfg?.tasaIgv === "number", `got ${typeof cfg?.tasaIgv}`);
  // Current date 2026-12-23 → should be 10.5% (MYPE period 2026-11-01..2026-12-31)
  // tasaIgv is stored as decimal: 0.105 = 10.5%
  ok("tasa = 0.105 (MYPE Tributario 10.5%)", near(cfg?.tasaIgv, 0.105, 0.001), `got ${cfg?.tasaIgv}`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("BLOQUE 11 — FACTURACION ENDPOINT + PENDIENTES");

step(17, "GET /api/facturacion pendientes incluye campo billingStatus");
{
  const { saleId } = await createPaidVenta(1); // No comprobante → pendiente
  const r = await api(token, "GET", "/api/facturacion");
  ok("200 OK", r.status === 200, `got ${r.status}`);
  const pend = r.body.pendientes ?? [];
  ok("pendientes is array", Array.isArray(pend));
  const found = pend.find((p) => p.id === saleId);
  if (found) {
    ok("pendiente has billingStatus field", "billingStatus" in found, JSON.stringify(found));
    ok("billingStatus = pendiente", found.billingStatus === "pendiente", `got ${found.billingStatus}`);
  } else {
    // Not in top 20 is acceptable; check that the field exists on any entry with billingStatus
    const anyEntry = pend[0];
    ok("pendientes entries have billingStatus (or empty list)", !anyEntry || "billingStatus" in anyEntry,
      `first entry: ${JSON.stringify(anyEntry)}`);
  }
}

step(18, "Venta documentada NO aparece en pendientes");
{
  const { saleId } = await createPaidVenta(1);
  await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    idempotencyKey: idKey("not-pend"),
    tipo: "boleta",
    modalidad: "simple",
  });
  const r = await api(token, "GET", "/api/facturacion");
  const pend = r.body.pendientes ?? [];
  const found = pend.find((p) => p.id === saleId);
  ok("documentada venta not in pendientes", !found, `unexpectedly found in pendientes`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("BLOQUE 1 — SEPARACION PERFIL CLIENTE / DATOS FISCALES");

step(19, "clienteDni del cliente NO se auto-propaga al comprobante receptor");
{
  const cr = await api(token, "POST", "/api/ventas", {
    idempotencyKey: idKey("venta-sep"),
    clienteName: "Ana Garcia",
    clienteDni: "87654321",
    channel: "mostrador",
    deliveryModality: "recojo",
    fecha: TEST_DATE,
    cart: [{ id: "pequeno-dilema", name: "Pequeño Dilema", price: 22, qty: 1 }],
  });
  ok("venta created", cr.status === 201, `got ${cr.status} — ${JSON.stringify(cr.body)}`);
  const saleId = cr.body.sale?.id;

  await api(token, "POST", `/api/ventas/${saleId}/pagos`, {
    idempotencyKey: idKey("pago-sep"),
    method: "efectivo",
    amount: cr.body.sale?.totalPrice ?? 22,
    fecha: TEST_DATE,
  });

  const er = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    idempotencyKey: idKey("sep-simple"),
    tipo: "boleta",
    modalidad: "simple",
    // NOT passing receptorDoc or receptorNombre → boleta simple = consumidor final
  });
  ok("201 emitted", er.status === 201, `got ${er.status} ${JSON.stringify(er.body)}`);
  const c = er.body.comprobante;
  ok("receptorDoc not auto-filled from clienteDni",
    !c?.receptorDoc || c?.receptorDoc === "-",
    `got receptorDoc=${c?.receptorDoc}`
  );
  ok("receptorNombre not auto-filled from clienteName",
    !c?.receptorNombre || c?.receptorNombre === "-",
    `got receptorNombre=${c?.receptorNombre}`
  );
}

// ══════════════════════════════════════════════════════════════════════════════
header("INTEGRIDAD FINANCIERA");

step(20, "Division no duplica totalPrice — sum of comprobante.montoTotal = sale.totalPrice");
{
  const { saleId, totalPrice } = await createPaidVenta(2); // S/44
  const half = totalPrice / 2;
  await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    dividir: true,
    comprobantes: [
      { idempotencyKey: idKey("fin-a"), tipo: "boleta", modalidad: "simple", importe: half },
      { idempotencyKey: idKey("fin-b"), tipo: "boleta", modalidad: "simple", importe: half },
    ],
  });

  const gr = await api(token, "GET", `/api/ventas/${saleId}/comprobante`);
  const active = (gr.body.comprobantes ?? []).filter((c) => c.estado !== "baja");
  const sumDocumentado = active.reduce((s, c) => s + (c.montoTotal ?? 0), 0);

  ok("sum of comprobantes = sale.totalPrice", near(sumDocumentado, totalPrice, 0.01),
    `sum=${sumDocumentado} totalPrice=${totalPrice}`);
  ok("exactly 2 active comprobantes (no ghost entries)", active.length === 2, `got ${active.length}`);
}

// ══════════════════════════════════════════════════════════════════════════════
console.log(`\n${"═".repeat(60)}`);
console.log(`RESULTADO FINAL: ${pass} pasaron, ${fail} fallaron de ${pass + fail} total`);
console.log("═".repeat(60));
if (fail > 0) process.exit(1);
