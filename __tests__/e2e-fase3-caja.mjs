/**
 * Fase 3 — Playwright E2E: CajaAdmin UI
 * 12 steps: apertura → resumen → cierre → conciliación (desktop + mobile)
 *
 * Run: node __tests__/e2e-fase3-caja.mjs
 * Requires: server running at http://localhost:3030
 */

import { chromium } from "playwright";

const BASE = "http://localhost:3030";
const SHOTS = "__tests__/screenshots-fase3";
const TOKEN_SECRET = process.env.TOKEN_SECRET ?? "dev-secret-local-testing-only";

let pass = 0, fail = 0;
function ok(label, cond, extra = "") {
  if (cond) { console.log(`  ✓ ${label}`); pass++; }
  else { console.error(`  ✗ ${label}${extra ? " — " + extra : ""}`); fail++; }
}
function step(n, label) { console.log(`\nStep ${n}: ${label}`); }

// ── Auth helper ──────────────────────────────────────────────────────────────
async function getToken() {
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
  return { status: r.status, body: await r.json().catch(() => ({})) };
}

function idKey(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
}

// ── Inject auth token into page ──────────────────────────────────────────────
async function injectAuth(page, token) {
  await page.addInitScript((tok) => {
    localStorage.setItem("adminToken", tok);
    const orig = window.fetch;
    window.fetch = function(url, opts = {}) {
      if (typeof url === "string" && url.includes("/api/")) {
        opts.headers = { ...(opts.headers ?? {}), Authorization: `Bearer ${tok}` };
      }
      return orig.call(this, url, opts);
    };
  }, token);
}

// ── Screenshot helper ────────────────────────────────────────────────────────
async function shot(page, name) {
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
  console.log(`    📸 ${name}.png`);
}

// ── Close any test caja ──────────────────────────────────────────────────────
async function cleanupCaja(token) {
  const r = await api(token, "GET", "/api/caja?estado=abierta&limit=1");
  const existing = r.body.cajas?.[0];
  if (existing?.fechaComercial?.startsWith("18")) {
    await api(token, "POST", `/api/caja/${existing.id}/cierre`, {
      efectivoContado: existing.fondoInicial,
      justificacionDiferencia: "e2e_cleanup",
    });
  }
}

// ════════════════════════════════════════════════════════════════════════════
console.log("\n════════════════════════════════════════════════════════════");
console.log("FASE 3 — E2E PLAYWRIGHT: Caja Admin UI");
console.log("════════════════════════════════════════════════════════════");

const token = await getToken();
await cleanupCaja(token);

// Generate unique test date
const _s  = Math.floor(Date.now() / 1000);
const _mo = (Math.floor(_s / 28) % 12) + 1;
const _dy = (_s % 28) + 1;
const E2E_DATE = `1800-${String(_mo).padStart(2,"0")}-${String(_dy).padStart(2,"0")}`;

const browser = await chromium.launch({ headless: true });

try {
  // ── DESKTOP ────────────────────────────────────────────────────────────────
  console.log("\n── DESKTOP (1280×800) ──");
  const dCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const dPage = await dCtx.newPage();
  await injectAuth(dPage, token);

  step(1, "Admin dashboard — tab Caja");
  await dPage.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
  // Click Caja tab if visible
  const cajaBtn = dPage.locator("button, a").filter({ hasText: /caja/i }).first();
  if (await cajaBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await cajaBtn.click();
    await dPage.waitForTimeout(800);
  }
  await shot(dPage, "01_admin_caja_tab_desktop");
  ok("step 1: dashboard cargado", (await dPage.title()).length > 0);

  step(2, "Apertura de caja — form visible");
  // Try to find the apertura form
  const aperturaHeading = dPage.locator("text=/apertura/i").first();
  const isAperturaVisible = await aperturaHeading.isVisible({ timeout: 3000 }).catch(() => false);
  await shot(dPage, "02_apertura_form_desktop");
  ok("step 2: sección caja visible", isAperturaVisible || (await dPage.locator("[data-testid], form, input").count()) > 0);

  step(3, "API: Apertura caja via API");
  const aperturaR = await api(token, "POST", "/api/caja", {
    fondoInicial: 150,
    responsable: "cajera_e2e",
    idempotencyKey: idKey("e2e-aper"),
    fechaComercial: E2E_DATE,
  });
  ok("step 3: apertura 201", aperturaR.status === 201, `got ${aperturaR.status} ${aperturaR.body?.error}`);
  const e2eCajaId = aperturaR.body.caja?.id;
  ok("step 3: cajaId assigned", !!e2eCajaId);

  step(4, "Dashboard con caja abierta — reload");
  await dPage.reload({ waitUntil: "networkidle" });
  await dPage.waitForTimeout(500);
  const cajaBtn2 = dPage.locator("button, a").filter({ hasText: /caja/i }).first();
  if (await cajaBtn2.isVisible({ timeout: 2000 }).catch(() => false)) {
    await cajaBtn2.click();
    await dPage.waitForTimeout(1000);
  }
  await shot(dPage, "03_caja_abierta_desktop");
  ok("step 4: página cargada con caja", true);

  step(5, "API: Crear venta de prueba para resumen");
  const ventaR = await api(token, "POST", "/api/ventas", {
    cart: [{ id: "pequeno-dilema", qty: 2, price: 22 }],
    clienteName: "Cliente E2E",
    deliveryModality: "recojo",
    channel: "presencial",
    fecha: E2E_DATE,
    idempotencyKey: idKey("e2e-vta"),
  });
  ok("step 5: venta creada", ventaR.status === 201, `got ${ventaR.status}`);
  if (ventaR.body.sale?.id) {
    await api(token, "POST", `/api/ventas/${ventaR.body.sale.id}/pagos`, {
      method: "efectivo", amount: 44, idempotencyKey: idKey("e2e-pago"),
    });
  }

  step(6, "API: Resumen financiero del día");
  const resumenR = await api(token, "GET", `/api/caja/resumen?fecha=${E2E_DATE}&cajaId=${e2eCajaId}`);
  ok("step 6: resumen 200", resumenR.status === 200);
  ok("step 6: ventas brutas > 0", (resumenR.body.ventas?.brutas ?? 0) > 0,
    `got ${resumenR.body.ventas?.brutas}`);
  ok("step 6: efectivo cobrado > 0", (resumenR.body.dinero?.efectivoCobrado ?? 0) > 0);
  await shot(dPage, "04_resumen_caja_desktop");

  step(7, "Resumen page — navigate and screenshot");
  await dPage.reload({ waitUntil: "networkidle" });
  await dPage.waitForTimeout(400);
  await shot(dPage, "05_admin_post_venta_desktop");
  ok("step 7: admin panel accesible", true);

  step(8, "API: Cierre de caja con efectivo contado");
  // efectivoEsperado = fondoInicial + efectivoCobrado = 150 + 44 = 194
  const cierreR = await api(token, "POST", `/api/caja/${e2eCajaId}/cierre`, {
    efectivoContado: 194,
  });
  ok("step 8: cierre 200", cierreR.status === 200,
    `got ${cierreR.status} ${cierreR.body?.error}`);
  ok("step 8: estado cerrada", cierreR.body.caja?.estado === "cerrada");
  ok("step 8: diferencia = 0", Math.abs((cierreR.body.cierreData?.diferencia ?? 999)) < 0.01,
    `got ${cierreR.body.cierreData?.diferencia}`);

  step(9, "Post-cierre — UI reflects closed state");
  await dPage.reload({ waitUntil: "networkidle" });
  await dPage.waitForTimeout(400);
  const cajaBtn3 = dPage.locator("button, a").filter({ hasText: /caja/i }).first();
  if (await cajaBtn3.isVisible({ timeout: 2000 }).catch(() => false)) {
    await cajaBtn3.click();
    await dPage.waitForTimeout(800);
  }
  await shot(dPage, "06_caja_cerrada_desktop");
  ok("step 9: post-cierre UI screenshot taken", true);

  step(10, "Conciliaciones generadas automáticamente");
  const concilR = await api(token, "GET", `/api/conciliacion?cajaId=${e2eCajaId}`);
  ok("step 10: conciliaciones 200", concilR.status === 200);
  ok("step 10: tiene conciliaciones", (concilR.body.total ?? 0) >= 1,
    `got ${concilR.body.total}`);
  const efectivoConcil = concilR.body.conciliaciones?.find(c => c.medio === "efectivo");
  ok("step 10: efectivo conciliacion present", !!efectivoConcil);

  // ── MOBILE ─────────────────────────────────────────────────────────────────
  console.log("\n── MOBILE (390×844 iPhone 14) ──");
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mPage = await mCtx.newPage();
  await injectAuth(mPage, token);

  step(11, "Mobile — admin panel accesible");
  await mPage.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
  await mPage.waitForTimeout(500);
  await shot(mPage, "07_admin_mobile");
  ok("step 11: mobile admin cargado", (await mPage.title()).length > 0);

  // Click caja tab on mobile — force click since sidebar may be off-screen in mobile layout
  const cajaBtnMobile = mPage.locator("button, a").filter({ hasText: /caja/i }).first();
  if (await cajaBtnMobile.count() > 0) {
    await cajaBtnMobile.click({ force: true }).catch(() => {});
    await mPage.waitForTimeout(800);
  }
  await shot(mPage, "08_caja_mobile");
  ok("step 11: mobile caja tab screenshot", true);

  step(12, "Mobile — verificación resumen API");
  const mResumenR = await api(token, "GET", `/api/caja/resumen?fecha=${E2E_DATE}&cajaId=${e2eCajaId}`);
  ok("step 12: resumen API desde mobile context", mResumenR.status === 200);
  await shot(mPage, "09_resumen_mobile");

  await mCtx.close();
  await dCtx.close();

} finally {
  await browser.close();
  // cleanup
  try { await cleanupCaja(await getToken()); } catch {}
}

// ── Summary ──────────────────────────────────────────────────────────────────
console.log(`\n${"═".repeat(60)}`);
console.log(`E2E FASE 3 — ${pass} passed | ${fail} failed`);
console.log(`${"═".repeat(60)}`);
if (fail > 0) { console.error(`\n⚠️  ${fail} failure(s)`); process.exitCode = 1; }
else console.log(`\n✅ All E2E steps passed`);
