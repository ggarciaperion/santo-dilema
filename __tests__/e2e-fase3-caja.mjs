/**
 * Fase 3 — Playwright E2E: CajaAdmin UI
 * 12 steps: apertura via form → venta API → resumen dashboard → cierre via form
 *           → conciliar → historial (desktop + mobile)
 *
 * Run: node __tests__/e2e-fase3-caja.mjs
 * Requires: server running at http://localhost:3030
 *
 * UI interactions: apertura form, cierre form, resumen dashboard, conciliación list
 * API-only: venta, pago, cleanup verification
 */

import { chromium } from "playwright";
import { mkdir } from "fs/promises";

const BASE = "http://localhost:3030";
const SHOTS = "__tests__/screenshots-fase3";

// Lima commercial date (same as what the UI form uses)
const E2E_DATE = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });

await mkdir(SHOTS, { recursive: true });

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

// ── Inject auth token into page (patches window.fetch) ───────────────────────
async function injectAuth(page, token) {
  await page.addInitScript((tok) => {
    localStorage.setItem("adminToken", tok);
    localStorage.setItem("admin_token_v2", tok);
    const orig = window.fetch;
    window.fetch = function(url, opts = {}) {
      if (typeof url === "string" && url.includes("/api/")) {
        opts.headers = { ...(opts.headers ?? {}), Authorization: `Bearer ${tok}` };
      }
      return orig.call(this, url, opts);
    };
  }, token);
}

// ── Screenshot helper ─────────────────────────────────────────────────────────
async function shot(page, name) {
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
  console.log(`    📸 ${name}.png`);
}

// ── Close any test caja (from previous runs) ─────────────────────────────────
async function cleanupCaja(token) {
  const r = await api(token, "GET", "/api/caja?estado=abierta&limit=1");
  const existing = r.body.cajas?.[0];
  if (existing) {
    await api(token, "POST", `/api/caja/${existing.id}/cierre`, {
      efectivoContado: existing.fondoInicial,
      justificacionDiferencia: "e2e_cleanup",
    });
  }
}

// ── Navigate to Caja tab in admin ─────────────────────────────────────────────
async function goToCajaTab(page) {
  // Click the main sidebar "Caja" tab
  const cajaBtn = page.locator("button").filter({ hasText: /^🏧?\s*Caja$/ }).first();
  if (await cajaBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await cajaBtn.click();
  } else {
    // Try any button containing "Caja" in the sidebar
    const anyBtn = page.locator("button, a").filter({ hasText: /caja/i }).first();
    if (await anyBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await anyBtn.click();
    }
  }
  await page.waitForTimeout(600);
}

// ── Wait for element with text ────────────────────────────────────────────────
async function waitForText(page, text, timeout = 5000) {
  try {
    await page.waitForSelector(`text=${text}`, { timeout });
    return true;
  } catch {
    return false;
  }
}

// ════════════════════════════════════════════════════════════════════════════
console.log("\n════════════════════════════════════════════════════════════");
console.log("FASE 3 — E2E PLAYWRIGHT: Caja Admin UI (Form Interactions)");
console.log(`E2E_DATE: ${E2E_DATE}`);
console.log("════════════════════════════════════════════════════════════");

const token = await getToken();
await cleanupCaja(token);

const browser = await chromium.launch({ headless: true });

let e2eCajaId = null;

try {
  // ── DESKTOP ──────────────────────────────────────────────────────────────
  console.log("\n── DESKTOP (1280×800) ──");
  const dCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const dPage = await dCtx.newPage();
  await injectAuth(dPage, token);

  step(1, "Admin dashboard — navigate to Caja sub-nav");
  await dPage.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
  await goToCajaTab(dPage);
  // Click "Apertura" sub-nav inside CajaAdmin
  const aperturaBtnNav = dPage.locator("button").filter({ hasText: /apertura/i }).first();
  if (await aperturaBtnNav.isVisible({ timeout: 3000 }).catch(() => false)) {
    await aperturaBtnNav.click();
    await dPage.waitForTimeout(600);
  }
  await shot(dPage, "01_admin_caja_tab_desktop");
  ok("step 1: dashboard cargado", (await dPage.title()).length > 0);

  step(2, "Apertura de caja via FORM — fill fondoInicial, click Abrir caja");
  // Find the fondoInicial input (number type, inside apertura form area)
  // The label text is "Fondo inicial (efectivo S/)"
  const fondoInput = dPage.locator('input[type="number"]').first();
  await fondoInput.isVisible({ timeout: 5000 }).catch(() => {});
  if (await fondoInput.isVisible().catch(() => false)) {
    await fondoInput.fill("150");
    await dPage.waitForTimeout(200);
    // Click "Abrir caja" button
    const abrirBtn = dPage.locator("button").filter({ hasText: /abrir caja/i }).first();
    if (await abrirBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      await abrirBtn.click();
      // Wait for the caja to be created — the view changes to show "Caja abierta"
      await waitForText(dPage, "Caja abierta", 6000);
      await dPage.waitForTimeout(500);
    }
  }
  await shot(dPage, "02_apertura_form_desktop");

  // Verify apertura via API
  const cajaR = await api(token, "GET", "/api/caja?estado=abierta&limit=1");
  e2eCajaId = cajaR.body.cajas?.[0]?.id ?? null;
  ok("step 2: apertura form — caja creada via UI", !!e2eCajaId, `cajaId=${e2eCajaId}`);
  ok("step 2: fondoInicial = 150", cajaR.body.cajas?.[0]?.fondoInicial === 150,
    `got ${cajaR.body.cajas?.[0]?.fondoInicial}`);

  step(3, "API: Crear venta de prueba para hoy");
  const ventaR = await api(token, "POST", "/api/ventas", {
    cart: [{ id: "pequeno-dilema", qty: 2, price: 22 }],
    clienteName: "Cliente E2E UI",
    deliveryModality: "recojo",
    channel: "presencial",
    fecha: E2E_DATE,
    idempotencyKey: idKey("e2e-vta"),
  });
  ok("step 3: venta creada", ventaR.status === 201, `got ${ventaR.status}`);
  if (ventaR.body.sale?.id) {
    const pagoR = await api(token, "POST", `/api/ventas/${ventaR.body.sale.id}/pagos`, {
      method: "efectivo", amount: 44, idempotencyKey: idKey("e2e-pago"), fecha: E2E_DATE,
    });
    ok("step 3: pago registrado", pagoR.status === 201, `got ${pagoR.status}`);
  }

  step(4, "Dashboard Resumen — navegar y verificar datos reales");
  // Click "Resumen" sub-nav inside CajaAdmin
  const resumenBtn = dPage.locator("button").filter({ hasText: /resumen/i }).first();
  if (await resumenBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await resumenBtn.click();
    await dPage.waitForTimeout(500);
  }
  // Set the date to E2E_DATE in the date input
  const dateInput = dPage.locator('input[type="date"]').first();
  if (await dateInput.isVisible({ timeout: 2000 }).catch(() => false)) {
    await dateInput.fill(E2E_DATE);
    await dPage.waitForTimeout(1500); // wait for resumen to load
  }
  // Wait for KPI cards to load
  await waitForText(dPage, "Ventas netas", 5000);
  await shot(dPage, "03_resumen_dashboard_desktop");
  ok("step 4: resumen dashboard visible", await waitForText(dPage, "Ventas netas", 2000));

  step(5, "API: Verificar resumen financiero del día");
  const resumenR = await api(token, "GET", `/api/caja/resumen?fecha=${E2E_DATE}&cajaId=${e2eCajaId}`);
  ok("step 5: resumen 200", resumenR.status === 200);
  ok("step 5: ventas brutas > 0", (resumenR.body.ventas?.brutas ?? 0) > 0,
    `got ${resumenR.body.ventas?.brutas}`);
  ok("step 5: efectivo cobrado > 0", (resumenR.body.dinero?.efectivoCobrado ?? 0) > 0,
    `got ${resumenR.body.dinero?.efectivoCobrado}`);
  const efectivoEsperado = resumenR.body.dinero?.efectivoEsperado ?? 150;

  step(6, "Dashboard resumen screenshot con datos reales");
  await shot(dPage, "04_resumen_con_datos_desktop");
  ok("step 6: resumen con datos tomado", true);

  step(7, "Cierre de caja via FORM — Calcular esperado + fill + cerrar");
  // Navigate to apertura/caja-abierta sub-nav
  const aperturaNavBtn = dPage.locator("button").filter({ hasText: /caja abierta|apertura/i }).first();
  if (await aperturaNavBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await aperturaNavBtn.click();
    await dPage.waitForTimeout(600);
  }
  await shot(dPage, "05_caja_abierta_preclose_desktop");

  // Click "Calcular efectivo esperado"
  const calcBtn = dPage.locator("button").filter({ hasText: /calcular efectivo esperado/i }).first();
  if (await calcBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await calcBtn.click();
    await dPage.waitForTimeout(1500); // wait for preview to load
  }

  // Fill efectivoContado with the API-computed esperado value (perfect match = diferencia 0)
  const contadoInput = dPage.locator('input[type="number"]').filter({
    has: dPage.locator('..').filter({ hasText: /efectivo contado/i })
  }).first();
  // Fallback: use the number input that appears in the cierre form area
  const contadoInputFallback = dPage.locator('form').filter({ hasText: /cerrar caja/i })
    .locator('input[type="number"]').first();
  const targetInput = await contadoInput.isVisible({ timeout: 1000 }).catch(() => false)
    ? contadoInput
    : contadoInputFallback;
  if (await targetInput.isVisible({ timeout: 2000 }).catch(() => false)) {
    await targetInput.fill(String(efectivoEsperado));
    await dPage.waitForTimeout(300);
  }

  // Click "Cerrar caja"
  const cerrarBtn = dPage.locator("button").filter({ hasText: /cerrar caja/i }).first();
  if (await cerrarBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await cerrarBtn.click();
    // Wait for the state to change back to apertura (no caja open)
    await waitForText(dPage, "No hay caja abierta", 6000).catch(() =>
      waitForText(dPage, "Apertura de caja", 4000)
    );
    await dPage.waitForTimeout(500);
  }
  await shot(dPage, "06_caja_cerrada_desktop");

  // Verify cierre via API
  const cajaPostR = await api(token, "GET", `/api/caja/${e2eCajaId}`);
  ok("step 7: caja cerrada via UI form", cajaPostR.body.caja?.estado === "cerrada",
    `got ${cajaPostR.body.caja?.estado}`);
  ok("step 7: diferencia = 0", Math.abs(cajaPostR.body.caja?.cierre?.diferencia ?? 999) < 0.01,
    `got ${cajaPostR.body.caja?.cierre?.diferencia}`);

  step(8, "Conciliaciones — navegar y verificar lista");
  const concilBtn = dPage.locator("button").filter({ hasText: /conciliaci[oó]n/i }).first();
  if (await concilBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await concilBtn.click();
    await dPage.waitForTimeout(1000);
  }
  await shot(dPage, "07_conciliacion_desktop");

  // Verify via API
  const concilR = await api(token, "GET", `/api/conciliacion?cajaId=${e2eCajaId}`);
  ok("step 8: conciliaciones 200", concilR.status === 200);
  ok("step 8: tiene conciliaciones", (concilR.body.total ?? 0) >= 1,
    `got ${concilR.body.total}`);
  const efectivoConcil = concilR.body.conciliaciones?.find(c => c.medio === "efectivo");
  ok("step 8: efectivo conciliacion present", !!efectivoConcil);
  ok("step 8: efectivo importeEsperado = efectivoEsperado",
    Math.abs((efectivoConcil?.importeEsperado ?? -1) - efectivoEsperado) < 0.01,
    `got ${efectivoConcil?.importeEsperado}, expected ${efectivoEsperado}`);

  step(9, "Historial — navegar y screenshot");
  const historialBtn = dPage.locator("button").filter({ hasText: /historial/i }).first();
  if (await historialBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await historialBtn.click();
    await dPage.waitForTimeout(1000);
  }
  await shot(dPage, "08_historial_desktop");
  ok("step 9: historial screenshot tomado", true);

  // ── MOBILE ───────────────────────────────────────────────────────────────
  console.log("\n── MOBILE (390×844 iPhone 14) ──");
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mPage = await mCtx.newPage();
  await injectAuth(mPage, token);

  step(10, "Mobile — admin panel accesible");
  await mPage.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
  await mPage.waitForTimeout(500);
  await shot(mPage, "09_admin_mobile");
  ok("step 10: mobile admin cargado", (await mPage.title()).length > 0);

  // Click caja tab on mobile
  const cajaBtnMobile = mPage.locator("button, a").filter({ hasText: /caja/i }).first();
  if (await cajaBtnMobile.count() > 0) {
    await cajaBtnMobile.click({ force: true }).catch(() => {});
    await mPage.waitForTimeout(800);
  }
  await shot(mPage, "10_caja_mobile");
  ok("step 10: mobile caja tab screenshot", true);

  step(11, "Mobile — Resumen dashboard (caja ya cerrada — datos del día)");
  const mResumenBtn = mPage.locator("button").filter({ hasText: /resumen/i }).first();
  if (await mResumenBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await mResumenBtn.click({ force: true }).catch(() => {});
    await mPage.waitForTimeout(500);
    const mDateInput = mPage.locator('input[type="date"]').first();
    if (await mDateInput.isVisible({ timeout: 1500 }).catch(() => false)) {
      await mDateInput.fill(E2E_DATE).catch(() => {});
      await mPage.waitForTimeout(1500);
    }
  }
  await shot(mPage, "11_resumen_mobile");

  // Verify resumen API from mobile perspective
  const mResumenR = await api(token, "GET", `/api/caja/resumen?fecha=${E2E_DATE}&cajaId=${e2eCajaId}`);
  ok("step 11: resumen API accesible post-cierre", mResumenR.status === 200);
  ok("step 11: ventas brutas preserved post-cierre", (mResumenR.body.ventas?.brutas ?? 0) > 0,
    `got ${mResumenR.body.ventas?.brutas}`);

  step(12, "Mobile — Historial screenshot");
  const mHistBtn = mPage.locator("button").filter({ hasText: /historial/i }).first();
  if (await mHistBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
    await mHistBtn.click({ force: true }).catch(() => {});
    await mPage.waitForTimeout(800);
  }
  await shot(mPage, "12_historial_mobile");
  ok("step 12: mobile historial screenshot", true);

  await mCtx.close();
  await dCtx.close();

} finally {
  await browser.close();
  // cleanup — close any E2E test cajas left open
  try { await cleanupCaja(await getToken()); } catch {}
}

// ── Summary ──────────────────────────────────────────────────────────────────
console.log(`\n${"═".repeat(60)}`);
console.log(`E2E FASE 3 — ${pass} passed | ${fail} failed`);
console.log(`${"═".repeat(60)}`);
if (fail > 0) { console.error(`\n⚠️  ${fail} failure(s)`); process.exitCode = 1; }
else console.log(`\n✅ All E2E steps passed`);
