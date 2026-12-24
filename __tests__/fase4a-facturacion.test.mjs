/**
 * Fase 4A — Facturación: Escenarios de Comprobantes
 *
 * Tests billing scenarios against the mock billing provider:
 *   1. Mode detection: config.mode === "mock"
 *   2. Tax config: MYPE Tributario 10.5% from 2026-11-01
 *   3. Emit boleta for a paid venta
 *   4. Emit factura (requiereFactura=true)
 *   5. Idempotency: re-emit returns existing comprobante (created=false)
 *   6. Duplicate prevention: active comprobante blocks re-creation
 *   7. Baja (void): active comprobante → estado=baja
 *   8. After baja, re-emit creates new comprobante
 *   9. Cannot emit for cancelled venta
 *  10. GET /api/facturacion resumen aggregation
 *  11. GET /api/facturacion filters (tipo, estado)
 *  12. GET /api/facturacion pendientes list
 *
 * Run: node __tests__/fase4a-facturacion.test.mjs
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
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function near(a, b, tol = 0.01) {
  return Math.abs(Number(a) - Number(b)) <= tol;
}

// ── Unique test date in 1700s (never overlaps fase3 1800s or real data) ───────
const _s   = Math.floor(Date.now() / 1000);
const _mo  = (Math.floor(_s / 28) % 12) + 1;
const _dy  = (_s % 28) + 1;
const TEST_DATE = `1700-${String(_mo).padStart(2,"0")}-${String(_dy).padStart(2,"0")}`;

// ══════════════════════════════════════════════════════════════════════════════
header("AUTENTICACIÓN");
const token = await auth();
ok("auth token obtained", !!token);

// ══════════════════════════════════════════════════════════════════════════════
header("CONFIGURACIÓN — MODO Y TAX CONFIG");

step(1, "GET /api/facturacion → config.mode = mock");
{
  const r = await api(token, "GET", "/api/facturacion");
  ok("200 OK", r.status === 200, `got ${r.status}`);
  ok("config present", !!r.body.config, JSON.stringify(r.body.config));
  ok("billing mode is mock", r.body.config?.mode === "mock", `got ${r.body.config?.mode}`);
}

step(2, "Tax config: MYPE Tributario 10.5% activo para 2026-11-01");
{
  const r = await api(token, "GET", "/api/facturacion");
  const taxConfig = r.body.config?.taxConfig;
  ok("taxConfig present", !!taxConfig, JSON.stringify(taxConfig));
  ok("tasa IGV is 0.105", near(taxConfig?.tasaIgv, 0.105), `got ${taxConfig?.tasaIgv}`);
  ok("regimen contains MYPE Tributario", taxConfig?.regimen?.includes("MYPE Tributario"), `got ${taxConfig?.regimen}`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("PREPARACIÓN — VENTA PAGADA (BOLETA)");

let ventaBoletaId = null;

step(3, "Crear venta boleta + pagar (paymentState=pagado)");
{
  const r = await api(token, "POST", "/api/ventas", {
    idempotencyKey: idKey("v-boleta"),
    channel: "presencial",
    deliveryModality: "recojo",
    clienteName: "Cliente Test Boleta",
    clienteDni: "12345678",
    requiereFactura: false,
    fecha: TEST_DATE,
    cart: [{ id: "pequeno-dilema", name: "Pequeño Dilema", price: 22.00, qty: 1 }],
  });
  ok("venta creada 201", r.status === 201, `got ${r.status}`);
  ventaBoletaId = r.body.sale?.id;
  ok("venta id present", !!ventaBoletaId);

  // Pay it
  const rp = await api(token, "POST", `/api/ventas/${ventaBoletaId}/pagos`, {
    idempotencyKey: idKey("p-boleta"),
    method: "efectivo",
    amount: 22.00,
    fecha: TEST_DATE,
  });
  ok("pago registrado 201", rp.status === 201, `got ${rp.status}`);
  ok("paymentState = pagado", rp.body.paymentState === "pagado", `got ${rp.body.paymentState}`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("EMISIÓN — BOLETA SIMULADA");

let comprobanteBoletaId = null;

step(4, "Emitir boleta para venta pagada");
{
  const r = await api(token, "POST", `/api/ventas/${ventaBoletaId}/comprobante`, {
    tipo: "boleta",
    receptorDoc: "12345678",
    receptorNombre: "Cliente Test Boleta",
  });
  ok("201 created", r.status === 201, `got ${r.status}`);
  ok("created=true", r.body.created === true, `got ${r.body.created}`);
  const c = r.body.comprobante;
  ok("comprobante present", !!c);
  ok("tipo = boleta", c?.tipo === "boleta", `got ${c?.tipo}`);
  ok("estado = simulado", c?.estado === "simulado", `got ${c?.estado}`);
  ok("serie starts with B", c?.serie?.startsWith("B"), `got ${c?.serie}`);
  ok("montoTotal = 22.00", near(c?.montoTotal, 22.00), `got ${c?.montoTotal}`);
  ok("montoBase calculated", c?.montoBase > 0, `got ${c?.montoBase}`);
  ok("montoIgv calculated", c?.montoIgv > 0, `got ${c?.montoIgv}`);
  // Verify 10.5% IGV: base = 22/1.105 ≈ 19.91, igv ≈ 2.09
  ok("montoBase ≈ 19.91", near(c?.montoBase, 19.91, 0.02), `got ${c?.montoBase}`);
  ok("montoIgv ≈ 2.09", near(c?.montoIgv, 2.09, 0.02), `got ${c?.montoIgv}`);
  ok("emisorRuc present", !!c?.emisorRuc, `got ${c?.emisorRuc}`);
  ok("saleId matches", c?.saleId === ventaBoletaId);
  comprobanteBoletaId = c?.id;
  ok("comprobante id present", !!comprobanteBoletaId);
}

step(5, "GET comprobantes de la venta → contiene boleta emitida");
{
  const r = await api(token, "GET", `/api/ventas/${ventaBoletaId}/comprobante`);
  ok("200 OK", r.status === 200, `got ${r.status}`);
  ok("comprobantes array present", Array.isArray(r.body.comprobantes));
  const found = r.body.comprobantes?.find((c) => c.id === comprobanteBoletaId);
  ok("boleta found in list", !!found);
  ok("estado = simulado", found?.estado === "simulado", `got ${found?.estado}`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("IDEMPOTENCIA — RE-EMISIÓN DEVUELVE EXISTENTE");

step(6, "Re-emitir comprobante para misma venta → created=false, mismo id");
{
  const r = await api(token, "POST", `/api/ventas/${ventaBoletaId}/comprobante`, {
    tipo: "boleta",
  });
  ok("200 OK (no duplicate)", r.status === 200, `got ${r.status}`);
  ok("created=false", r.body.created === false, `got ${r.body.created}`);
  ok("same comprobante id", r.body.comprobante?.id === comprobanteBoletaId,
    `got ${r.body.comprobante?.id}, expected ${comprobanteBoletaId}`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("BAJA — ANULACIÓN DE COMPROBANTE");

step(7, "Solicitar baja del comprobante activo");
{
  const r = await api(token, "DELETE", `/api/ventas/${ventaBoletaId}/comprobante`, {
    motivo: "Error en datos del cliente",
  });
  ok("200 OK", r.status === 200, `got ${r.status}`);
  ok("estado = baja", r.body.comprobante?.estado === "baja", `got ${r.body.comprobante?.estado}`);
  ok("errorMsg contains motivo", r.body.comprobante?.errorMsg?.includes("Error en datos del cliente"),
    `got ${r.body.comprobante?.errorMsg}`);
}

step(8, "DELETE sin comprobante activo → 404");
{
  const r = await api(token, "DELETE", `/api/ventas/${ventaBoletaId}/comprobante`, {
    motivo: "Segundo intento",
  });
  ok("404 not found", r.status === 404, `got ${r.status}`);
}

step(9, "Después de baja, re-emitir crea nuevo comprobante");
{
  const r = await api(token, "POST", `/api/ventas/${ventaBoletaId}/comprobante`, {
    tipo: "boleta",
  });
  ok("201 created", r.status === 201, `got ${r.status}`);
  ok("created=true", r.body.created === true, `got ${r.body.created}`);
  ok("new id (different from voided)", r.body.comprobante?.id !== comprobanteBoletaId,
    `got same id: ${r.body.comprobante?.id}`);
  ok("estado = simulado", r.body.comprobante?.estado === "simulado");
}

// ══════════════════════════════════════════════════════════════════════════════
header("FACTURA — CLIENTE CON RUC");

let ventaFacturaId = null;

step(10, "Crear venta con requiereFactura=true y pagar");
{
  const r = await api(token, "POST", "/api/ventas", {
    idempotencyKey: idKey("v-factura"),
    channel: "whatsapp",
    deliveryModality: "recojo",
    clienteName: "Empresa SAC",
    clienteRuc: "20123456789",
    clienteRazonSocial: "EMPRESA SAC",
    requiereFactura: true,
    fecha: TEST_DATE,
    cart: [{ id: "duo-dilema", name: "Dúo Dilema", price: 34.00, qty: 2 }],
  });
  ok("venta creada 201", r.status === 201, `got ${r.status}`);
  ventaFacturaId = r.body.sale?.id;
  ok("requiereFactura stored", r.body.sale?.requiereFactura === true);

  const rp = await api(token, "POST", `/api/ventas/${ventaFacturaId}/pagos`, {
    idempotencyKey: idKey("p-factura"),
    method: "transferencia",
    amount: 68.00,
    fecha: TEST_DATE,
  });
  ok("pago OK", rp.status === 201, `got ${rp.status}`);
  ok("paymentState = pagado", rp.body.paymentState === "pagado");
}

step(11, "Emitir factura con RUC");
{
  const r = await api(token, "POST", `/api/ventas/${ventaFacturaId}/comprobante`, {
    tipo: "factura",
    receptorDoc: "20123456789",
    receptorNombre: "EMPRESA SAC",
  });
  ok("201 created", r.status === 201, `got ${r.status}`);
  const c = r.body.comprobante;
  ok("tipo = factura", c?.tipo === "factura", `got ${c?.tipo}`);
  ok("serie starts with F", c?.serie?.startsWith("F"), `got ${c?.serie}`);
  ok("estado = simulado", c?.estado === "simulado");
  ok("montoTotal = 68.00", near(c?.montoTotal, 68.00), `got ${c?.montoTotal}`);
  // base = 68/1.105 ≈ 61.54, igv ≈ 6.46
  ok("montoBase ≈ 61.54", near(c?.montoBase, 61.54, 0.05), `got ${c?.montoBase}`);
  ok("montoIgv ≈ 6.46", near(c?.montoIgv, 6.46, 0.05), `got ${c?.montoIgv}`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("PROTECCIONES — VENTA CANCELADA");

let ventaCanceladaId = null;

step(12, "Crear venta y cancelarla");
{
  const r = await api(token, "POST", "/api/ventas", {
    idempotencyKey: idKey("v-cancel"),
    channel: "presencial",
    deliveryModality: "recojo",
    clienteName: "Cliente Cancelado",
    requiereFactura: false,
    fecha: TEST_DATE,
    cart: [{ id: "agua-mineral", name: "Agua mineral", price: 4.00, qty: 1 }],
  });
  ok("venta creada 201", r.status === 201, `got ${r.status}`);
  ventaCanceladaId = r.body.sale?.id;

  const rc = await api(token, "POST", `/api/ventas/${ventaCanceladaId}/cancelar`, {
    motivo: "Prueba cancelación",
  });
  ok("cancelada OK", rc.status === 200, `got ${rc.status}`);
}

step(13, "Emitir comprobante para venta cancelada → 409");
{
  const r = await api(token, "POST", `/api/ventas/${ventaCanceladaId}/comprobante`, {
    tipo: "boleta",
  });
  ok("409 conflict", r.status === 409, `got ${r.status}`);
  ok("error message present", !!r.body.error, `got ${JSON.stringify(r.body)}`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("GET /api/facturacion — RESUMEN Y FILTROS");

step(14, "Resumen aggregation incluye comprobantes emitidos");
{
  const r = await api(token, "GET", "/api/facturacion");
  ok("200 OK", r.status === 200, `got ${r.status}`);
  const res = r.body.resumen;
  ok("resumen present", !!res, JSON.stringify(res));
  ok("porTipo present", !!res?.porTipo);
  ok("porEstado present", !!res?.porEstado);
  ok("totalEmitidos >= 2", (res?.totalEmitidos ?? 0) >= 2, `got ${res?.totalEmitidos}`);
  ok("totalMonto > 0", (res?.totalMonto ?? 0) > 0, `got ${res?.totalMonto}`);
  // Boletas and facturas emitted in this test run
  ok("boleta count >= 1", (res?.porTipo?.boleta?.count ?? 0) >= 1, `got ${res?.porTipo?.boleta?.count}`);
  ok("factura count >= 1", (res?.porTipo?.factura?.count ?? 0) >= 1, `got ${res?.porTipo?.factura?.count}`);
}

step(15, "Filtro tipo=boleta devuelve solo boletas");
{
  const r = await api(token, "GET", "/api/facturacion?tipo=boleta");
  ok("200 OK", r.status === 200);
  const comps = r.body.comprobantes ?? [];
  const allBoleta = comps.every((c) => c.tipo === "boleta");
  ok("all comprobantes are boleta", allBoleta, `found non-boleta: ${comps.find(c => c.tipo !== "boleta")?.tipo}`);
}

step(16, "Filtro tipo=factura devuelve solo facturas");
{
  const r = await api(token, "GET", "/api/facturacion?tipo=factura");
  ok("200 OK", r.status === 200);
  const comps = r.body.comprobantes ?? [];
  const allFactura = comps.every((c) => c.tipo === "factura");
  ok("all comprobantes are factura", allFactura, `found non-factura: ${comps.find(c => c.tipo !== "factura")?.tipo}`);
}

step(17, "Filtro estado=baja devuelve solo dados de baja");
{
  const r = await api(token, "GET", "/api/facturacion?estado=baja");
  ok("200 OK", r.status === 200);
  const comps = r.body.comprobantes ?? [];
  const allBaja = comps.every((c) => c.estado === "baja");
  ok("all comprobantes are baja", allBaja, `found non-baja: ${comps.find(c => c.estado !== "baja")?.estado}`);
  ok("at least 1 baja exists", comps.length >= 1, `got ${comps.length}`);
}

step(18, "Paginación: page + limit respetados");
{
  const r = await api(token, "GET", "/api/facturacion?limit=1&page=1");
  ok("200 OK", r.status === 200);
  ok("max 1 comprobante returned", (r.body.comprobantes?.length ?? 0) <= 1,
    `got ${r.body.comprobantes?.length}`);
  ok("total >= count", (r.body.total ?? 0) >= (r.body.comprobantes?.length ?? 0));
  ok("page=1 echoed", r.body.page === 1, `got ${r.body.page}`);
  ok("limit=1 echoed", r.body.limit === 1, `got ${r.body.limit}`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("PENDIENTES — VENTAS SIN COMPROBANTE");

step(19, "Crear venta pagada sin comprobante → aparece en pendientes");
{
  const r = await api(token, "POST", "/api/ventas", {
    idempotencyKey: idKey("v-pendiente"),
    channel: "presencial",
    deliveryModality: "recojo",
    clienteName: "Sin Comprobante",
    requiereFactura: false,
    fecha: TEST_DATE,
    cart: [{ id: "agua-mineral", name: "Agua mineral", price: 4.00, qty: 1 }],
  });
  ok("venta creada 201", r.status === 201);
  const ventaPendId = r.body.sale?.id;

  // Pay it
  await api(token, "POST", `/api/ventas/${ventaPendId}/pagos`, {
    idempotencyKey: idKey("p-pendiente"),
    method: "yape",
    amount: 4.00,
    fecha: TEST_DATE,
  });

  // Check pendientes
  const rfact = await api(token, "GET", "/api/facturacion");
  ok("pendientes present", Array.isArray(rfact.body.pendientes), `got ${typeof rfact.body.pendientes}`);
  const found = rfact.body.pendientes?.find((p) => p.id === ventaPendId);
  ok("venta sin comprobante aparece en pendientes", !!found, `id=${ventaPendId} not in pendientes`);
  ok("pendiente has totalPrice", found?.totalPrice > 0, `got ${found?.totalPrice}`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("VENTA INEXISTENTE");

step(20, "Emitir comprobante para venta inexistente → 404");
{
  const r = await api(token, "POST", "/api/ventas/venta-no-existe-xyz/comprobante", {
    tipo: "boleta",
  });
  ok("404 not found", r.status === 404, `got ${r.status}`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("RESULTADO FINAL");
console.log(`\n${"─".repeat(40)}`);
console.log(`Total: ${pass + fail} | Passed: ${pass} | Failed: ${fail}`);
console.log(`${"─".repeat(40)}\n`);

if (fail > 0) {
  console.error(`${fail} test(s) FAILED`);
  process.exit(1);
}
console.log("All tests passed.");
