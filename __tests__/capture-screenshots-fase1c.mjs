/**
 * Screenshots — Fase 1C: Dashboard Financiero
 *
 * Screenshots requeridas:
 *   01_sidebar_organizado.png          — Sidebar con secciones (Operación/Administración/Finanzas/Comercial/Sistema)
 *   02_dashboard_financiero_hoy.png    — Dashboard financiero cargado con KPIs reales
 *   03_dashboard_kpis_mes.png          — Dashboard mes actual con medios de pago
 *   04_dashboard_cuentas.png           — Tab Cuentas x Cobrar y Cuentas x Pagar
 *   05_dashboard_movimientos.png       — Tab Movimientos recientes
 *   06_historial_ventas.png            — Historial de ventas con datos
 *   07_compras_gastos.png              — Módulo Compras y Gastos
 *   08_registros_financieros.png       — Tab Registros del módulo Finanzas
 *   09_nueva_venta_completa.png        — Nueva venta con carrito
 *   10_dashboard_periodo_custom.png    — Dashboard con período personalizado
 *
 * Uso: node __tests__/capture-screenshots-fase1c.mjs
 */

import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const BASE = "http://localhost:3030";
const OUT  = path.join(process.cwd(), "__tests__/screenshots-fase1c");

// ── Auth via dev-autologin ─────────────────────────────────────────────────
let _token = null;
async function getToken() {
  if (_token) return _token;
  const res = await fetch(`${BASE}/api/dev-autologin`);
  const d = await res.json();
  _token = d.token;
  if (!_token) throw new Error(`Auth failed: ${JSON.stringify(d)}`);
  return _token;
}

// ── Helpers ───────────────────────────────────────────────────────────────
async function loginAdmin(page) {
  const token = await getToken();
  await page.goto(`${BASE}/admin`, { waitUntil: "domcontentloaded" });
  await page.evaluate(t => { localStorage.setItem("admin_token_v2", t); }, token);
  await page.reload({ waitUntil: "networkidle" });
  // Wait for admin page to load
  await page.waitForSelector("nav", { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(1500);
}

async function screenshot(page, name, label) {
  const file = path.join(OUT, name);
  await page.screenshot({ path: file, fullPage: false });
  console.log(`  ✅ ${label} → ${name}`);
  return file;
}

async function waitForContent(page, selector, timeout = 8000) {
  try { await page.waitForSelector(selector, { timeout }); } catch {}
}

// ── Main ──────────────────────────────────────────────────────────────────
(async () => {
  await mkdir(OUT, { recursive: true });
  console.log("🚀 Iniciando capturas Fase 1C…\n");

  const browser = await chromium.launch({ headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();

  try {
    // ── 01: Sidebar organizado ───────────────────────────────────────────
    console.log("📸 01 — Sidebar con secciones");
    await loginAdmin(page);
    await waitForContent(page, "aside", 5000);
    await page.waitForTimeout(500);
    await screenshot(page, "01_sidebar_organizado.png", "Sidebar con secciones");

    // ── 02: Dashboard financiero — Hoy ───────────────────────────────────
    console.log("📸 02 — Dashboard financiero (hoy)");
    // Click Finanzas > Dashboard in sidebar
    const dashBtn = await page.locator("nav button", { hasText: "Dashboard" }).first();
    if (await dashBtn.isVisible()) {
      await dashBtn.click();
      await page.waitForTimeout(3000); // wait for fetches
      await waitForContent(page, ".animate-spin", 1000).catch(() => {});
      await page.waitForFunction(() => !document.querySelector(".animate-spin"), { timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(1000);
    }
    await screenshot(page, "02_dashboard_financiero_hoy.png", "Dashboard KPIs hoy");

    // ── 03: Dashboard — Mes actual (switch period) ─────────────────────
    console.log("📸 03 — Dashboard mes actual");
    const mesBtnSelector = 'button:has-text("Este mes")';
    const mesBtn = page.locator(mesBtnSelector).first();
    if (await mesBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await mesBtn.click();
      await page.waitForTimeout(3000);
      await page.waitForFunction(() => !document.querySelector(".animate-spin"), { timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(1000);
    }
    await screenshot(page, "03_dashboard_kpis_mes.png", "Dashboard mes actual");

    // ── 04: Dashboard — Tab Cuentas ───────────────────────────────────
    console.log("📸 04 — Tab Cuentas x Cobrar / Pagar");
    const cuentasTabBtn = page.locator('button:has-text("Cuentas")').first();
    if (await cuentasTabBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await cuentasTabBtn.click();
      await page.waitForTimeout(1000);
    }
    await screenshot(page, "04_dashboard_cuentas.png", "Tab Cuentas");

    // ── 05: Dashboard — Tab Movimientos ──────────────────────────────
    console.log("📸 05 — Tab Movimientos");
    const movBtn = page.locator('button:has-text("Movimientos")').first();
    if (await movBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await movBtn.click();
      await page.waitForTimeout(1000);
    }
    await screenshot(page, "05_dashboard_movimientos.png", "Tab Movimientos");

    // ── 06: Historial de ventas ───────────────────────────────────────
    console.log("📸 06 — Historial de ventas");
    const histBtn = page.locator('nav button:has-text("Historial")').first();
    if (await histBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await histBtn.click();
      await page.waitForTimeout(2000);
      await page.waitForFunction(() => !document.querySelector(".animate-spin"), { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(500);
    }
    await screenshot(page, "06_historial_ventas.png", "Historial ventas");

    // ── 07: Compras y Gastos ─────────────────────────────────────────
    console.log("📸 07 — Compras y Gastos");
    const comprasBtn = page.locator('nav button:has-text("Compras")').first();
    if (await comprasBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await comprasBtn.click();
      await page.waitForTimeout(2000);
      await page.waitForFunction(() => !document.querySelector(".animate-spin"), { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(500);
    }
    await screenshot(page, "07_compras_gastos.png", "Compras y Gastos");

    // ── 08: Registros financieros ─────────────────────────────────────
    console.log("📸 08 — Registros financieros");
    const registrosBtn = page.locator('nav button:has-text("Registros")').first();
    if (await registrosBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await registrosBtn.click();
      await page.waitForTimeout(2000);
      await page.waitForFunction(() => !document.querySelector(".animate-spin"), { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(500);
    }
    await screenshot(page, "08_registros_financieros.png", "Registros financieros");

    // ── 09: Nueva venta ────────────────────────────────────────────────
    console.log("📸 09 — Nueva venta con carrito");
    const ventaBtn = page.locator('nav button:has-text("Nueva venta")').first();
    if (await ventaBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await ventaBtn.click();
      await page.waitForTimeout(2000);
    }
    // Try to add product to cart (force click to handle partially-hidden elements)
    const addBtns = page.locator('button:has-text("+")');
    const count = await addBtns.count();
    if (count > 0) {
      await addBtns.first().click({ force: true }).catch(() => {});
      await page.waitForTimeout(500);
      if (count > 1) {
        await addBtns.nth(1).click({ force: true }).catch(() => {});
        await page.waitForTimeout(300);
      }
    }
    await screenshot(page, "09_nueva_venta_completa.png", "Nueva venta con carrito");

    // ── 10: Dashboard — período personalizado ─────────────────────────
    console.log("📸 10 — Dashboard período personalizado");
    // Go back to financial dashboard
    const dashBtn2 = page.locator('nav button:has-text("Dashboard")').first();
    if (await dashBtn2.isVisible({ timeout: 3000 }).catch(() => false)) {
      await dashBtn2.click();
      await page.waitForTimeout(2000);
    }
    // Select "personalizado"
    const personalizadoBtn = page.locator('button:has-text("Personalizado")').first();
    if (await personalizadoBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await personalizadoBtn.click();
      await page.waitForTimeout(500);
      // Set a custom date range
      const desdeInput = page.locator('input[type="date"]').first();
      const hastaInput = page.locator('input[type="date"]').nth(1);
      if (await desdeInput.isVisible({ timeout: 1000 }).catch(() => false)) {
        await desdeInput.fill("2026-12-01");
        await hastaInput.fill("2026-12-22");
        await page.keyboard.press("Enter");
        await page.waitForTimeout(3000);
        await page.waitForFunction(() => !document.querySelector(".animate-spin"), { timeout: 10000 }).catch(() => {});
        await page.waitForTimeout(500);
      }
    }
    await screenshot(page, "10_dashboard_periodo_custom.png", "Dashboard período personalizado");

  } catch (err) {
    console.error("❌ Error:", err.message);
  } finally {
    await browser.close();
  }

  console.log(`\n✅ Capturas guardadas en: ${OUT}`);

  // Mobile screenshots
  console.log("\n📱 Iniciando capturas mobile…\n");
  const browser2 = await chromium.launch({ headless: true });
  const ctxMobile = await browser2.newContext({ viewport: { width: 390, height: 844 } });
  const pageMobile = await ctxMobile.newPage();

  try {
    await loginAdmin(pageMobile);
    await waitForContent(pageMobile, "nav", 5000);
    await pageMobile.waitForTimeout(1000);
    await pageMobile.screenshot({ path: path.join(OUT, "11_sidebar_mobile.png"), fullPage: false });
    console.log("  ✅ Sidebar mobile");

    // Open mobile sidebar first
    const hamburger = pageMobile.locator('button[title*="sidebar"], button[aria-label*="menu"], header button').first();
    await hamburger.click({ force: true }).catch(() => {});
    await pageMobile.waitForTimeout(500);

    // Dashboard on mobile
    const dashMobile = pageMobile.locator('button:has-text("Dashboard")').first();
    await dashMobile.scrollIntoViewIfNeeded().catch(() => {});
    await dashMobile.click({ force: true }).catch(() => {});
    await pageMobile.waitForTimeout(3000);
    await pageMobile.waitForFunction(() => !document.querySelector(".animate-spin"), { timeout: 10000 }).catch(() => {});
    await pageMobile.waitForTimeout(1000);
    await pageMobile.screenshot({ path: path.join(OUT, "12_dashboard_mobile.png"), fullPage: false });
    console.log("  ✅ Dashboard financiero mobile");
  } catch (err) {
    console.error("❌ Mobile error:", err.message);
  } finally {
    await browser2.close();
  }

  console.log(`\n🏁 Total: 12 screenshots en ${OUT}`);
})();
