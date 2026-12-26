// POST /api/orders/[id]/comprobante-demo — Nubefact DEMO test (pedidos web)
//
// Permite probar Nubefact DEMO con pedidos web existentes SIN:
//   - Convertirlos en ventas administrativas
//   - Duplicar ingresos en caja
//   - Modificar el pedido original
//   - Generar efectos fiscales, contables o financieros
//
// ISOLACIÓN FISCAL TOTAL — ver lib/billing-demo.ts para capas de protección.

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

// Build a "sale-like" object from a web Order for use with Nubefact provider.
// Web orders may have different field names (name vs clienteName, etc.).
function orderToSaleLike(order: any): any {
  const cart = (order.cart ?? []).map((item: any) => ({
    id:             item.id ?? item.productId ?? "WEB",
    name:           item.name ?? item.productName ?? "Producto",
    price:          item.price ?? item.unitPrice ?? 0,
    qty:            item.qty ?? item.quantity ?? 1,
    commercialCode: item.commercialCode,
  }));

  const totalPrice = order.totalPrice ?? order.total ??
    cart.reduce((s: number, i: any) => s + i.price * i.qty, 0);

  return {
    id:           `order-${order.id}`, // disambiguate from venta IDs
    clienteName:  order.name ?? order.customerName ?? "CLIENTE WEB",
    cart,
    totalPrice,
    deliveryCost: order.deliveryCost ?? order.shippingCost ?? 0,
    auditTrail:   [],
  };
}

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
  const orders = await storage.getOrders();
  const order = orders.find((o: any) => o.id === id);
  if (!order) return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
  if (order.status === "cancelled") return NextResponse.json({ error: "Pedido cancelado" }, { status: 409 });

  let body: { tipo?: "boleta" | "factura"; modalidad?: string } = {};
  try { body = await req.json(); } catch { /* defaults apply */ }

  const tipo  = body.tipo ?? "boleta";
  const modalidad = body.modalidad ?? (tipo === "factura" ? "empresarial" : "simple");
  const demoVariant = tipo === "factura" ? "factura" : (modalidad === "dni" ? "boleta-dni" : "boleta-simple");

  // Idempotency: return existing demo comprobante for same order+variant
  const storageKey = `order-${id}`;
  const existing = await getDemoComprobantes(storageKey);
  const prev = existing.find((c: any) => c._demoVariant === demoVariant);
  if (prev) {
    return NextResponse.json({ comprobante: prev, created: false }, { status: 200 });
  }

  const serieBoleta  = process.env.NUBEFACT_DEMO_SERIE_BOLETA  ?? "BBB1";
  const serieFactura = process.env.NUBEFACT_DEMO_SERIE_FACTURA ?? "FFF1";
  const serie = tipo === "factura" ? serieFactura : serieBoleta;
  const correlativo = await getNextDemoCorrelativo(serie);

  const saleLike = orderToSaleLike(order);

  const request: EmitComprobanteRequest = {
    tipo,
    modalidad: modalidad as any,
    importe: saleLike.totalPrice,
    idempotencyKey: `demo-order-${id}-${demoVariant}-${correlativo}`,
    ...FAKE_CLIENT[demoVariant],
  };

  const demoProvider = createDemoProvider();
  const result = await demoProvider.emitirComprobante(saleLike, request, correlativo);

  if (!result.success || !result.comprobante) {
    return NextResponse.json(
      { error: result.error ?? "Error al emitir comprobante DEMO" },
      { status: 500 }
    );
  }

  const demoComp = {
    ...result.comprobante,
    saleId:            storageKey,
    _isDemoTest:       true,
    _demoVariant:      demoVariant,
    _sourceType:       "order",
    _orderClienteName: order.name,
    _orderTotalPrice:  saleLike.totalPrice,
  };

  await saveDemoComprobante(demoComp);
  return NextResponse.json({ comprobante: demoComp, created: true }, { status: 201 });
}
