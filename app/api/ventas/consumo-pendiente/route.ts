// GET  /api/ventas/consumo-pendiente — list queue + reconcile orphan ventas
// POST /api/ventas/consumo-pendiente — retry pending/incidencia items
//
// Bloque 1 fix: interruption between saveVenta() and addConsumoQueue() leaves a venta
// without a queue entry. The GET handler reconciles this automatically.

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  // Reconciliation scan: ventas without queue entries get added as pendiente
  try {
    const [ventas, queue] = await Promise.all([
      storage.getVentas(),
      (storage as any).getConsumoQueue(),
    ]);
    const queuedIds = new Set(queue.map((q: any) => q.ventaId));
    for (const v of ventas) {
      if (v.status === "cancelada" || queuedIds.has(v.id)) continue;
      await (storage as any).addConsumoQueue({
        ventaId:   v.id,
        estado:    "pendiente",
        intentos:  0,
        nota:      "reconciliacion_automatica",
        createdAt: v.createdAt,
      });
    }
  } catch { /* non-critical — scan may fail on first run */ }

  const queue = await (storage as any).getConsumoQueue();
  const { searchParams } = new URL(req.url);
  const estado = searchParams.get("estado");

  const items = estado ? queue.filter((x: any) => x.estado === estado) : queue;

  const resumen = {
    total:               queue.length,
    pendiente:           queue.filter((x: any) => x.estado === "pendiente").length,
    procesado:           queue.filter((x: any) => x.estado === "procesado").length,
    incidencia:          queue.filter((x: any) => x.estado === "incidencia").length,
    reintento_pendiente: queue.filter((x: any) => x.estado === "reintento_pendiente").length,
  };

  return NextResponse.json({ items, resumen });
}

export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  let body: any = {};
  try { body = await req.json(); } catch { /* empty body ok */ }

  const queue = await (storage as any).getConsumoQueue();
  const retryEstados = ["pendiente", "incidencia", "reintento_pendiente"];
  const toRetry = body.ventaId
    ? queue.filter((x: any) => x.ventaId === body.ventaId)
    : queue.filter((x: any) => retryEstados.includes(x.estado));

  if (toRetry.length === 0) return NextResponse.json({ retried: 0, message: "No hay items para reintentar" });

  const { consumirIngredientesPorVenta } = await import("@/lib/consumo-pipeline");
  const results: any[] = [];

  for (const qItem of toRetry) {
    const ventas = await storage.getVentas();
    const sale = ventas.find((v: any) => v.id === qItem.ventaId);
    if (!sale) {
      await (storage as any).updateConsumoQueue(qItem.ventaId, { estado: "incidencia", error: "venta_no_encontrada" });
      results.push({ ventaId: qItem.ventaId, resultado: "venta_no_encontrada" });
      continue;
    }

    await (storage as any).updateConsumoQueue(qItem.ventaId, {
      estado:   "reintento_pendiente",
      intentos: (qItem.intentos ?? 0) + 1,
    });

    try {
      await consumirIngredientesPorVenta(sale);
      await (storage as any).updateConsumoQueue(qItem.ventaId, { estado: "procesado", procesadoAt: new Date().toISOString() });
      results.push({ ventaId: qItem.ventaId, resultado: "procesado" });
    } catch (err: any) {
      const errMsg = String(err?.message ?? err);
      const estado = errMsg.startsWith("consumo_incompleto:") ? "incidencia" : "incidencia";
      await (storage as any).updateConsumoQueue(qItem.ventaId, { estado, error: errMsg });
      results.push({ ventaId: qItem.ventaId, resultado: "incidencia", error: errMsg });
    }
  }

  return NextResponse.json({ retried: results.length, results });
}
