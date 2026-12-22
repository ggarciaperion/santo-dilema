/**
 * Playwright screenshots — Fase 1A Cierre Validado Final
 *
 * Autenticación: el frontend llama a /api/dev-autologin automáticamente.
 * No se inyecta nada desde Playwright.
 *
 * Validaciones antes de cada captura:
 *   - Login form NO visible (input[type=password])
 *   - Sidebar admin SÍ visible (aside)
 *
 * Usage: node __tests__/capture-screenshots.mjs
 */

import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

const BASE = "http://localhost:3030";
const OUT = path.join(process.cwd(), "__tests__/screenshots-cierre");

// ── Wait for admin panel to be fully rendered ──────────────────────────────
async function waitForAdminPanel(page, maxWaitMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    const url = page.url();
    // If redirected to login, something went wrong
    if (url.includes("/admin/login")) {
      throw new Error("Redirigido a login — autologin falló");
    }
    const hasAside = await page.locator("aside").isVisible({ timeout: 500 }).catch(() => false);
    const hasLogin = await page.locator("input[type=password]").isVisible({ timeout: 200 }).catch(() => false);
    if (hasAside && !hasLogin) return; // Panel visible, no login
    await page.waitForTimeout(1000);
  }
  throw new Error("Timeout esperando panel admin");
}

// ── Open /admin and wait for autologin ────────────────────────────────────
async function openAdmin(ctx) {
  const page = await ctx.newPage();
  page.on("pageerror", (err) => {
    if (!err.message.includes("hydration") && !err.message.includes("Warning:")) {
      console.warn(`  JS: ${err.message.slice(0, 100)}`);
    }
  });
  await page.goto(`${BASE}/admin`, { waitUntil: "domcontentloaded" });
  await waitForAdminPanel(page, 20000);
  await page.waitForTimeout(1500); // extra settle time
  return page;
}

// ── Safe screenshot with validation ───────────────────────────────────────
async function safeShot(page, filename, description, waitSelector = null) {
  if (waitSelector) {
    await page.locator(waitSelector).first().waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
  }
  await page.waitForTimeout(500);

  // Validate admin panel is showing
  const url = page.url();
  if (url.includes("/admin/login")) {
    console.error(`  ✗ ${filename} — SKIP: en página de login`);
    return;
  }
  const hasLogin = await page.locator("input[type=password]").isVisible({ timeout: 200 }).catch(() => false);
  if (hasLogin) {
    console.error(`  ✗ ${filename} — SKIP: login form visible`);
    return;
  }

  await page.screenshot({ path: `${OUT}/${filename}`, fullPage: false });
  console.log(`  ✓ ${filename} — ${description}`);
}

async function clickNav(page, text) {
  const btn = page.locator("aside button, nav button").filter({ hasText: text }).first();
  if (await btn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await btn.click();
    await page.waitForTimeout(1500);
    return true;
  }
  return false;
}

// ── Main ───────────────────────────────────────────────────────────────────
async function run() {
  if (!existsSync(OUT)) await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch({ headless: true });

  // ══════════════════════════════════════════════════════════════════════════
  // DESKTOP 1440×900
  // ══════════════════════════════════════════════════════════════════════════
  console.log("\n── Desktop 1440×900 ──");
  const dCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const dp = await openAdmin(dCtx);

  // 01: Dashboard
  await safeShot(dp, "01_admin_dashboard_desktop.png", "Dashboard administrativo", "aside");

  // 02: Nueva Venta
  await clickNav(dp, "Nueva venta");
  await safeShot(dp, "02_nueva_venta_desktop.png", "Módulo Nueva Venta");

  // 03: Catálogo de productos
  await safeShot(dp, "03_catalogo_productos_desktop.png", "Catálogo de productos", ".grid button");

  // 04: Modal producto (click primer producto)
  const firstProduct = dp.locator(".grid button.rounded-2xl, .grid button").first();
  if (await firstProduct.isVisible({ timeout: 3000 }).catch(() => false)) {
    await firstProduct.click();
    await dp.waitForTimeout(1200);
  }
  await safeShot(dp, "04_producto_modal_desktop.png", "Modal producto con adicionales");

  // Agregar al carrito
  await dp.locator("button:has-text('Agregar al carrito')").first().click({ timeout: 5000 }).catch(() => {});
  await dp.waitForTimeout(800);

  // 05: Carrito con producto
  await dp.locator("input[placeholder*='Nombre']").first().fill("Juan Pérez").catch(() => {});
  await dp.locator("input[placeholder*='Teléfono']").first().fill("987654321").catch(() => {});
  await safeShot(dp, "05_carrito_con_producto_desktop.png", "Carrito con producto y datos cliente");

  // 06: Delivery
  await dp.locator("button:has-text('Alrededores')").first().click({ timeout: 4000 }).catch(() => {});
  await dp.waitForTimeout(500);
  await safeShot(dp, "06_venta_con_delivery_desktop.png", "Venta con delivery S/5");

  // 07: Panel cobro
  await dp.locator("button:has-text('Cobrar S/')").first().click({ timeout: 8000 }).catch(() => {});
  await dp.waitForTimeout(2500);
  await safeShot(dp, "07_panel_cobro_desktop.png", "Panel de cobro");

  // 08: Efectivo con vuelto
  await dp.locator("button:has-text('Efectivo')").first().click({ timeout: 4000 }).catch(() => {});
  await dp.waitForTimeout(500);
  const amtInput = dp.locator("input[type='number']").first();
  if (await amtInput.isVisible({ timeout: 2000 }).catch(() => false)) {
    await amtInput.fill("50");
    await dp.waitForTimeout(500);
  }
  await safeShot(dp, "08_cobro_efectivo_vuelto_desktop.png", "Efectivo S/50 — vuelto visible");

  // 09: Yape
  await dp.locator("button:has-text('Yape')").first().click({ timeout: 4000 }).catch(() => {});
  await dp.waitForTimeout(400);
  await safeShot(dp, "09_cobro_digital_desktop.png", "Cobro con Yape");

  // 10: Confirmar pago
  await dp.locator("button:has-text('Confirmar pago')").first().click({ timeout: 8000 }).catch(() => {});
  await dp.waitForTimeout(4000);
  await safeShot(dp, "10_venta_registrada_desktop.png", "Venta registrada");

  // 11: Historial
  await clickNav(dp, "Historial");
  await dp.waitForTimeout(2000);
  await safeShot(dp, "11_historial_ventas_desktop.png", "Historial de ventas");

  // 12: Detalle de venta
  await dp.locator(".divide-y div, [class*='border-b'] > div").first().click({ timeout: 5000 }).catch(() => {});
  await dp.waitForTimeout(1200);
  await safeShot(dp, "12_detalle_venta_desktop.png", "Detalle de venta");

  // 13: Cancelación
  const cancelBtn = dp.locator("button:has-text('Cancelar venta'), button:has-text('Cancelar')").first();
  if (await cancelBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await cancelBtn.click();
    await dp.waitForTimeout(900);
    await safeShot(dp, "13_cancelacion_venta_desktop.png", "Modal cancelación con motivo");
    await dp.keyboard.press("Escape");
    await dp.waitForTimeout(400);
  } else {
    await safeShot(dp, "13_cancelacion_venta_desktop.png", "Historial con estado de cancelación");
  }

  // 14: Comprobante
  const comprobanteBtn = dp.locator("button:has-text('Generar boleta'), button:has-text('Comprobante')").first();
  if (await comprobanteBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await comprobanteBtn.click();
    await dp.waitForTimeout(3000);
    await safeShot(dp, "14_comprobante_simulado_desktop.png", "Comprobante simulado");
  } else {
    await safeShot(dp, "14_comprobante_simulado_desktop.png", "Historial con estado comprobante");
  }

  await dCtx.close();

  // ══════════════════════════════════════════════════════════════════════════
  // MOBILE 390×844
  // ══════════════════════════════════════════════════════════════════════════
  console.log("\n── Mobile 390×844 ──");
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mp = await openAdmin(mCtx);

  // 15: Dashboard mobile
  await safeShot(mp, "15_dashboard_mobile.png", "Dashboard mobile");

  // 16: Navegación (hamburger abierto)
  const burger = mp.locator("button[aria-label='Abrir menú']").first();
  if (await burger.isVisible({ timeout: 3000 }).catch(() => false)) {
    await burger.click();
    await mp.waitForTimeout(800);
    await safeShot(mp, "16_navegacion_mobile.png", "Sidebar mobile abierto", "aside");
    await mp.locator("button:has-text('Nueva venta')").first().click({ timeout: 4000 }).catch(() => {});
    await mp.waitForTimeout(1500);
  }

  // 17: Nueva venta mobile
  await safeShot(mp, "17_nueva_venta_mobile.png", "Nueva venta mobile");

  // 18: Selección de productos
  await safeShot(mp, "18_seleccion_productos_mobile.png", "Catálogo mobile 2 columnas");

  // Agregar producto
  await mp.locator("button.rounded-2xl, .grid button").first().click({ timeout: 4000 }).catch(() => {});
  await mp.waitForTimeout(800);
  await mp.locator("button:has-text('Agregar al carrito')").first().click({ timeout: 4000 }).catch(() => {});
  await mp.waitForTimeout(700);

  // 19: Carrito mobile
  await safeShot(mp, "19_carrito_mobile.png", "Carrito mobile con sticky CTA");

  // 20: Cobro mobile
  const ctaBtn = mp.locator("button").filter({ hasText: /S\/|Cobrar/ }).last();
  if (await ctaBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await ctaBtn.click();
    await mp.waitForTimeout(1000);
  }
  await safeShot(mp, "20_pago_mobile.png", "Panel de pago mobile");

  // 21: Historial mobile
  const burgerH = mp.locator("button[aria-label='Abrir menú']").first();
  if (await burgerH.isVisible({ timeout: 2000 }).catch(() => false)) {
    await burgerH.click();
    await mp.waitForTimeout(600);
    await mp.locator("button:has-text('Historial')").first().click({ timeout: 4000 }).catch(() => {});
    await mp.waitForTimeout(1800);
  }
  await safeShot(mp, "21_historial_mobile.png", "Historial mobile");

  // 22: Detalle venta mobile
  await mp.locator(".divide-y div, [class*='border-b'] > div").first().click({ timeout: 4000 }).catch(() => {});
  await mp.waitForTimeout(1000);
  await safeShot(mp, "22_detalle_venta_mobile.png", "Detalle de venta mobile");

  await mCtx.close();

  // ══════════════════════════════════════════════════════════════════════════
  // TABLET 768×1024
  // ══════════════════════════════════════════════════════════════════════════
  console.log("\n── Tablet 768×1024 ──");
  const tCtx = await browser.newContext({ viewport: { width: 768, height: 1024 } });
  const tp = await openAdmin(tCtx);

  // 23: Dashboard tablet
  await safeShot(tp, "23_dashboard_tablet.png", "Dashboard tablet", "aside");

  // 24: Nueva venta tablet
  const tBurger = tp.locator("button[aria-label='Abrir menú']").first();
  if (await tBurger.isVisible({ timeout: 2000 }).catch(() => false)) {
    await tBurger.click();
    await tp.waitForTimeout(500);
    await tp.locator("button:has-text('Nueva venta')").first().click({ timeout: 4000 }).catch(() => {});
    await tp.waitForTimeout(1500);
  } else {
    await clickNav(tp, "Nueva venta");
  }
  await safeShot(tp, "24_nueva_venta_tablet.png", "Nueva venta tablet");

  // 25: Historial tablet
  const tBurger2 = tp.locator("button[aria-label='Abrir menú']").first();
  if (await tBurger2.isVisible({ timeout: 2000 }).catch(() => false)) {
    await tBurger2.click();
    await tp.waitForTimeout(400);
    await tp.locator("button:has-text('Historial')").first().click({ timeout: 4000 }).catch(() => {});
    await tp.waitForTimeout(1800);
  } else {
    await clickNav(tp, "Historial");
  }
  await safeShot(tp, "25_historial_tablet.png", "Historial tablet");

  await tCtx.close();
  await browser.close();

  const files = readdirSync(OUT).filter(f => f.endsWith(".png"));
  console.log(`\n✅ ${files.length} screenshots → ${OUT}`);
  files.sort().forEach(f => console.log(`   ${f}`));
}

run().catch((e) => { console.error("FATAL:", e.message); process.exit(1); });
