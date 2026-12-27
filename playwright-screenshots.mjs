import { chromium } from "playwright";
import { writeFileSync, mkdirSync } from "fs";
import { join } from "path";
import { execSync } from "child_process";

const BASE = "http://localhost:3000";
const OUT = "/private/tmp/claude-501/s/006812514943/scratchpad/screenshots";
mkdirSync(OUT, { recursive: true });

// Get token via curl (outside browser context)
const tokenJson = execSync(`curl -s ${BASE}/api/dev-autologin`).toString();
const { token } = JSON.parse(tokenJson);
if (!token) throw new Error("No token from autologin");
console.log("✓ Got dev token");

async function takeScreenshots() {
  const browser = await chromium.launch({ headless: true });

  // Helper: create authed context with pre-set localStorage
  async function newAuthedPage(width = 1280, height = 900) {
    const ctx = await browser.newContext({ viewport: { width, height } });
    // Navigate once to set origin, then set localStorage
    const pg = await ctx.newPage();
    await pg.goto(BASE + "/", { waitUntil: "domcontentloaded" });
    await pg.evaluate((t) => localStorage.setItem("admin_token_v2", t), token);
    return pg;
  }

  // 1. Admin panel — Inicio
  const page = await newAuthedPage();
  await page.goto(BASE + "/admin", { waitUntil: "networkidle" });
  await page.waitForTimeout(2000);
  await page.screenshot({ path: join(OUT, "01-admin-inicio.png") });
  console.log("✓ Admin inicio");

  // 2. Find and click Finanzas tab
  const tabs = ["Finanzas", "Ventas", "Pedidos"];
  for (let i = 0; i < tabs.length; i++) {
    const btn = page.locator(`text=${tabs[i]}`).first();
    if (await btn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await btn.click();
      await page.waitForTimeout(1500);
      await page.screenshot({ path: join(OUT, `0${i+2}-admin-${tabs[i].toLowerCase()}.png`) });
      console.log(`✓ Admin ${tabs[i]}`);
    }
  }

  // 5. Nubefact diagnostics
  const diagRes = await page.evaluate(async (t) => {
    const r = await fetch("/api/admin/nubefact-demo-estado", {
      headers: { Authorization: "Bearer " + t }
    });
    return { status: r.status, data: await r.json() };
  }, token);
  console.log("✓ Nubefact diagnóstico status:", diagRes.status);
  writeFileSync(join(OUT, "nubefact-estado.json"), JSON.stringify(diagRes, null, 2));

  // 6. Mobile view
  const mobile = await newAuthedPage(390, 844);
  await mobile.goto(BASE + "/admin", { waitUntil: "networkidle" });
  await mobile.waitForTimeout(2000);
  await mobile.screenshot({ path: join(OUT, "05-mobile-admin.png") });
  console.log("✓ Admin mobile");

  // 7. Homepage
  const homePage = await newAuthedPage();
  await homePage.goto(BASE, { waitUntil: "networkidle" });
  await homePage.waitForTimeout(2000);
  await homePage.screenshot({ path: join(OUT, "06-homepage.png") });
  console.log("✓ Homepage");

  await browser.close();
  console.log("\n✓ Screenshots saved to:", OUT);
}

takeScreenshots().catch(e => { console.error(e); process.exit(1); });
