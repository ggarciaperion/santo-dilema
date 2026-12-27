// POST /api/orders/[id]/comprobante — Emitir comprobante para un pedido web (manual admin)
// GET  /api/orders/[id]/comprobante — Leer comprobante emitido
//
// La lógica real de emisión (lock atómico + idempotencia + billing provider)
// vive en lib/billing-order-service.ts y es compartida con:
//   - PATCH /api/orders (auto-emisión post-pago)
//   - POST /api/caja/[id]/comprobantes/procesar (procesamiento masivo)

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";
import { emitirComprobanteOrder } from "@/lib/billing-order-service";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;

  let body: {
    tipo?: "boleta" | "factura";
    modalidad?: string;
    receptorTipoDoc?: number;
    receptorDoc?: string;
    receptorNombre?: string;
    idempotencyKey?: string;
  } = {};
  try { body = await req.json(); } catch { /* defaults apply */ }

  const result = await emitirComprobanteOrder(id, body);

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(
    { comprobante: result.comprobante, created: result.created },
    { status: result.created ? 201 : 200 }
  );
}

// DELETE — Anular/dar de baja el comprobante de un pedido web
// Body: { motivo?: string }
// En MOCK: marca estado="baja" y registra motivo.
// En DEMO: llama solicitarBaja de Nubefact DEMO.
// NO elimina el registro — mantiene trazabilidad.
// NO procesa devolución de pago — eso se gestiona en caja/finanzas.
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const orders = await storage.getOrders();
  const order  = (orders as any[]).find((o: any) => o.id === id);
  if (!order) return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });

  const comp = (order as any).comprobanteEmitido as any;
  if (!comp || comp.estado === "baja") {
    return NextResponse.json({ error: "No hay comprobante activo para anular" }, { status: 404 });
  }

  let body: { motivo?: string } = {};
  try { body = await req.json(); } catch { /* motivo optional */ }
  const motivo = body.motivo?.trim() || "Anulación solicitada desde admin";

  // In demo mode, also call Nubefact DEMO solicitar baja
  if ((process.env.BILLING_MODE ?? "mock") === "demo") {
    try {
      const { createDemoProvider } = await import("@/lib/billing-nubefact");
      const demoProvider = createDemoProvider();
      await demoProvider.solicitarBaja(comp, motivo);
    } catch {
      // Non-fatal for DEMO — we still mark local state as baja
    }
  }

  const updatedComp = {
    ...comp,
    estado:   "baja",
    errorMsg: `Baja solicitada: ${motivo}`,
    bajaAt:   new Date().toISOString(),
  };

  await storage.updateOrder(id, { comprobanteEmitido: updatedComp } as any);

  return NextResponse.json({
    comprobante: updatedComp,
    message: `Comprobante ${comp.serie}-${comp.numero} marcado como baja. Motivo: ${motivo}`,
    nota: "Para devoluciones parciales o notas de crédito en producción, consultar con Nubefact.",
  });
}

// GET — read comprobante emitido for this order
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const orders = await storage.getOrders();
  const order  = (orders as any[]).find((o: any) => o.id === id);
  if (!order) return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });

  const comp = (order as any).comprobanteEmitido ?? null;
  return NextResponse.json({ comprobante: comp });
}
