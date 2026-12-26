// POST /api/ventas/[id]/comprobante-demo — Nubefact DEMO test (ventas admin)
// GET  /api/ventas/[id]/comprobante-demo — List demo comprobantes for this venta
//
// ISOLACIÓN FISCAL TOTAL — ver lib/billing-demo.ts para capas de protección.
// No modifica venta, billingStatus, auditTrail, pagos, inventario, caja.

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";
import { createDemoProvider } from "@/lib/billing-nubefact";
import {
  checkDemoGuards,
  FAKE_CLIENT,
  getNextDemoCorrelativo,
  getDemoComprobantes,
  saveDemoComprobante,
} from "@/lib/billing-demo";
import type { EmitComprobanteRequest } from "@/lib/sales-types";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const guard = checkDemoGuards();
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  const { id } = await params;
  const ventas = await storage.getVentas();
  const sale = ventas.find((v: any) => v.id === id);
  if (!sale) return NextResponse.json({ error: "Venta no encontrada" }, { status: 404 });
  if (sale.status === "cancelada") return NextResponse.json({ error: "Venta cancelada" }, { status: 409 });

  let body: { tipo?: "boleta" | "factura"; modalidad?: string } = {};
  try { body = await req.json(); } catch { /* defaults apply */ }

  const tipo  = body.tipo ?? "boleta";
  const modalidad = body.modalidad ?? (tipo === "factura" ? "empresarial" : "simple");
  const demoVariant = tipo === "factura" ? "factura" : (modalidad === "dni" ? "boleta-dni" : "boleta-simple");

  // Idempotency: return existing demo comprobante for same sale+variant
  const existing = await getDemoComprobantes(id);
  const prev = existing.find((c: any) => c._demoVariant === demoVariant);
  if (prev) {
    return NextResponse.json({ comprobante: prev, created: false }, { status: 200 });
  }

  const serieBoleta  = process.env.NUBEFACT_DEMO_SERIE_BOLETA  ?? "BBB1";
  const serieFactura = process.env.NUBEFACT_DEMO_SERIE_FACTURA ?? "FFF1";
  const serie = tipo === "factura" ? serieFactura : serieBoleta;
  const correlativo = await getNextDemoCorrelativo(serie);

  const request: EmitComprobanteRequest = {
    tipo,
    modalidad: modalidad as any,
    importe: sale.totalPrice,
    idempotencyKey: `demo-${id}-${demoVariant}-${correlativo}`,
    ...FAKE_CLIENT[demoVariant],
  };

  const demoProvider = createDemoProvider();
  const result = await demoProvider.emitirComprobante(sale, request, correlativo);

  if (!result.success || !result.comprobante) {
    return NextResponse.json(
      { error: result.error ?? "Error al emitir comprobante DEMO" },
      { status: 500 }
    );
  }

  const demoComp = {
    ...result.comprobante,
    _isDemoTest:      true,
    _demoVariant:     demoVariant,
    _sourceType:      "venta",
    _saleClienteName: sale.clienteName,
    _saleTotalPrice:  sale.totalPrice,
  };

  await saveDemoComprobante(demoComp);
  return NextResponse.json({ comprobante: demoComp, created: true }, { status: 201 });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const comprobantes = await getDemoComprobantes(id);
  return NextResponse.json({ comprobantes });
}
