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
import { getCurrentTaxConfig } from "@/lib/sales-types";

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

  // All comprobantes
  const allComps = await storage.getVentaComprobantes();

  let filtered = allComps as any[];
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

  return NextResponse.json({
    comprobantes: paged,
    total,
    page,
    limit,
    resumen: { porTipo, porEstado, totalEmitidos, totalMonto },
    pendientes: pendientes.slice(0, 20),
    config: {
      mode:      getBillingMode(),
      taxConfig: getCurrentTaxConfig(),
    },
  });
}
