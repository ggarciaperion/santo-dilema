// GET /api/facturacion — comprobantes resumen + lista para FacturacionAdmin
//
// Query params:
//   desde, hasta  — YYYY-MM-DD
//   estado        — pendiente|emitido|simulado|baja|rechazado
//   tipo          — boleta|factura|nota-credito
//   page, limit
//
// Also returns:
//   resumen: { porTipo, porEstado, totalEmitidos, totalMonto }
//   pendientes: ventas pagadas (paymentState=pagado) sin comprobante activo
//   config: { mode, taxConfig }

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";
import { getBillingMode } from "@/lib/billing-service";
import { getCurrentTaxConfig, TAX_CONFIG } from "@/lib/sales-types";

// Preflight — verifica todos los requisitos antes de activar BILLING_MODE=production
function buildPreflight(mode: string) {
  const taxCfg = getCurrentTaxConfig();
  const checks: Array<{ key: string; label: string; ok: boolean; detail: string }> = [];

  // 1. Modo configurado
  checks.push({ key: "billing_mode", label: "BILLING_MODE", ok: mode !== "mock",
    detail: mode === "mock" ? "Configurar BILLING_MODE=demo o production en Vercel" : `Activo: ${mode}` });

  // 2. Credenciales Nubefact producción
  const hasUrl   = !!process.env.NUBEFACT_PROD_URL;
  const hasToken = !!process.env.NUBEFACT_PROD_TOKEN;
  const hasRuc   = !!process.env.NUBEFACT_PROD_RUC;
  checks.push({ key: "prod_url",   label: "NUBEFACT_PROD_URL",   ok: hasUrl,   detail: hasUrl   ? "Configurada" : "Falta configurar" });
  checks.push({ key: "prod_token", label: "NUBEFACT_PROD_TOKEN", ok: hasToken, detail: hasToken ? "Configurada" : "Falta configurar" });
  checks.push({ key: "prod_ruc",   label: "NUBEFACT_PROD_RUC",   ok: hasRuc,   detail: hasRuc   ? "Configurado" : "Falta configurar" });

  // 3. Tasa tributaria confirmada para hoy
  checks.push({ key: "tax_confirmed", label: "Período tributario confirmado", ok: taxCfg.confirmed,
    detail: taxCfg.confirmed
      ? `${taxCfg.regimen} — ${taxCfg.tasaIgv !== null ? (taxCfg.tasaIgv * 100).toFixed(1) + "%" : "sin tasa"}`
      : "Requiere confirmación del contador (confirmed=true en TAX_CONFIG)" });

  // 4. Tasa IGV presente
  checks.push({ key: "tax_rate", label: "Tasa IGV definida", ok: taxCfg.tasaIgv !== null,
    detail: taxCfg.tasaIgv !== null ? `${(taxCfg.tasaIgv * 100).toFixed(1)}%` : "null — confirmar con contador" });

  // Series configuradas (con defaults)
  const serieBoleta  = process.env.NUBEFACT_PROD_SERIE_BOLETA  ?? "B001 (default)";
  const serieFactura = process.env.NUBEFACT_PROD_SERIE_FACTURA ?? "F001 (default)";

  const allOk = checks.every((c) => c.ok);
  return { checks, allOk, serieBoleta, serieFactura,
    ruc: hasRuc ? process.env.NUBEFACT_PROD_RUC : null,
    razonSocial: process.env.NUBEFACT_PROD_RAZON_SOCIAL ?? null,
    taxPeriods: TAX_CONFIG.map((p) => ({
      desde: p.desde, hasta: p.hasta, regimen: p.regimen,
      tasaIgv: p.tasaIgv, confirmed: p.confirmed,
    })),
  };
}

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { searchParams } = new URL(req.url);
  const desde  = searchParams.get("desde");
  const hasta  = searchParams.get("hasta");
  const estado = searchParams.get("estado");
  const tipo   = searchParams.get("tipo");
  const page   = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
  const limit  = Math.min(100, parseInt(searchParams.get("limit") ?? "50", 10));

  // All comprobantes: ventas (POS) + pedidos web (comprobanteEmitido)
  const [ventaComps, orders] = await Promise.all([
    storage.getVentaComprobantes(),
    storage.getOrders(),
  ]);
  // Extract comprobantes from orders, annotate with origin
  const orderComps = (orders as any[])
    .filter((o: any) => o.comprobanteEmitido)
    .map((o: any) => ({
      ...o.comprobanteEmitido,
      _origen:        "pedido_web",
      _pedidoId:      o.id,
      _clienteNombre: o.name ?? "",
    }));
  // Merge, deduplicate by id (ventas side wins if same id exists on both)
  const seen = new Set<string>();
  const allComps: any[] = [];
  for (const c of [...ventaComps as any[], ...orderComps]) {
    if (!seen.has(c.id)) { seen.add(c.id); allComps.push(c); }
  }

  let filtered = allComps;
  if (desde) filtered = filtered.filter((c: any) => (c.createdAt ?? "").slice(0, 10) >= desde);
  if (hasta) filtered = filtered.filter((c: any) => (c.createdAt ?? "").slice(0, 10) <= hasta);
  if (estado) filtered = filtered.filter((c: any) => c.estado === estado);
  if (tipo)   filtered = filtered.filter((c: any) => c.tipo === tipo);

  // Sort: newest first
  filtered.sort((a: any, b: any) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));

  const total = filtered.length;
  const paged = filtered.slice((page - 1) * limit, page * limit);

  // Resumen aggregation
  const porTipo: Record<string, { count: number; monto: number }> = {};
  const porEstado: Record<string, number> = {};
  let totalEmitidos = 0;
  let totalMonto    = 0;

  for (const c of allComps as any[]) {
    const t = c.tipo ?? "desconocido";
    const e = c.estado ?? "desconocido";
    if (!porTipo[t]) porTipo[t] = { count: 0, monto: 0 };
    porTipo[t].count++;
    porTipo[t].monto = +((porTipo[t].monto + Number(c.montoTotal ?? 0)).toFixed(2));
    porEstado[e] = (porEstado[e] ?? 0) + 1;
    if (e === "emitido" || e === "simulado") {
      totalEmitidos++;
      totalMonto = +(totalMonto + Number(c.montoTotal ?? 0)).toFixed(2);
    }
  }

  // Pendientes: ventas pagadas no completamente documentadas
  const ventas = await storage.getVentas();
  const pendientes = (ventas as any[]).filter((v: any) => {
    if (v.status === "cancelada") return false;
    if (v.paymentState !== "pagado") return false;
    // Use billingStatus if available; fallback to checking active comprobantes
    const bs = v.billingStatus ?? "pendiente";
    return bs !== "documentada";
  }).map((v: any) => ({
    id: v.id,
    fecha: v.fecha ?? v.createdAt?.slice(0, 10),
    clienteName: v.clienteName,
    totalPrice: v.totalPrice,
    requiereFactura: v.requiereFactura ?? false,
    channel: v.channel,
    billingStatus: v.billingStatus ?? "pendiente",
  }));

  const mode = getBillingMode();

  // Last emitted comprobante (non-simulation)
  const lastEmitido = (allComps as any[])
    .filter((c: any) => c.estado === "emitido" || c.estado === "simulado")
    .sort((a: any, b: any) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))[0] ?? null;

  return NextResponse.json({
    comprobantes: paged,
    total,
    page,
    limit,
    resumen: { porTipo, porEstado, totalEmitidos, totalMonto },
    pendientes: pendientes.slice(0, 20),
    config: {
      mode,
      taxConfig: getCurrentTaxConfig(),
    },
    preflight: buildPreflight(mode),
    lastEmitido: lastEmitido ? {
      serie: lastEmitido.serie, numero: lastEmitido.numero, tipo: lastEmitido.tipo,
      estado: lastEmitido.estado, montoTotal: lastEmitido.montoTotal, createdAt: lastEmitido.createdAt,
    } : null,
  });
}
