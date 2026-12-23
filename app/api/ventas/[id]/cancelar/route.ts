// ============================================================
// POST /api/ventas/[id]/cancelar
// Cancels a sale with reason. Does NOT delete historical payments.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin, decodeToken } from "@/lib/admin-auth";
import { limaToday } from "@/lib/money";

function getActor(req: NextRequest): string {
  const token = req.headers.get("Authorization")?.split(" ")[1] ?? "";
  return decodeToken(token)?.username ?? "admin";
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;

  const ventas = await storage.getVentas();
  const venta = ventas.find((v: any) => v.id === id);
  if (!venta) return NextResponse.json({ error: "Venta no encontrada" }, { status: 404 });
  if (venta.status === "cancelada") return NextResponse.json({ error: "Venta ya cancelada" }, { status: 409 });

  let body: any = {};
  try { body = await req.json(); } catch { /* motivo optional */ }

  const motivo = body.motivo?.trim() || "Sin motivo";
  const actor = getActor(req);
  const now = new Date().toISOString();

  const auditEntry = {
    ts: now,
    event: "sale_cancelled",
    actor,
    meta: { motivo, fechaCancelacion: limaToday() },
  };

  await storage.updateVenta(id, {
    status: "cancelada",
    canceladoEn: now,
    canceladoPor: actor,
    motivoCancelacion: motivo,
    auditTrail: [...(venta.auditTrail ?? []), auditEntry],
  });

  const updated = (await storage.getVentas()).find((v: any) => v.id === id);
  return NextResponse.json({ venta: updated, cancelled: true });
}
