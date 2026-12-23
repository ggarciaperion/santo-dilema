// GET  /api/caja/[id] — caja detail with movimientos and conciliaciones

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const cajas = await (storage as any).getCajas();
  const caja  = cajas.find((c: any) => c.id === id);
  if (!caja) return NextResponse.json({ error: "Caja no encontrada" }, { status: 404 });

  const [movimientos, conciliaciones] = await Promise.all([
    (storage as any).getMovimientosCaja(id),
    (storage as any).getConciliaciones(id),
  ]);

  return NextResponse.json({ caja, movimientos, conciliaciones });
}
