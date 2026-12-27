// POST /api/orders/[id]/comprobante — Emitir comprobante para un pedido web
//
// - BILLING_MODE=mock       → Simulación interna (sin llamada API). Sin validez tributaria.
// - BILLING_MODE=demo       → Nubefact DEMO con datos reales del pedido.
// - BILLING_MODE=production → Bloqueado hasta autorización explícita (Fase 1B).
//
// A diferencia de /comprobante-demo, este endpoint acepta datos REALES del cliente
// (DNI/RUC/nombre) desde el body de la petición o de la preferencia web del pedido.

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";
import { MockBillingProvider } from "@/lib/billing-mock";
import { createDemoProvider } from "@/lib/billing-nubefact";
import { checkDemoGuards, getNextDemoCorrelativo } from "@/lib/billing-demo";
import type { EmitComprobanteRequest } from "@/lib/sales-types";

const BILLING_MODE = process.env.BILLING_MODE ?? "mock";

// Convert web Order to Sale-like object compatible with billing providers
function orderToSale(order: any): any {
  const cart = (order.cart ?? []).map((item: any) => ({
    id:             item.id ?? "WEB",
    name:           item.name ?? "Producto",
    price:          item.price ?? 0,
    qty:            item.qty ?? 1,
    commercialCode: item.commercialCode,
  }));
  const totalPrice = order.totalPrice ?? order.total ??
    cart.reduce((s: number, i: any) => s + i.price * i.qty, 0);
  return {
    id:              `order-${order.id}`,
    clienteName:     order.name ?? "CLIENTE WEB",
    cart,
    totalPrice,
    deliveryCost:    order.deliveryCost ?? 0,
    deliveryModality: order.address === "Recojo en tienda" ? "recojo" : "delivery-normal",
    auditTrail:      [],
  };
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  if (BILLING_MODE === "production") {
    return NextResponse.json(
      { error: "Emisión en producción no activada. Completar Fase 1B primero." },
      { status: 403 }
    );
  }

  const { id } = await params;
  const orders = await storage.getOrders();
  const order = orders.find((o: any) => o.id === id);
  if (!order) return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
  if (order.status === "cancelled") {
    return NextResponse.json({ error: "No se puede emitir comprobante para pedido cancelado" }, { status: 409 });
  }

  let body: {
    tipo?: "boleta" | "factura";
    modalidad?: string;
    receptorTipoDoc?: number;
    receptorDoc?: string;
    receptorNombre?: string;
  } = {};
  try { body = await req.json(); } catch { /* defaults apply */ }

  // Merge web billing preference as fallback (order is typed broadly in storage)
  const webBilling = ((order as any).billing ?? {}) as Record<string, unknown>;
  const tipo     = body.tipo ?? (webBilling?.modalidad === "factura" ? "factura" : "boleta");
  const modalidad = body.modalidad ?? (
    webBilling?.modalidad === "factura" ? "empresarial" :
    webBilling?.modalidad === "dni"     ? "dni" :
    "simple"
  );

  const receptorTipoDoc = body.receptorTipoDoc ??
    (tipo === "factura" ? 6 : modalidad === "dni" ? 1 : 0);
  const receptorDoc    = body.receptorDoc    ?? (webBilling?.receptorDni as string | undefined)
                                             ?? (webBilling?.receptorRuc as string | undefined);
  const receptorNombre = body.receptorNombre ?? (webBilling?.receptorNombre as string | undefined)
                                             ?? (webBilling?.receptorRazonSocial as string | undefined);

  const saleLike = orderToSale(order);

  if (BILLING_MODE === "demo") {
    const guard = checkDemoGuards();
    if (!guard.ok) {
      return NextResponse.json({ error: guard.error }, { status: guard.status ?? 503 });
    }
    const serie = tipo === "factura"
      ? (process.env.NUBEFACT_DEMO_SERIE_FACTURA ?? "FFF1")
      : (process.env.NUBEFACT_DEMO_SERIE_BOLETA  ?? "BBB1");
    const correlativo = await getNextDemoCorrelativo(serie);
    const request: EmitComprobanteRequest = {
      tipo,
      modalidad: modalidad as any,
      importe: saleLike.totalPrice,
      idempotencyKey: `order-${id}-${tipo}-${correlativo}`,
      ...(receptorTipoDoc !== 0 && { receptorTipoDoc, receptorDoc, receptorNombre }),
    };
    const demoProvider = createDemoProvider();
    const result = await demoProvider.emitirComprobante(saleLike, request, correlativo);
    if (!result.success || !result.comprobante) {
      return NextResponse.json({ error: result.error ?? "Error DEMO" }, { status: 500 });
    }
    return NextResponse.json({
      comprobante: { ...result.comprobante, _isDemoTest: true },
      created: true,
    }, { status: 201 });
  }

  // BILLING_MODE=mock (default)
  const mockProvider = new MockBillingProvider();
  const mockCorrelativo = Date.now() % 99999 || 1;
  const request: EmitComprobanteRequest = {
    tipo,
    modalidad: modalidad as any,
    importe: saleLike.totalPrice,
    idempotencyKey: `order-${id}-mock-${mockCorrelativo}`,
    ...(receptorTipoDoc !== 0 && { receptorTipoDoc, receptorDoc, receptorNombre }),
  };
  const result = await mockProvider.emitirComprobante(saleLike, request, mockCorrelativo);
  if (!result.success || !result.comprobante) {
    return NextResponse.json({ error: "Error en simulación" }, { status: 500 });
  }
  return NextResponse.json({
    comprobante: { ...result.comprobante, _isMockTest: true },
    created: true,
  }, { status: 201 });
}
