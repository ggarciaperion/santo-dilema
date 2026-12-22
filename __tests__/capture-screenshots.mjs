/**
 * Playwright screenshots — Fase 1A Cierre Financiero
 * Usage: node __tests__/capture-screenshots.mjs
 */

import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

const BASE = "http://localhost:3030";
const OUT = path.join(process.cwd(), "__tests__/screenshots-cierre");

// Get a valid admin_token_v2 by calling the login API
async function getAdminToken() {
  const res = await fetch(`${BASE}/api/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "DevLocal2026" }),
  });
  const data = await res.json();
  if (!data.token) throw new Error("Auth failed: " + JSON.stringify(data));
  return data.token;
}

// Set token in localStorage then navigate to admin
async function setupAdmin(ctx, adminToken) {
  const page = await ctx.newPage();
  // Navigate to any page first so localStorage is accessible for this origin
  await page.goto(`${BASE}/admin/login`, { waitUntil: "domcontentloaded" });
  // Inject token so admin/page.tsx accepts it
  await page.evaluate((token) => {
    localStorage.setItem("admin_token_v2", token);
  }, adminToken);
  // Now navigate to admin — should auto-authenticate
  await page.goto(`${BASE}/admin`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(3000);
  return page;
}

async function run() {
  if (!existsSync(OUT)) await mkdir(OUT, { recursive: true });

  const adminToken = await getAdminToken();
  console.log("Token obtained:", adminToken.slice(0, 20) + "...");

  const browser = await chromium.launch({ headless: true });

  // ── DESKTOP 1440x900 ─────────────────────────────────────────────────────
  const dCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const dp = await setupAdmin(dCtx, adminToken);

  // 01: Dashboard general
  await dp.screenshot({ path: `${OUT}/01_admin_dashboard_desktop.png` });
  console.log("✓ 01 dashboard desktop");

  // Click Nueva venta sidebar button
  const ventaBtn = dp.locator("nav button").filter({ hasText: "Nueva venta" }).first();
  if (await ventaBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await ventaBtn.click();
    await dp.waitForTimeout(1500);
  }

  // 02: Catálogo POS desktop
  await dp.screenshot({ path: `${OUT}/02_venta_rapida_catalog_desktop.png` });
  console.log("✓ 02 catálogo desktop");

  // Click first product card
  const firstProduct = dp.locator(".grid button.rounded-2xl").first();
  if (await firstProduct.isVisible({ timeout: 3000 }).catch(() => false)) {
    await firstProduct.click();
    await dp.waitForTimeout(800);
  }
  // 03: Modal agregar producto
  await dp.screenshot({ path: `${OUT}/03_add_item_modal.png` });
  console.log("✓ 03 modal");

  // Confirm add
  await dp.locator("button:has-text('Agregar al carrito')").first().click({ timeout: 5000 }).catch(() => {});
  await dp.waitForTimeout(500);

  // Fill client name
  await dp.locator("input[placeholder*='Nombre del cliente']").first().fill("Juan Pérez").catch(() => {});
  await dp.locator("input[placeholder*='Teléfono']").first().fill("987654321").catch(() => {});

  // 04: Carrito con producto
  await dp.screenshot({ path: `${OUT}/04_venta_con_carrito.png` });
  console.log("✓ 04 carrito");

  // Select delivery alrededores
  await dp.locator("button:has-text('Alrededores')").first().click({ timeout: 5000 }).catch(() => {});
  await dp.waitForTimeout(300);

  // 05: Delivery alrededores
  await dp.screenshot({ path: `${OUT}/05_venta_delivery.png` });
  console.log("✓ 05 delivery");

  // Click Cobrar
  await dp.locator("button:has-text('Cobrar S/')").first().click({ timeout: 10000 }).catch(() => {});
  await dp.waitForTimeout(2500);

  // 06: Panel de pago
  await dp.screenshot({ path: `${OUT}/06_payment_panel.png` });
  console.log("✓ 06 payment panel");

  // Switch to efectivo
  await dp.locator("button:has-text('Efectivo')").first().click({ timeout: 5000 }).catch(() => {});
  await dp.waitForTimeout(300);
  const amtInput = dp.locator("input[type='number']").first();
  if (await amtInput.isVisible({ timeout: 2000 }).catch(() => false)) {
    await amtInput.fill("20");
    await dp.waitForTimeout(300);
  }

  // 07: Efectivo con monto billete (vuelto visible)
  await dp.screenshot({ path: `${OUT}/07_payment_efectivo_vuelto.png` });
  console.log("✓ 07 efectivo vuelto");

  // Confirm payment
  await dp.locator("button:has-text('Confirmar pago')").first().click({ timeout: 10000 }).catch(() => {});
  await dp.waitForTimeout(3500);

  // 08: Venta completada
  await dp.screenshot({ path: `${OUT}/08_venta_completada.png` });
  console.log("✓ 08 venta completada");

  // Generar boleta
  await dp.locator("button:has-text('Generar boleta')").first().click({ timeout: 10000 }).catch(() => {});
  await dp.waitForTimeout(3000);

  // 09: Comprobante simulado
  await dp.screenshot({ path: `${OUT}/09_comprobante_simulado.png` });
  console.log("✓ 09 comprobante");

  // Ver historial
  await dp.locator("button:has-text('Ver historial')").first().click({ timeout: 5000 }).catch(() => {});
  await dp.waitForTimeout(2000);

  // 10: Historial desktop
  await dp.screenshot({ path: `${OUT}/10_historial_desktop.png` });
  console.log("✓ 10 historial desktop");

  // Click on a venta for detail
  await dp.locator(".divide-y div").first().click({ timeout: 5000 }).catch(() => {});
  await dp.waitForTimeout(1000);

  // 11: Historial detalle
  await dp.screenshot({ path: `${OUT}/11_historial_detalle.png` });
  console.log("✓ 11 historial detalle");

  await dCtx.close();

  // ── MOBILE 390x844 ────────────────────────────────────────────────────────
  const mCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mp = await setupAdmin(mCtx, adminToken);

  // 12: Mobile dashboard (hamburger visible, no sidebar)
  await mp.screenshot({ path: `${OUT}/12_admin_mobile_dashboard.png` });
  console.log("✓ 12 mobile dashboard");

  // Open hamburger
  const burger = mp.locator("button[aria-label='Abrir menú']").first();
  if (await burger.isVisible({ timeout: 3000 }).catch(() => false)) {
    await burger.click();
    await mp.waitForTimeout(700);
    // 13: Sidebar open mobile
    await mp.screenshot({ path: `${OUT}/13_sidebar_mobile_open.png` });
    console.log("✓ 13 sidebar mobile open");

    // Click Nueva venta
    await mp.locator("button:has-text('Nueva venta')").first().click({ timeout: 5000 }).catch(() => {});
    await mp.waitForTimeout(1200);
  }

  // 14: Catálogo POS mobile (full width, 2 columns)
  await mp.screenshot({ path: `${OUT}/14_venta_rapida_mobile.png` });
  console.log("✓ 14 catálogo mobile");

  // Add a product
  await mp.locator("button.rounded-2xl").first().click({ timeout: 5000 }).catch(() => {});
  await mp.waitForTimeout(700);
  await mp.locator("button:has-text('Agregar al carrito')").first().click({ timeout: 5000 }).catch(() => {});
  await mp.waitForTimeout(500);

  // 15: Mobile with sticky bottom CTA bar
  await mp.screenshot({ path: `${OUT}/15_mobile_sticky_cta.png` });
  console.log("✓ 15 mobile sticky CTA");

  // Open cart drawer by clicking the bottom CTA
  const ctaBtn = mp.locator("button").filter({ hasText: /S\// }).last();
  if (await ctaBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await ctaBtn.click();
    await mp.waitForTimeout(800);
  }

  // 16: Cart drawer mobile (shows client form + cart)
  await mp.screenshot({ path: `${OUT}/16_mobile_cart_drawer.png` });
  console.log("✓ 16 mobile cart drawer");

  await mCtx.close();

  // ── 768x1024 tablet ───────────────────────────────────────────────────────
  const tCtx = await browser.newContext({ viewport: { width: 768, height: 1024 } });
  const tp = await setupAdmin(tCtx, adminToken);
  const tBurger = tp.locator("button[aria-label='Abrir menú']").first();
  if (await tBurger.isVisible({ timeout: 3000 }).catch(() => false)) {
    await tBurger.click();
    await tp.waitForTimeout(500);
    await tp.locator("button:has-text('Nueva venta')").first().click({ timeout: 5000 }).catch(() => {});
    await tp.waitForTimeout(1000);
  }
  await tp.screenshot({ path: `${OUT}/17_venta_tablet_768.png` });
  console.log("✓ 17 tablet 768px");
  await tCtx.close();

  await browser.close();

  const count = (await import("node:fs")).readdirSync(OUT).length;
  console.log(`\n✅ ${count} screenshots → ${OUT}`);
}

run().catch((e) => { console.error(e.message); process.exit(1); });
