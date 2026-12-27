// POST /api/orders/[id]/comprobante — Emitir comprobante para un pedido web
//
// - BILLING_MODE=mock       → Simulación interna (sin llamada API). Sin validez tributaria.
// - BILLING_MODE=demo       → Nubefact DEMO con datos reales del pedido.
// - BILLING_MODE=production → Bloqueado hasta autorización explícita (Fase 1B).
//
// IDEMPOTENCIA: si el pedido ya tiene un comprobante activo con la misma variante
// (tipo+modalidad), devuelve el existente sin emitir uno nuevo.
//
// CORRELATIVOS: usa storage.getNextComprobanteCorrelativo() para mock (Redis.incr en prod,
// archivo en dev) y getNextDemoCorrelativo() para demo — NUNCA timestamp/random.

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";
import { MockBillingProvider } from "@/lib/billing-mock";
import { createDemoProvider } from "@/lib/billing-nubefact";
import { checkDemoGuards, getNextDemoCorrelativo } from "@/lib/billing-demo";
import type { EmitComprobanteRequest } from "@/lib/sales-types";

const BILLING_MODE = process.env.BILLING_MODE ?? "mock";

// S/700 threshold per SUNAT for boleta sin identificación
const BOLETA_SIMPLE_MAX = 700;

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
    id:               `order-${order.id}`,
    clienteName:      order.name ?? "CLIENTE WEB",
    cart,
    totalPrice,
    deliveryCost:     (order as any).deliveryCost ?? 0,
    deliveryModality: order.address === "Recojo en tienda" ? "recojo" : "delivery-normal",
    auditTrail:       [],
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
    idempotencyKey?: string;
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

  const saleLike = orderToSale(order);
  const importe  = saleLike.totalPrice;

  // S/700 enforcement (SUNAT — Art. 7 Reglamento CP)
  if (tipo === "boleta" && modalidad === "simple" && importe > BOLETA_SIMPLE_MAX) {
    return NextResponse.json(
      { error: `Boleta sin identificación solo hasta S/${BOLETA_SIMPLE_MAX}. Use boleta con DNI o factura para este pedido (S/${importe.toFixed(2)}).` },
      { status: 422 }
    );
  }

  const receptorTipoDoc = body.receptorTipoDoc ??
    (tipo === "factura" ? 6 : modalidad === "dni" ? 1 : 0);
  const receptorDoc    = body.receptorDoc    ?? (webBilling?.receptorDni as string | undefined)
                                             ?? (webBilling?.receptorRuc as string | undefined);
  const receptorNombre = body.receptorNombre ?? (webBilling?.receptorNombre as string | undefined)
                                             ?? (webBilling?.receptorRazonSocial as string | undefined);

  // ── IDEMPOTENCY: check if order already has an active comprobante for this variant ──
  const existingComp = ((order as any).comprobanteEmitido) as any | undefined;
  if (existingComp && existingComp.tipo === tipo && existingComp.estado !== "baja") {
    return NextResponse.json({ comprobante: existingComp, created: false }, { status: 200 });
  }
  // Also check by body idempotencyKey
  if (body.idempotencyKey && existingComp?.idempotencyKey === body.idempotencyKey) {
    return NextResponse.json({ comprobante: existingComp, created: false }, { status: 200 });
  }

  if (BILLING_MODE === "demo") {
    const guard = checkDemoGuards();
    if (!guard.ok) {
      return NextResponse.json({ error: guard.error }, { status: guard.status ?? 503 });
    }
    const serie = tipo === "factura"
      ? (process.env.NUBEFACT_DEMO_SERIE_FACTURA ?? "FFF1")
      : (process.env.NUBEFACT_DEMO_SERIE_BOLETA  ?? "BBB1");
    const correlativo = await getNextDemoCorrelativo(serie);
    const idempKey    = body.idempotencyKey ?? `order-${id}-demo-${tipo}-${correlativo}`;
    const request: EmitComprobanteRequest = {
      tipo,
      modalidad: modalidad as any,
      importe,
      idempotencyKey: idempKey,
      ...(receptorTipoDoc !== 0 ? { receptorTipoDoc, receptorDoc, receptorNombre } : {}),
    };
    const demoProvider = createDemoProvider();
    const result = await demoProvider.emitirComprobante(saleLike, request, correlativo);
    if (!result.success || !result.comprobante) {
      return NextResponse.json({ error: result.error ?? "Error DEMO" }, { status: 500 });
    }
    const comp = { ...result.comprobante, _isDemoTest: true };
    // Persist on order for idempotency + history
    await storage.updateOrder(id, { comprobanteEmitido: comp } as any);
    return NextResponse.json({ comprobante: comp, created: true }, { status: 201 });
  }

  // BILLING_MODE=mock (default) — use persistent correlativo
  const serie = tipo === "factura" ? "F001-SIM" : "B001-SIM";
  const mockCorrelativo = await storage.getNextComprobanteCorrelativo(serie);
  const idempKey = body.idempotencyKey ?? `order-${id}-mock-${tipo}-${mockCorrelativo}`;
  const request: EmitComprobanteRequest = {
    tipo,
    modalidad: modalidad as any,
    importe,
    idempotencyKey: idempKey,
    ...(receptorTipoDoc !== 0 ? { receptorTipoDoc, receptorDoc, receptorNombre } : {}),
  };
  const mockProvider = new MockBillingProvider();
  const result = await mockProvider.emitirComprobante(saleLike, request, mockCorrelativo);
  if (!result.success || !result.comprobante) {
    return NextResponse.json({ error: "Error en simulación" }, { status: 500 });
  }
  const comp = { ...result.comprobante, _isMockTest: true };
  // Persist on order for idempotency + history
  await storage.updateOrder(id, { comprobanteEmitido: comp } as any);
  return NextResponse.json({ comprobante: comp, created: true }, { status: 201 });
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
  const order  = orders.find((o: any) => o.id === id);
  if (!order) return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });

  const comp = (order as any).comprobanteEmitido ?? null;
  return NextResponse.json({ comprobante: comp });
}
