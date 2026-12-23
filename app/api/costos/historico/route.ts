// GET /api/costos/historico — query immutable cost history snapshots
// Supports filters: ventaId, desde, hasta, productoId

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  try {
    const { searchParams } = new URL(req.url);
    const ventaId    = searchParams.get("ventaId");
    const desde      = searchParams.get("desde");
    const hasta      = searchParams.get("hasta");
    const productoId = searchParams.get("productoId");
    const page       = Math.max(1, parseInt(searchParams.get("page") ?? "1"));
    const limit      = Math.min(100, parseInt(searchParams.get("limit") ?? "50"));

    let historico = await storage.getCostosHistorico();

    if (ventaId)    historico = historico.filter((h: any) => h.ventaId === ventaId);
    if (desde)      historico = historico.filter((h: any) => (h.fecha ?? "") >= desde);
    if (hasta)      historico = historico.filter((h: any) => (h.fecha ?? "") <= hasta);
    if (productoId) historico = historico.filter((h: any) =>
      h.items?.some((i: any) => i.productoId === productoId)
    );

    historico.sort((a: any, b: any) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));

    const total = historico.length;
    const data  = historico.slice((page - 1) * limit, page * limit);

    return NextResponse.json({ historico: data, total, page, limit });
  } catch (err) {
    console.error("costos/historico error:", err);
    return NextResponse.json({ error: "Error al leer historial de costos" }, { status: 500 });
  }
}
