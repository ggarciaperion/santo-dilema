// ============================================================
// GET  /api/ventas/[id]   — sale detail
// PATCH /api/ventas/[id]  — update / cancel
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin, decodeToken } from "@/lib/admin-auth";

function getActor(req: NextRequest): string {
  const token = req.headers.get("Authorization")?.split(" ")[1] ?? "";
  return decodeToken(token)?.username ?? "admin";
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const ventas = await storage.getVentas();
  const sale = ventas.find((v: any) => v.id === id);
  if (!sale) return NextResponse.json({ error: "Venta no encontrada" }, { status: 404 });

  const pagos = await storage.getVentaPagos(id);
  const comprobantes = await storage.getVentaComprobantes(id);
  return NextResponse.json({ sale, pagos, comprobantes });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const ventas = await storage.getVentas();
  const sale = ventas.find((v: any) => v.id === id);
  if (!sale) return NextResponse.json({ error: "Venta no encontrada" }, { status: 404 });

  let body: any;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  const updates: any = {};

  if (body.status === "cancelada") {
    if (!body.cancelReason?.trim()) {
      return NextResponse.json({ error: "cancelReason requerido para cancelar" }, { status: 400 });
    }
    if (sale.status === "cancelada") {
      return NextResponse.json({ error: "Ya está cancelada" }, { status: 409 });
    }
    updates.status = "cancelada";
    updates.cancelReason = body.cancelReason.trim();
    updates.cancelledAt = new Date().toISOString();
  } else if (body.status === "confirmada") {
    updates.status = "confirmada";
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ error: "Sin cambios válidos" }, { status: 400 });
  }

  const auditEntry = {
    ts: new Date().toISOString(),
    event: `sale_${updates.status}`,
    actor: getActor(req),
    meta: { status: updates.status, cancelReason: updates.cancelReason },
  };
  updates.auditTrail = [...(sale.auditTrail || []), auditEntry];

  const updated = await storage.updateVenta(id, updates);
  return NextResponse.json({ sale: updated });
}
