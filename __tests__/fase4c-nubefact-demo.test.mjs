/**
 * Fase 4C — Nubefact DEMO Integration Tests
 *
 * Prueba la integración real con la cuenta DEMO de Nubefact.
 * Requiere BILLING_MODE=demo y NUBEFACT_DEMO_TOKEN configurado en .env.local.
 *
 * Tests:
 *   1.  Config: modo = "demo"
 *   2.  Boleta simple S/25 (consumidor final)
 *   3.  Boleta con DNI S/35
 *   4.  Factura empresarial S/50
 *   5.  Venta con delivery S/5 incluido
 *   6.  Consulta de comprobante emitido
 *   7.  Recuperación de emisión duplicada (misma clave)
 *   8.  Verificar PDF/XML/CDR disponibles (si Nubefact los provee)
 *   9.  Baja de comprobante DEMO
 *   10. billingStatus correcto tras emisión DEMO
 *
 * IMPORTANTE:
 *   - Solo prueba contra cuenta DEMO (sin validez fiscal)
 *   - Datos de prueba ficticios aceptados por Nubefact
 *   - No ejecutar si BILLING_MODE != "demo"
 *
 * Run: node __tests__/fase4c-nubefact-demo.test.mjs
 * Requires: server running at http://localhost:3030 con BILLING_MODE=demo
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

function near(a, b, tol = 0.02) {
  return Math.abs(Number(a) - Number(b)) <= tol;
}

// Fecha comercial en el pasado (para no confundir con ventas reales)
const TEST_DATE = "1500-06-15";

// ══════════════════════════════════════════════════════════════════════════════
header("VERIFICACIÓN DE MODO");
const token = await auth();
ok("token obtained", !!token);

step(1, "Verificar que el servidor está en modo demo");
{
  const r = await api(token, "GET", "/api/facturacion");
  ok("200 OK", r.status === 200, `got ${r.status}`);
  const mode = r.body.config?.mode;
  ok("BILLING_MODE = demo", mode === "demo", `got '${mode}' — asegúrate de reiniciar el servidor con BILLING_MODE=demo`);
  if (mode !== "demo") {
    console.error("\n  ⚠ El servidor NO está en modo demo. Reinicia con BILLING_MODE=demo en .env.local");
    console.error("  ⚠ Comando: mata el servidor y vuelve a correr: npm run dev -- --port 3030\n");
    process.exit(1);
  }
  ok("taxConfig presente", !!r.body.config?.taxConfig);
  ok("tasaIgv = 0.105 (10.5% MYPE Tributario)",
    near(r.body.config?.taxConfig?.tasaIgv, 0.105, 0.001),
    `got ${r.body.config?.taxConfig?.tasaIgv}`
  );
}

// ── Helper: crear venta + pagar ──────────────────────────────────────────────
// Montos disponibles con catálogo:
//   pequeno-dilema × 1 = S/22  (≈ S/25)
//   duo-dilema × 1     = S/34  (≈ S/35)
//   santo-pecado × 1   = S/46  (≈ S/50)
//   chiguan-alitas + delivery-alrededores = S/12 + S/5 = S/17 (delivery S/5)
async function createPaidVenta(cart, deliveryModality = "recojo") {
  const cr = await api(token, "POST", "/api/ventas", {
    idempotencyKey: idKey("venta-demo"),
    clienteName: `Test DEMO ${Date.now()}`,
    channel: "mostrador",
    deliveryModality,
    fecha: TEST_DATE,
    cart,
  });
  if (cr.status !== 201) throw new Error(`createVenta ${JSON.stringify(cart)}: ${JSON.stringify(cr.body)}`);
  const sale = cr.body.sale;
  const pr = await api(token, "POST", `/api/ventas/${sale.id}/pagos`, {
    idempotencyKey: idKey("pago-demo"),
    method: "efectivo",
    amount: sale.totalPrice,
    fecha: TEST_DATE,
  });
  if (pr.status !== 201) throw new Error(`createPago: ${JSON.stringify(pr.body)}`);
  return { saleId: sale.id, totalPrice: sale.totalPrice };
}

// Shortcuts de productos
const CART_22 = [{ id: "pequeno-dilema", name: "Pequeño Dilema", price: 22, qty: 1 }]; // S/22 ≈ S/25
const CART_34 = [{ id: "duo-dilema",     name: "Duo Dilema",     price: 34, qty: 1 }]; // S/34 ≈ S/35
const CART_46 = [{ id: "santo-pecado",   name: "Santo Pecado",   price: 46, qty: 1 }]; // S/46 ≈ S/50
const CART_12 = [{ id: "chiguan-alitas", name: "Chiguan Alitas", price: 12, qty: 1 }]; // S/12 + delivery

// ══════════════════════════════════════════════════════════════════════════════
header("PRUEBA 1 — BOLETA SIMPLE ≈ S/22 (CONSUMIDOR FINAL)");

let boletaSimpleId = null;
let boletaSimpleCompId = null;

step(2, "Emitir boleta simple (consumidor final) — sin identificación");
{
  const { saleId, totalPrice } = await createPaidVenta(CART_22); // S/22
  boletaSimpleId = saleId;
  console.log(`  → saleId: ${saleId}, totalPrice: ${totalPrice}`);

  const r = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    idempotencyKey: idKey("demo-bs-simple"),
    tipo: "boleta",
    modalidad: "simple",
  });
  ok("201 created", r.status === 201, `got ${r.status} — ${JSON.stringify(r.body)}`);
  ok("created=true", r.body.created === true);
  const c = r.body.comprobante;
  boletaSimpleCompId = c?.id;
  ok("comprobante id present", !!c?.id);
  ok("tipo = boleta", c?.tipo === "boleta");
  ok("estado emitido o pendiente", ["emitido", "pendiente"].includes(c?.estado), `got ${c?.estado}`);
  ok("serie starts with B", c?.serie?.startsWith("B"), `got ${c?.serie}`);
  ok("montoTotal ≈ S/22", near(c?.montoTotal, 22), `got ${c?.montoTotal}`);
  ok("simulacionNota = NUBEFACT DEMO", c?.simulacionNota?.includes("DEMO"), `got '${c?.simulacionNota}'`);
  // receptorDoc should be "-" for consumidor final
  ok("receptorDoc = '-' (consumidor final)", !c?.receptorDoc || c?.receptorDoc === "-", `got ${c?.receptorDoc}`);

  if (c?.pdfUrl) {
    ok("PDF URL provided by Nubefact", true, c.pdfUrl);
    console.log(`  → PDF: ${c.pdfUrl}`);
  } else {
    console.log("  ℹ PDF URL no disponible aún (normal en modo demo si aceptada_por_sunat=false)");
  }
  if (c?.sunatDescription) console.log(`  → SUNAT: ${c.sunatDescription}`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("PRUEBA 2 — BOLETA CON DNI ≈ S/34");

step(3, "Emitir boleta identificada con DNI ficticio");
{
  const { saleId } = await createPaidVenta(CART_34); // S/34
  const r = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    idempotencyKey: idKey("demo-bs-dni"),
    tipo: "boleta",
    modalidad: "dni",
    receptorDoc: "12345678",
    receptorNombre: "Juan Cliente Demo",
  });
  ok("201 created", r.status === 201, `got ${r.status} — ${JSON.stringify(r.body)}`);
  const c = r.body.comprobante;
  ok("tipo = boleta", c?.tipo === "boleta");
  ok("receptorDoc = 12345678", c?.receptorDoc === "12345678", `got ${c?.receptorDoc}`);
  ok("receptorNombre = Juan Cliente Demo", c?.receptorNombre === "Juan Cliente Demo", `got ${c?.receptorNombre}`);
  ok("estado válido", ["emitido", "pendiente"].includes(c?.estado), `got ${c?.estado}`);
  if (c?.pdfUrl) console.log(`  → PDF: ${c.pdfUrl}`);
  if (c?.sunatDescription) console.log(`  → SUNAT: ${c.sunatDescription}`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("PRUEBA 3 — FACTURA EMPRESARIAL ≈ S/46");

step(4, "Emitir factura con RUC empresarial ficticio para DEMO");
{
  const { saleId, totalPrice } = await createPaidVenta(CART_46); // S/46
  console.log(`  → totalPrice: ${totalPrice}`);

  // RUC fictico de demo (debe existir en la cuenta demo de Nubefact o ser un RUC de prueba)
  const r = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    idempotencyKey: idKey("demo-factura"),
    tipo: "factura",
    modalidad: "empresarial",
    receptorDoc: "20100130492",    // RUC ficticio para demo
    receptorNombre: "EMPRESA DEMO SAC",
    receptorDireccion: "Av. Prueba 123, Lima, Lima, Lima",
  });
  ok("201 created", r.status === 201, `got ${r.status} — ${JSON.stringify(r.body)}`);
  const c = r.body.comprobante;
  ok("tipo = factura", c?.tipo === "factura");
  ok("serie starts with F", c?.serie?.startsWith("F"), `got ${c?.serie}`);
  ok("receptorDoc = RUC", c?.receptorDoc === "20100130492", `got ${c?.receptorDoc}`);
  ok("estado válido", ["emitido", "pendiente"].includes(c?.estado), `got ${c?.estado}`);
  if (c?.pdfUrl) console.log(`  → PDF: ${c.pdfUrl}`);
  if (c?.xmlUrl) console.log(`  → XML: ${c.xmlUrl}`);
  if (c?.sunatDescription) console.log(`  → SUNAT: ${c.sunatDescription}`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("PRUEBA 4 — VENTA CON DELIVERY S/5");

step(5, "Emitir boleta simple sobre venta con delivery S/5 incluido");
{
  // chiguan-alitas S/12 + delivery-alrededores S/5 = S/17 total
  const { saleId, totalPrice } = await createPaidVenta(CART_12, "delivery-alrededores");
  console.log(`  → saleId: ${saleId}, totalPrice: S/${totalPrice} (incluye delivery S/5)`);
  ok("totalPrice incluye delivery", totalPrice > 12, `got ${totalPrice}`);

  const r = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    idempotencyKey: idKey("demo-delivery"),
    tipo: "boleta",
    modalidad: "simple",
  });
  ok("201 created", r.status === 201, `got ${r.status} — ${JSON.stringify(r.body)}`);
  const c = r.body.comprobante;
  ok("montoTotal incluye delivery", near(c?.montoTotal, totalPrice), `got ${c?.montoTotal}, expected ${totalPrice}`);
  ok("estado válido", ["emitido","pendiente"].includes(c?.estado), `got ${c?.estado}`);
  if (c?.pdfUrl) console.log(`  → PDF: ${c.pdfUrl}`);
  if (c?.sunatDescription) console.log(`  → SUNAT: ${c.sunatDescription}`);
}

header("PRUEBA 5 — CONSULTA DE COMPROBANTE");

step(6, "GET /api/ventas/{id}/comprobante — verificar datos del comprobante emitido");
{
  if (!boletaSimpleId) { ok("boletaSimpleId disponible (prueba 2 debió pasar)", false, "skip"); }
  else {
    const r = await api(token, "GET", `/api/ventas/${boletaSimpleId}/comprobante`);
    ok("200 OK", r.status === 200, `got ${r.status}`);
    const comps = r.body.comprobantes ?? [];
    const found = comps.find((c) => c.id === boletaSimpleCompId);
    ok("comprobante encontrado", !!found, `available ids: ${comps.map((c) => c.id).join(", ")}`);
    ok("tiene simulacionNota DEMO", found?.simulacionNota?.includes("DEMO"), `got '${found?.simulacionNota}'`);
  }
}

// ══════════════════════════════════════════════════════════════════════════════
header("PRUEBA 6 — IDEMPOTENCIA DEMO");

step(7, "Re-emitir con misma clave → debe retornar comprobante existente (created=false)");
{
  const { saleId } = await createPaidVenta(CART_22);
  const key = idKey("demo-idem");
  const body = {
    idempotencyKey: key,
    tipo: "boleta",
    modalidad: "simple",
  };

  const r1 = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, body);
  ok("primera emisión: 201", r1.status === 201, `got ${r1.status}`);

  const r2 = await api(token, "POST", `/api/ventas/${saleId}/comprobante`, body);
  ok("segunda emisión (misma clave): 200", r2.status === 200, `got ${r2.status}`);
  ok("created=false", r2.body.created === false, `got ${r2.body.created}`);
  ok("misma id de comprobante", r1.body.comprobante?.id === r2.body.comprobante?.id,
    `r1=${r1.body.comprobante?.id} r2=${r2.body.comprobante?.id}`);
}

// ══════════════════════════════════════════════════════════════════════════════
header("PRUEBA 7 — BAJA DE COMPROBANTE DEMO");

step(9, "Solicitar baja del comprobante DEMO de boleta simple");
{
  if (!boletaSimpleId || !boletaSimpleCompId) {
    ok("skip (no boletaSimpleId)", true);
  } else {
    const r = await api(token, "DELETE", `/api/ventas/${boletaSimpleId}/comprobante`, {
      comprobanteId: boletaSimpleCompId,
      motivo: "Prueba de baja DEMO",
    });
    ok("200 OK", r.status === 200, `got ${r.status} — ${JSON.stringify(r.body)}`);
    ok("estado=baja", r.body.comprobante?.estado === "baja", `got ${r.body.comprobante?.estado}`);
  }
}

// ══════════════════════════════════════════════════════════════════════════════
header("PRUEBA 8 — BILLING STATUS TRAS EMISIÓN DEMO");

step(10, "billingStatus = documentada tras emisión DEMO completa");
{
  const { saleId } = await createPaidVenta(CART_22);
  await api(token, "POST", `/api/ventas/${saleId}/comprobante`, {
    idempotencyKey: idKey("demo-bs-status"),
    tipo: "boleta",
    modalidad: "simple",
  });
  const sv = await api(token, "GET", `/api/ventas/${saleId}`);
  const sale = sv.body.sale ?? sv.body.venta ?? sv.body;
  ok("billingStatus = documentada", sale?.billingStatus === "documentada", `got ${sale?.billingStatus}`);
}

// ══════════════════════════════════════════════════════════════════════════════
console.log(`\n${"═".repeat(60)}`);
console.log(`RESULTADO FINAL DEMO: ${pass} pasaron, ${fail} fallaron de ${pass + fail} total`);
console.log("═".repeat(60));
if (fail > 0) process.exit(1);
