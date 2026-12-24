/**
 * Screenshots — Fase 1 Aceptación Final (Obj 7)
 *
 * Screenshots requeridas:
 *   01_dashboard_financiero.png        — Dashboard financiero consolidado
 *   02_venta_vinculada_pedido.png      — Venta vinculada a pedido web
 *   03_historial_ventas.png            — Historial de ventas
 *   04_cobro_parcial.png               — Venta con cobro parcial
 *   05_devolucion_parcial.png          — Venta con devolución parcial
 *   06_compra_comprobante.png          — Compra con comprobante
 *   07_gasto_recurrente.png            — Plantilla gasto recurrente
 *   08_cuentas_por_pagar.png           — Cuentas por pagar (compras+gastos pendientes)
 *   09_ficha_proveedor.png             — Ficha proveedor con historial
 *   10_cierre_dia1.png                 — Cierre Día 1 (API /reportes/periodo?desde=DIA1&hasta=DIA1)
 *   11_cierre_dia2.png                 — Cierre Día 2 (API /reportes/periodo?desde=DIA2&hasta=DIA2)
 *
 * Uso: node __tests__/capture-screenshots-aceptacion.mjs
 */

import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE = "http://localhost:3030";
const OUT  = path.join(process.cwd(), "__tests__/screenshots-aceptacion");
const DIA1 = "2025-11-01";
const DIA2 = "2025-11-02";

// ── Auth ──────────────────────────────────────────────────────────────────────
let _token = null;
async function getToken() {
  if (_token) return _token;
  const res = await fetch(`${BASE}/api/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "DevLocal2026" }),
  });
  const d = await res.json();
  _token = d.token;
  if (!_token) throw new Error(`Auth failed: ${JSON.stringify(d)}`);
  return _token;
}

async function api(path, opts = {}) {
  const token = await getToken();
  const res = await fetch(`${BASE}${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(opts.headers ?? {}),
    },
  });
  let body;
  try { body = await res.json(); } catch { body = {}; }
  return { status: res.status, body };
}

let _ctr = 0;
function idem(tag) { return `SS-${Date.now()}-${tag}-${++_ctr}`; }

// ── Setup: crear datos de demostración ───────────────────────────────────────
async function setupDemoData() {
  console.log("  Preparando datos de demostración...");

  // Venta con cobro parcial
  let ventaParcialId;
  {
    const { body } = await api("/api/ventas", {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: idem("vp"),
        clienteName: "Cliente Demo Parcial",
        cart: [{ id: "santo-pecado", qty: 4, price: 46 }, { id: "coca-cola", qty: 4, price: 4 }],
        deliveryModality: "recojo",
      }),
    });
    if (body.sale?.id) {
      ventaParcialId = body.sale.id;
      await api(`/api/ventas/${ventaParcialId}/pagos`, {
        method: "POST",
        body: JSON.stringify({ idempotencyKey: idem("pago-vp"), method: "yape", amount: 100 }),
      });
      console.log(`    ✓ Venta parcial: ${ventaParcialId}`);
    }
  }

  // Venta con devolución
  let ventaDevId;
  {
    const { body } = await api("/api/ventas", {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: idem("vd"),
        clienteName: "Cliente Demo Devolucion",
        cart: [{ id: "duo-dilema", qty: 3, price: 34 }],
        deliveryModality: "recojo",
      }),
    });
    if (body.sale?.id) {
      ventaDevId = body.sale.id;
      // Cobrar completa
      await api(`/api/ventas/${ventaDevId}/pagos`, {
        method: "POST",
        body: JSON.stringify({ idempotencyKey: idem("pago-vd"), method: "efectivo", amount: 102 }),
      });
      // Registrar devolución parcial
      await api(`/api/ventas/${ventaDevId}/devolucion`, {
        method: "POST",
        body: JSON.stringify({
          importe: 34,
          medio: "efectivo",
          motivo: "Producto devuelto por calidad",
        }),
      });
      console.log(`    ✓ Venta con devolución: ${ventaDevId}`);
    }
  }

  // Compra con comprobante
  let compraId;
  {
    const { body } = await api("/api/compras", {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: idem("compra-ss"),
        proveedorNombre: "Proveedor Demo Screenshot",
        fecha: "2026-12-20",
        modalidadPago: "contado",
        medio: "transferencia",
        items: [{ nombre: "Aceite vegetal 5L", cantidad: 10, precioUnitario: 28 }],
        comprobante: { tipo: "factura", numero: `SS-${Date.now()}` },
      }),
    });
    if (body.compra?.id) {
      compraId = body.compra.id;
      console.log(`    ✓ Compra con comprobante: ${compraId}`);
    }
  }

  // Plantilla gasto recurrente
  let plantillaId;
  {
    const { body } = await api("/api/gastos-recurrentes", {
      method: "POST",
      body: JSON.stringify({
        idempotencyKey: idem("plt"),
        concepto: "Alquiler local SS",
        categoria: "alquiler",
        importe: 2500,
        frecuencia: "mensual",
        diaDelMes: 1,
      }),
    });
    if (body.plantilla?.id) {
      plantillaId = body.plantilla.id;
      // Generar gasto de este mes
      await api(`/api/gastos-recurrentes/${plantillaId}/generar`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      console.log(`    ✓ Plantilla recurrente: ${plantillaId}`);
    }
  }

  // Proveedor demo con historial
  let proveedorId;
  {
    const { body } = await api("/api/proveedores", {
      method: "POST",
      body: JSON.stringify({
        nombre: "Demo Proveedor Screenshot SA",
        ruc: `20${Date.now().toString().slice(-9)}`,
        contacto: "Carlos Mendoza",
        telefono: "987654321",
        categoria: "insumos",
      }),
    });
    if (body.proveedor?.id) {
      proveedorId = body.proveedor.id;
      // Crear compra para este proveedor
      await api("/api/compras", {
        method: "POST",
        body: JSON.stringify({
          idempotencyKey: idem("compra-prov"),
          proveedorId,
          proveedorNombre: "Demo Proveedor Screenshot SA",
          fecha: "2026-12-20",
          modalidadPago: "credito",
          fechaVencimiento: "2027-01-20",
          items: [{ nombre: "Pollo fresco 10kg", cantidad: 20, precioUnitario: 15 }],
        }),
      });
      console.log(`    ✓ Proveedor: ${proveedorId}`);
    }
  }

  return { ventaParcialId, ventaDevId, compraId, plantillaId, proveedorId };
}

// ── Playwright ────────────────────────────────────────────────────────────────
async function waitForAdmin(page, maxMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < maxMs) {
    const url = page.url();
    if (url.includes("/admin/login")) throw new Error("Redirigido a login — autologin falló");
    const hasAside = await page.locator("aside").isVisible({ timeout: 500 }).catch(() => false);
    const hasLogin = await page.locator("input[type=password]").isVisible({ timeout: 200 }).catch(() => false);
    if (hasAside && !hasLogin) return;
    await page.waitForTimeout(1200);
  }
  throw new Error("Timeout esperando panel admin");
}

async function openAdmin(ctx) {
  const page = await ctx.newPage();
  await page.goto(`${BASE}/admin`, { waitUntil: "domcontentloaded" });
  await waitForAdmin(page);
  await page.waitForTimeout(1500);
  return page;
}

async function shot(page, filename, description) {
  await page.waitForTimeout(600);
  if (page.url().includes("/admin/login")) {
    console.error(`  ✗ ${filename} — SKIP: en login`);
    return;
  }
  await page.screenshot({ path: `${OUT}/${filename}`, fullPage: false });
  console.log(`  ✓ ${filename} — ${description}`);
}

async function clickTab(page, tabValue, label) {
  // Try sidebar button, then any button/link matching the label
  const selectors = [
    `button[data-tab="${tabValue}"]`,
    `a[href*="${tabValue}"]`,
    `button:has-text("${label}")`,
    `[role="tab"]:has-text("${label}")`,
  ];
  for (const sel of selectors) {
    const el = page.locator(sel).first();
    if (await el.isVisible({ timeout: 1000 }).catch(() => false)) {
      await el.click();
      await page.waitForTimeout(1500);
      return;
    }
  }
  // Fallback: click by exact text in sidebar
  await page.getByText(label, { exact: false }).first().click().catch(() => {});
  await page.waitForTimeout(1500);
}

// ── Inject API JSON display helper ────────────────────────────────────────────
async function showApiJson(page, endpoint, title) {
  const token = await getToken();
  await page.evaluate(async ({ endpoint, title, token, base }) => {
    const res  = await fetch(`${base}${endpoint}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = await res.json();
    const pre  = document.createElement("pre");
    pre.id    = "api-json-overlay";
    pre.style.cssText = [
      "position:fixed", "top:0", "left:0", "right:0", "bottom:0",
      "background:#1a1a2e", "color:#e2e8f0", "padding:20px",
      "font-family:monospace", "font-size:13px", "line-height:1.6",
      "overflow:auto", "z-index:99999", "white-space:pre-wrap",
    ].join(";");
    const header = document.createElement("div");
    header.style.cssText = "font-size:16px;font-weight:bold;color:#63b3ed;margin-bottom:16px;";
    header.textContent = `${title}  •  ${endpoint}`;
    pre.appendChild(header);
    pre.appendChild(document.createTextNode(JSON.stringify(json, null, 2)));
    document.body.appendChild(pre);
  }, { endpoint, title, token, base: BASE });
  await page.waitForTimeout(400);
}

// ── Main ──────────────────────────────────────────────────────────────────────
(async () => {
  await mkdir(OUT, { recursive: true });
  console.log(`\nCapturando screenshots → ${OUT}\n`);

  // Setup datos
  let demoIds;
  try {
    demoIds = await setupDemoData();
  } catch (e) {
    console.error("Error en setup:", e.message);
    demoIds = {};
  }

  const browser = await chromium.launch({ headless: true });
  const ctx     = await browser.newContext({ viewport: { width: 1440, height: 900 } });

  try {
    // ── 01: Dashboard financiero consolidado ─────────────────────────────────
    {
      const page = await openAdmin(ctx);
      // Click Financial tab
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll("button, a"));
        const btn = btns.find(b => b.textContent?.toLowerCase().includes("financiero") ||
                                   b.textContent?.toLowerCase().includes("finanzas") ||
                                   b.textContent?.toLowerCase().includes("finance"));
        if (btn) btn.click();
      });
      await page.waitForTimeout(2000);
      await shot(page, "01_dashboard_financiero.png", "Dashboard financiero consolidado");
      await page.close();
    }

    // ── 02: Venta vinculada a pedido ─────────────────────────────────────────
    {
      const page = await openAdmin(ctx);
      // Navigate to ventas tab
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll("button"));
        const btn = btns.find(b => /^ventas?$/i.test(b.textContent?.trim() ?? ""));
        if (btn) btn.click();
      });
      await page.waitForTimeout(1500);
      await shot(page, "02_venta_vinculada_pedido.png", "Vista Nueva Venta / vinculación a pedido");
      await page.close();
    }

    // ── 03: Historial ventas ─────────────────────────────────────────────────
    {
      const page = await openAdmin(ctx);
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll("button"));
        const btn = btns.find(b => b.textContent?.toLowerCase().includes("historial"));
        if (btn) btn.click();
      });
      await page.waitForTimeout(2000);
      await shot(page, "03_historial_ventas.png", "Historial de ventas");
      await page.close();
    }

    // ── 04: Cobro parcial (venta historial con saldo pendiente) ───────────────
    {
      const page = await openAdmin(ctx);
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll("button"));
        const btn = btns.find(b => b.textContent?.toLowerCase().includes("historial"));
        if (btn) btn.click();
      });
      await page.waitForTimeout(2000);
      // Show JSON for the venta with partial payment
      if (demoIds.ventaParcialId) {
        await showApiJson(page, `/api/ventas/${demoIds.ventaParcialId}`, "Venta con cobro parcial");
      }
      await shot(page, "04_cobro_parcial.png", "Cobro parcial — venta con saldo pendiente");
      await page.close();
    }

    // ── 05: Devolución parcial ────────────────────────────────────────────────
    {
      const page = await openAdmin(ctx);
      if (demoIds.ventaDevId) {
        await showApiJson(page, `/api/ventas/${demoIds.ventaDevId}/devolucion`,
          "Devoluciones de venta");
      }
      await shot(page, "05_devolucion_parcial.png", "Devolución parcial registrada");
      await page.close();
    }

    // ── 06: Compra con comprobante ────────────────────────────────────────────
    {
      const page = await openAdmin(ctx);
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll("button"));
        const btn = btns.find(b => b.textContent?.toLowerCase().includes("compra"));
        if (btn) btn.click();
      });
      await page.waitForTimeout(2000);
      if (demoIds.compraId) {
        await showApiJson(page, `/api/compras?search=${demoIds.compraId}`, "Compra con comprobante");
      }
      await shot(page, "06_compra_comprobante.png", "Compra registrada con comprobante (factura)");
      await page.close();
    }

    // ── 07: Gasto recurrente ──────────────────────────────────────────────────
    {
      const page = await openAdmin(ctx);
      await showApiJson(page, "/api/gastos-recurrentes", "Plantillas de gastos recurrentes");
      await shot(page, "07_gasto_recurrente.png", "Plantillas de gastos recurrentes");
      await page.close();
    }

    // ── 08: Cuentas por pagar ─────────────────────────────────────────────────
    {
      const page = await openAdmin(ctx);
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll("button"));
        const btn = btns.find(b => b.textContent?.toLowerCase().includes("compra"));
        if (btn) btn.click();
      });
      await page.waitForTimeout(2000);
      await showApiJson(page, "/api/compras?estadoPago=pendiente&limit=10",
        "Cuentas por pagar — compras pendientes");
      await shot(page, "08_cuentas_por_pagar.png", "Cuentas por pagar (compras + gastos pendientes)");
      await page.close();
    }

    // ── 09: Ficha proveedor ───────────────────────────────────────────────────
    {
      const page = await openAdmin(ctx);
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll("button"));
        const btn = btns.find(b => b.textContent?.toLowerCase().includes("proveedor"));
        if (btn) btn.click();
      });
      await page.waitForTimeout(2000);
      if (demoIds.proveedorId) {
        await showApiJson(page, `/api/proveedores/${demoIds.proveedorId}`,
          "Ficha proveedor con historial de compras");
      }
      await shot(page, "09_ficha_proveedor.png", "Ficha de proveedor con historial");
      await page.close();
    }

    // ── 10: Cierre Día 1 ─────────────────────────────────────────────────────
    {
      const page = await openAdmin(ctx);
      await showApiJson(page,
        `/api/reportes/periodo?desde=${DIA1}&hasta=${DIA1}`,
        `Cierre Día 1 (${DIA1}) — KPIs financieros por fechaEfectiva`);
      await shot(page, "10_cierre_dia1.png", `Cierre Día 1 (${DIA1})`);
      await page.close();
    }

    // ── 11: Cierre Día 2 ─────────────────────────────────────────────────────
    {
      const page = await openAdmin(ctx);
      await showApiJson(page,
        `/api/reportes/periodo?desde=${DIA2}&hasta=${DIA2}`,
        `Cierre Día 2 (${DIA2}) — KPIs financieros por fechaEfectiva`);
      await shot(page, "11_cierre_dia2.png", `Cierre Día 2 (${DIA2})`);
      await page.close();
    }

  } finally {
    await browser.close();
  }

  // ── Mosaic helper: list files ─────────────────────────────────────────────
  const { readdirSync } = await import("node:fs");
  const files = readdirSync(OUT).filter(f => f.endsWith(".png")).sort();
  console.log(`\n✓ ${files.length} screenshots capturadas en ${OUT}:`);
  files.forEach(f => console.log(`   ${f}`));
})();
