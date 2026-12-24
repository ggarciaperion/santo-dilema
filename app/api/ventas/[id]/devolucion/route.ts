// POST /api/ventas/[id]/devolucion — fixed: no tolerance, allow on cancelled, idempotency
// GET  /api/ventas/[id]/devolucion — historial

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
  // Allow devoluciones even on cancelled ventas (need to return already-collected money)

  let body: any;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  if (!isValidAmount(body.importe)) {
    return NextResponse.json({ error: "Importe debe ser un número positivo con máximo 2 decimales" }, { status: 422 });
  }
  if (!body.medio || !VALID_MEDIOS.includes(body.medio)) {
    return NextResponse.json({ error: "Medio de devolución inválido" }, { status: 400 });
  }

  const motivo = body.motivo?.trim() || "Sin motivo";
  const fechaEfectiva = (body.fechaEfectiva && isValidDate(body.fechaEfectiva)) ? body.fechaEfectiva
                      : (body.fecha && isValidDate(body.fecha)) ? body.fecha
                      : limaToday();
  const actor = getActor(req);
  const now = new Date().toISOString();
  const devoluciones: any[] = venta.devoluciones ?? [];

  // Idempotency — exact match returns 200; conflict (same key, different params) returns 409
  if (body.idempotencyKey) {
    const existing = devoluciones.find((d: any) => d.idempotencyKey === body.idempotencyKey);
    if (existing) {
      const importeMatch = Math.round((existing.importe ?? 0) * 100) === Math.round((body.importe ?? 0) * 100);
      const medioMatch   = existing.medio === body.medio;
      if (!importeMatch || !medioMatch) {
        return NextResponse.json({
          error: "Clave de idempotencia ya usada con parámetros distintos",
          conflict: { importe: existing.importe, medio: existing.medio },
        }, { status: 409 });
      }
      return NextResponse.json({ venta, devolucion: existing, esCompleta: false, created: false }, { status: 200 });
    }
  }

  // Integer-cent arithmetic — no tolerance
  const pagos = await storage.getVentaPagos(id);
  const totalCobradoCents  = pagos.reduce((s: number, p: any) => s + Math.round((p.amount ?? 0) * 100), 0);
  const totalDevueltoCents = devoluciones.reduce((s: number, d: any) => s + Math.round((d.importe ?? 0) * 100), 0);
  const disponibleCents    = totalCobradoCents - totalDevueltoCents;
  const importeCents       = Math.round(body.importe * 100);

  if (disponibleCents <= 0) {
    return NextResponse.json({ error: "No hay saldo disponible para devolución", disponibleParaDevolver: 0 }, { status: 409 });
  }
  if (importeCents > disponibleCents) {
    return NextResponse.json({
      error: `Importe supera el saldo disponible: S/${(disponibleCents / 100).toFixed(2)}`,
      totalCobrado: totalCobradoCents / 100,
      totalDevuelto: totalDevueltoCents / 100,
      disponibleParaDevolver: disponibleCents / 100,
    }, { status: 422 });
  }

  const devolucion: any = {
    id: `DEV-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    ventaId: id,
    importe: importeCents / 100,
    medio: body.medio,
    motivo,
    fechaEfectiva,
    estado: "efectuada",
    createdAt: now,
    createdBy: actor,
  };
  if (body.idempotencyKey) devolucion.idempotencyKey = body.idempotencyKey;

  const nuevasDevoluciones = [...devoluciones, devolucion];
  const nuevoTotalDevueltoCents = totalDevueltoCents + importeCents;
  const esDevolucionCompleta = nuevoTotalDevueltoCents >= totalCobradoCents;

  await storage.updateVenta(id, {
    devoluciones: nuevasDevoluciones,
    totalDevuelto: nuevoTotalDevueltoCents / 100,
    paymentState: esDevolucionCompleta ? "reembolsado" : venta.paymentState,
    auditTrail: [...(venta.auditTrail ?? []), {
      ts: now, event: esDevolucionCompleta ? "full_refund" : "partial_refund",
      actor, meta: { importe: devolucion.importe, medio: body.medio, motivo, fechaEfectiva },
    }],
  });

  const updated = (await storage.getVentas()).find((v: any) => v.id === id);
  return NextResponse.json({
    venta: updated, devolucion, esCompleta: esDevolucionCompleta, created: true,
    disponibleParaDevolver: Math.max(0, (disponibleCents - importeCents) / 100),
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
  const pagos = await storage.getVentaPagos(id);
  const totalCobrado  = pagos.reduce((s: number, p: any) => s + (p.amount ?? 0), 0);
  const devoluciones  = venta.devoluciones ?? [];
  const totalDevuelto = devoluciones.reduce((s: number, d: any) => s + (d.importe ?? 0), 0);
  return NextResponse.json({
    devoluciones,
    totalDevuelto:  Math.round(totalDevuelto * 100) / 100,
    totalCobrado:   Math.round(totalCobrado  * 100) / 100,
    disponibleParaDevolver: Math.max(0, Math.round((totalCobrado - totalDevuelto) * 100) / 100),
  });
}
