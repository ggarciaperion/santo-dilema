// GET /api/insumos/[id]/kardex — Kardex history for a single insumo

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const { searchParams } = new URL(req.url);
  const page  = Math.max(1, parseInt(searchParams.get("page") ?? "1"));
  const limit = Math.min(100, parseInt(searchParams.get("limit") ?? "50"));
  const desde = searchParams.get("desde");
  const hasta = searchParams.get("hasta");

  const all = await storage.getKardex(id);
  let result = all;
  if (desde) result = result.filter((m: any) => (m.fecha ?? m.createdAt?.slice(0,10) ?? "") >= desde);
  if (hasta) result = result.filter((m: any) => (m.fecha ?? m.createdAt?.slice(0,10) ?? "") <= hasta);

  // Sort descending by date
  result.sort((a: any, b: any) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));

  const total = result.length;
  const data  = result.slice((page - 1) * limit, page * limit);

  return NextResponse.json({
    movimientos: data,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
  });
}
