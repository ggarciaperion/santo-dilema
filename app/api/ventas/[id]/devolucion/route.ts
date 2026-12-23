// ============================================================
// POST /api/ventas/[id]/devolucion
// Registers a partial or full refund on a sale.
// - Cannot exceed total effectively collected (not just totalPrice).
// - Keeps all historical payments intact.
// - Records refund amount, method, reason, and responsible.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin, decodeToken } from "@/lib/admin-auth";
import { isValidAmount, limaToday, isValidDate } from "@/lib/money";

function getActor(req: NextRequest): string {
  const token = req.headers.get("Authorization")?.split(" ")[1] ?? "";
  return decodeToken(token)?.username ?? "admin";
}

const VALID_MEDIOS = ["efectivo", "yape", "plin", "transferencia", "tarjeta", "otros"];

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
  if (venta.status === "cancelada") return NextResponse.json({ error: "Venta cancelada — use cancelar en su lugar" }, { status: 409 });

  let body: any;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  if (!isValidAmount(body.importe)) {
    return NextResponse.json({ error: "Importe debe ser un número positivo con máximo 2 decimales" }, { status: 400 });
  }
  if (!body.medio || !VALID_MEDIOS.includes(body.medio)) {
    return NextResponse.json({ error: "Medio de devolución inválido" }, { status: 400 });
  }

  const motivo = body.motivo?.trim() || "Sin motivo";
  const fechaEfectiva = (body.fecha && isValidDate(body.fecha)) ? body.fecha : limaToday();
  const actor = getActor(req);
  const now = new Date().toISOString();

  // Load payments to compute effective collected amount
  const pagos = await storage.getVentaPagos(id);
  const totalCobrado = pagos.reduce((s: number, p: any) => s + (p.amount ?? 0), 0);
  
  // Also check existing refunds
  const devoluciones: any[] = venta.devoluciones ?? [];
  const totalDevuelto = devoluciones.reduce((s: number, d: any) => s + (d.importe ?? 0), 0);
  const disponibleParaDevolver = Math.round((totalCobrado - totalDevuelto) * 100) / 100;

  if (body.importe > disponibleParaDevolver + 0.01) {
    return NextResponse.json({
      error: `Importe supera el saldo disponible para devolución: S/${disponibleParaDevolver.toFixed(2)}`,
      totalCobrado: Math.round(totalCobrado * 100) / 100,
      totalDevuelto: Math.round(totalDevuelto * 100) / 100,
      disponibleParaDevolver,
    }, { status: 422 });
  }

  const devolucion = {
    id: `DEV-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    importe: body.importe,
    medio: body.medio,
    motivo,
    fechaEfectiva,
    createdAt: now,
    createdBy: actor,
  };

  const nuevasDevoluciones = [...devoluciones, devolucion];
  const nuevoTotalDevuelto = totalDevuelto + body.importe;
  const esDevolucionCompleta = Math.round(nuevoTotalDevuelto * 100) >= Math.round(totalCobrado * 100);

  const auditEntry = {
    ts: now,
    event: esDevolucionCompleta ? "full_refund" : "partial_refund",
    actor,
    meta: { importe: body.importe, medio: body.medio, motivo, fechaEfectiva },
  };

  await storage.updateVenta(id, {
    devoluciones: nuevasDevoluciones,
    totalDevuelto: Math.round(nuevoTotalDevuelto * 100) / 100,
    paymentState: esDevolucionCompleta ? "reembolsado" : venta.paymentState,
    auditTrail: [...(venta.auditTrail ?? []), auditEntry],
  });

  const updated = (await storage.getVentas()).find((v: any) => v.id === id);
  return NextResponse.json({
    venta: updated,
    devolucion,
    esCompleta: esDevolucionCompleta,
  }, { status: 201 });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const ventas = await storage.getVentas();
  const venta = ventas.find((v: any) => v.id === id);
  if (!venta) return NextResponse.json({ error: "Venta no encontrada" }, { status: 404 });
  return NextResponse.json({ devoluciones: venta.devoluciones ?? [], totalDevuelto: venta.totalDevuelto ?? 0 });
}
