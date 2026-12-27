// GET /api/caja/[id]/comprobantes — Resumen de comprobantes para conciliación al cierre
//
// Analiza pedidos (Orders) y ventas (Sales) del día comercial de la caja.
// Detecta: emitidos, pendientes, operaciones sin comprobante, incidencias.
// Solo lectura — no emite nada. BILLING_MODE=mock/demo no afecta este endpoint.

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";

function limaDateForTimestamp(ts: string): string {
  return new Date(ts).toLocaleDateString("en-CA", { timeZone: "America/Lima" });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const cajas = await (storage as any).getCajas();
  const caja  = cajas.find((c: any) => c.id === id);
  if (!caja) return NextResponse.json({ error: "Caja no encontrada" }, { status: 404 });

  const fechaComercial = caja.fechaComercial as string; // "YYYY-MM-DD"

  // ── Load all relevant data ──────────────────────────────────────────────────
  const [orders, ventas] = await Promise.all([
    storage.getOrders(),
    storage.getVentas(),
  ]);

  // Orders for this commercial date (Lima timezone)
  const dayOrders = (orders as any[]).filter((o: any) => {
    const ts = o.adminCreatedAt || o.createdAt;
    return limaDateForTimestamp(ts) === fechaComercial;
  });

  // Ventas for this commercial date
  const dayVentas = (ventas as any[]).filter((v: any) => {
    const ts = v.createdAt;
    return limaDateForTimestamp(ts) === fechaComercial;
  });

  // ── Classify orders ─────────────────────────────────────────────────────────
  type OrderItem = {
    id: string;
    tipo: "order" | "venta";
    total: number;
    estado: string;
    comprobante: { serie: string; numero: number; tipo: string; estado: string } | null;
    requiereId: boolean;  // importe > S/700
    incidencia: boolean;
  };

  const items: OrderItem[] = [];

  for (const o of dayOrders) {
    if (o.status === "cancelled") continue; // cancelled orders excluded
    const comp = o.comprobanteEmitido ?? null;
    const total = o.totalPrice ?? 0;
    items.push({
      id:          o.id,
      tipo:        "order",
      total,
      estado:      o.status,
      comprobante: comp ? {
        serie:  comp.serie,
        numero: comp.numero,
        tipo:   comp.tipo,
        estado: comp.estado,
      } : null,
      requiereId: total > 700,
      incidencia: !!(comp && (comp.estado === "rechazado" || comp._incidencia)),
    });
  }

  for (const v of dayVentas) {
    if (v.status === "cancelada") continue;
    const comps = await storage.getVentaComprobantes(v.id);
    const activeComp = comps.find((c: any) => c.estado !== "baja") ?? null;
    const total = v.totalPrice ?? 0;
    items.push({
      id:          v.id,
      tipo:        "venta",
      total,
      estado:      v.status,
      comprobante: activeComp ? {
        serie:  activeComp.serie,
        numero: activeComp.numero,
        tipo:   activeComp.tipo,
        estado: activeComp.estado,
      } : null,
      requiereId: total > 700,
      incidencia: !!(activeComp && (activeComp.estado === "rechazado")),
    });
  }

  // ── Summary counts ─────────────────────────────────────────────────────────
  const totalOps       = items.length;
  const emitidos       = items.filter(i => i.comprobante && i.comprobante.estado !== "rechazado").length;
  const pendientes     = items.filter(i => !i.comprobante).length;
  const incidencias    = items.filter(i => i.incidencia).length;
  const requierenId    = items.filter(i => i.requiereId && !i.comprobante).length;

  return NextResponse.json({
    fechaComercial,
    cajaId:      id,
    resumen: {
      totalOperaciones: totalOps,
      comprobantesEmitidos:   emitidos,
      comprobantesPendientes: pendientes,
      incidencias,
      requierenIdentificacion: requierenId,
    },
    items,
  });
}
