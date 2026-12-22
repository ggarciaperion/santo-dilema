// ============================================================
// POST   /api/ventas/[id]/comprobante  — emit mock comprobante
// GET    /api/ventas/[id]/comprobante  — list comprobantes
// DELETE /api/ventas/[id]/comprobante  — solicit baja (mock)
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin, decodeToken } from "@/lib/admin-auth";
import { billingProvider } from "@/lib/billing-mock";
import type { EmitComprobanteRequest } from "@/lib/sales-types";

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
  const sale = ventas.find((v: any) => v.id === id);
  if (!sale) return NextResponse.json({ error: "Venta no encontrada" }, { status: 404 });
  if (sale.status === "cancelada") return NextResponse.json({ error: "Venta cancelada" }, { status: 409 });

  // Idempotency: return existing active comprobante
  const existing = await storage.getVentaComprobantes(id);
  const activeComp = existing.find((c: any) => c.estado !== "baja");
  if (activeComp) return NextResponse.json({ comprobante: activeComp, created: false }, { status: 200 });

  let body: Partial<EmitComprobanteRequest> = {};
  try { body = await req.json(); } catch { /* tipo defaults below */ }

  const tipo = body.tipo ?? (sale.requiereFactura ? "factura" : "boleta");
  const serie = tipo === "factura" ? "F001-SIM" : "B001-SIM";

  // Reserve correlativo BEFORE calling billing provider (atomic, never reuse)
  const correlativo = await storage.getNextComprobanteCorrelativo(serie);

  const result = await billingProvider.emitirComprobante(
    sale,
    { ...body, tipo } as EmitComprobanteRequest,
    correlativo
  );

  if (!result.success || !result.comprobante) {
    return NextResponse.json({ error: result.error ?? "Error al emitir" }, { status: 500 });
  }

  await storage.saveVentaComprobante(result.comprobante);

  const auditEntryComp = {
    ts: new Date().toISOString(),
    event: "comprobante_emitido",
    actor: getActor(req),
    meta: { comprobanteId: result.comprobante.id, tipo, serie, numero: correlativo },
  };
  await storage.updateVenta(id, {
    comprobanteId: result.comprobante.id,
    auditTrail: [...(sale.auditTrail || []), auditEntryComp],
  });

  return NextResponse.json({ comprobante: result.comprobante, created: true }, { status: 201 });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const comprobantes = await storage.getVentaComprobantes(id);
  return NextResponse.json({ comprobantes });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  let body: { motivo?: string } = {};
  try { body = await req.json(); } catch { /* motivo optional */ }

  const comprobantes = await storage.getVentaComprobantes(id);
  const comp = comprobantes.find((c: any) => c.estado !== "baja");
  if (!comp) return NextResponse.json({ error: "No hay comprobante activo" }, { status: 404 });

  const motivo = body.motivo?.trim() || "Anulación solicitada desde admin";
  const result = await billingProvider.solicitarBaja(comp, motivo);

  if (!result.success) {
    return NextResponse.json({ error: result.error ?? "Error al solicitar baja" }, { status: 500 });
  }

  const updated = await storage.updateVentaComprobante(comp.id, {
    estado: "baja",
    errorMsg: `Baja solicitada: ${motivo}`,
  });

  const ventas = await storage.getVentas();
  const sale = ventas.find((v: any) => v.id === id);
  if (sale) {
    const auditEntryBaja = {
      ts: new Date().toISOString(),
      event: "comprobante_baja",
      actor: getActor(req),
      meta: { motivo },
    };
    await storage.updateVenta(id, { auditTrail: [...(sale.auditTrail || []), auditEntryBaja] });
  }

  return NextResponse.json({ comprobante: updated });
}
