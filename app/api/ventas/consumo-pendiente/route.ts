// GET  /api/ventas/consumo-pendiente — list unprocessed consumption queue items
// POST /api/ventas/consumo-pendiente — retry one or all pending/incidencia items

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const queue = await (storage as any).getConsumoQueue();
  const { searchParams } = new URL(req.url);
  const estado = searchParams.get("estado");

  const items = estado
    ? queue.filter((x: any) => x.estado === estado)
    : queue;

  const resumen = {
    total:            queue.length,
    pendiente:        queue.filter((x: any) => x.estado === "pendiente").length,
    procesado:        queue.filter((x: any) => x.estado === "procesado").length,
    incidencia:       queue.filter((x: any) => x.estado === "incidencia").length,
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

  // Import consumirIngredientes logic via ventas helper
  // We replay by re-fetching the sale and re-running the pipeline
  const { storage: st } = await import("@/lib/storage");
  const results: any[] = [];

  for (const qItem of toRetry) {
    const ventas = await st.getVentas();
    const sale = ventas.find((v: any) => v.id === qItem.ventaId);
    if (!sale) {
      await (storage as any).updateConsumoQueue(qItem.ventaId, { estado: "incidencia", error: "venta_no_encontrada" });
      results.push({ ventaId: qItem.ventaId, resultado: "venta_no_encontrada" });
      continue;
    }

    await (storage as any).updateConsumoQueue(qItem.ventaId, { estado: "reintento_pendiente", intentos: (qItem.intentos ?? 0) + 1 });

    // Dynamically call the consumption pipeline from ventas route module
    // We call the API endpoint for this sale to trigger re-processing
    try {
      const { consumirIngredientesPorVenta } = await import("@/lib/consumo-pipeline");
      await consumirIngredientesPorVenta(sale);
      await (storage as any).updateConsumoQueue(qItem.ventaId, { estado: "procesado", procesadoAt: new Date().toISOString() });
      results.push({ ventaId: qItem.ventaId, resultado: "procesado" });
    } catch (err: any) {
      await (storage as any).updateConsumoQueue(qItem.ventaId, { estado: "incidencia", error: String(err?.message ?? err) });
      results.push({ ventaId: qItem.ventaId, resultado: "error", error: String(err?.message ?? err) });
    }
  }

  return NextResponse.json({ retried: results.length, results });
}
