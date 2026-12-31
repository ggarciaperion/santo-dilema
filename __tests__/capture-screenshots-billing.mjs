/**
 * capture-screenshots-billing.mjs
 *
 * P1.4: Playwright screenshots with proper wait conditions.
 * Waits for actual component content to load (not splash/loading screens).
 *
 * Usage: node __tests__/capture-screenshots-billing.mjs
 * Requires: dev server running on http://localhost:3000
 *           ADMIN_USERNAME + ADMIN_PASSWORD in .env.local
 */

import { chromium } from "playwright";
import { existsSync, mkdirSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const BASE_URL   = process.env.BASE_URL || "http://localhost:3000";
const OUT_DIR    = join(__dirname, "screenshots-billing");

if (!existsSync(OUT_DIR)) mkdirSync(OUT_DIR, { recursive: true });

const VIEWPORTS = [
  { name: "desktop", width: 1280, height: 800 },
  { name: "mobile",  width: 390,  height: 844 },
];

// Admin auth helper
async function adminLogin(page) {
  const username = process.env.ADMIN_USERNAME || "admin";
  const password = process.env.ADMIN_PASSWORD || "DevLocal2026";

  await page.goto(`${BASE_URL}/admin`, { waitUntil: "domcontentloaded" });

  // Wait for login form or already authenticated
  const isLogin = await page.locator('input[type="password"]').isVisible().catch(() => false);
  if (isLogin) {
    await page.fill('input[name="username"], input[type="text"]', username);
    await page.fill('input[name="password"], input[type="password"]', password);
    await page.click('button[type="submit"]');
    await page.waitForURL("**/admin**", { timeout: 10000 });
  }
}

// Wait until a selector is visible and not in a "loading" state
async function waitForContent(page, selector, { timeout = 15000 } = {}) {
  await page.waitForSelector(selector, { state: "visible", timeout });
  // Extra: ensure no loading spinner overlays
  try {
    await page.waitForFunction(
      () => !document.querySelector('[data-loading="true"]') &&
            !document.querySelector(".animate-spin"),
      { timeout: 3000 }
    );
  } catch { /* spinner may not exist — that's fine */ }
}

async function capture(page, name, { viewport, action } = {}) {
  if (action) await action(page);
  const path = join(OUT_DIR, `${name}-${viewport.name}.png`);
  await page.screenshot({ path, fullPage: false });
  console.log(`📸 ${path}`);
  return path;
}

async function run() {
  const browser = await chromium.launch({ headless: true });
  const screenshots = [];
  const errors = [];

  for (const vp of VIEWPORTS) {
    const ctx  = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await ctx.newPage();

    // ── 1. Checkout con carrito cargado ────────────────────────────────────
    try {
      await page.goto(`${BASE_URL}/checkout`, { waitUntil: "domcontentloaded" });
      // Wait for cart items or empty cart message
      await waitForContent(page, 'main, [data-testid="cart"], h1, .checkout');
      screenshots.push(await capture(page, "01-checkout-carrito", { viewport: vp }));
    } catch (e) { errors.push({ name: "01-checkout-carrito", vp: vp.name, error: e.message }); }

    // ── 2. Selector de boleta simple ────────────────────────────────────────
    try {
      await page.goto(`${BASE_URL}/checkout`, { waitUntil: "domcontentloaded" });
      // Look for billing chooser — the BillingChooser component
      await waitForContent(page, "form, main");
      // Try to find and click billing section
      const billingSection = page.locator('text=/boleta|comprobante|factura/i').first();
      if (await billingSection.isVisible({ timeout: 3000 }).catch(() => false)) {
        await billingSection.click().catch(() => {});
      }
      screenshots.push(await capture(page, "02-boleta-simple", { viewport: vp }));
    } catch (e) { errors.push({ name: "02-boleta-simple", vp: vp.name, error: e.message }); }

    // ── 3. Admin — tarjeta de pedido ───────────────────────────────────────
    try {
      await adminLogin(page);
      await page.goto(`${BASE_URL}/admin`, { waitUntil: "domcontentloaded" });
      // Wait for admin content — look for tab navigation or order list
      await waitForContent(page, 'nav, [role="tablist"], h1, .admin-container', { timeout: 10000 });
      screenshots.push(await capture(page, "03-admin-panel", { viewport: vp }));
    } catch (e) { errors.push({ name: "03-admin-panel", vp: vp.name, error: e.message }); }

    // ── 4. Admin — tab Finanzas (Caja) ─────────────────────────────────────
    try {
      await page.goto(`${BASE_URL}/admin`, { waitUntil: "domcontentloaded" });
      await waitForContent(page, 'nav, [role="tablist"]', { timeout: 8000 });
      // Click Finanzas tab
      const finanzasTab = page.locator('button, [role="tab"]').filter({ hasText: /finanz|caja/i }).first();
      if (await finanzasTab.isVisible({ timeout: 3000 }).catch(() => false)) {
        // On mobile the sidebar may push the button out of the visible viewport — use force click
        await finanzasTab.scrollIntoViewIfNeeded().catch(() => {});
        await finanzasTab.click({ force: true });
        await page.waitForTimeout(1000);
      }
      screenshots.push(await capture(page, "04-admin-finanzas", { viewport: vp }));
    } catch (e) { errors.push({ name: "04-admin-finanzas", vp: vp.name, error: e.message }); }

    // ── 5. Admin — panel con comprobantes / billing resumen ─────────────────
    try {
      await page.goto(`${BASE_URL}/admin`, { waitUntil: "domcontentloaded" });
      await waitForContent(page, "main, .admin-container", { timeout: 8000 });
      // Look for billing-related content
      const billingText = page.locator('text=/comprobante|factura|boleta/i').first();
      if (await billingText.isVisible({ timeout: 5000 }).catch(() => false)) {
        await billingText.scrollIntoViewIfNeeded().catch(() => {});
      }
      screenshots.push(await capture(page, "05-admin-billing", { viewport: vp }));
    } catch (e) { errors.push({ name: "05-admin-billing", vp: vp.name, error: e.message }); }

    await ctx.close();
  }

  await browser.close();

  // ── Manifest ────────────────────────────────────────────────────────────
  const manifest = {
    generatedAt: new Date().toISOString(),
    baseUrl:     BASE_URL,
    screenshots: screenshots.map(p => p.replace(join(__dirname, "..") + "/", "")),
    errors:      errors.length > 0 ? errors : undefined,
  };
  const { writeFileSync } = await import("fs");
  writeFileSync(join(OUT_DIR, "manifest.json"), JSON.stringify(manifest, null, 2));
  console.log(`\n✅ ${screenshots.length} capturas guardadas en ${OUT_DIR}`);
  if (errors.length > 0) {
    console.warn(`⚠️  ${errors.length} errores:`);
    errors.forEach(e => console.warn(`   - ${e.name} (${e.vp}): ${e.error}`));
  }
}

run().catch(err => {
  console.error("❌ Error en capturas:", err.message);
  process.exit(1);
});
