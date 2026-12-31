// GET /api/historial/operaciones
// ============================================================
// Read-only unified history: orders (web checkout) + ventas (admin POS).
// Deduplication: orders that have been converted to ventas via
// /api/orders/[id]/registrar-venta are excluded from the orders side;
// the linked venta covers them (identified by venta.orderId).
//
// ZERO side effects — no inventory, no kardex, no caja, no billing.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";

// Map order payment state to a human-readable label
function mapOrderEstadoPago(order: any): string | null {
  // Explicit paymentState stored on order
  if (order.paymentState) return order.paymentState;
  // Yape/Plin con voucher adjunto → cobro confirmado manualmente
  const method = order.paymentMethod ?? "";
  if ((method === "yape" || method === "plin") && order.paymentProofPath) return "con_voucher";
  // No inferir "pagado" solo por delivery o método seleccionado
  return null;
}

// Normalize a web order to a unified operacion shape
function orderToOperacion(order: any): any {
  const rawItems = (order.completedOrders?.length ? order.completedOrders : null) ?? order.cart ?? order.items ?? [];
  const items = rawItems.map((it: any) => ({
    nombre: it.name ?? it.nombre ?? it.productId ?? it.id,
    qty:    it.quantity ?? it.qty ?? 1,
    precio: it.price ?? it.finalPrice ?? 0,
  }));
  const total = order.totalPrice ?? order.total ?? items.reduce((s: number, it: any) => s + it.precio * it.qty, 0);
  return {
    id:               order.id,
    _tipo:            "pedido_web",
    origen:           "web",
    fecha:            order.createdAt ?? order.timestamp ?? "",
    fechaEfectiva:    (order.adminDate ?? order.createdAt ?? "").slice(0, 10),
    clienteNombre:    order.name ?? "",
    clienteTelefono:  order.phone ?? "",
    clienteDireccion: order.address ?? "",
    items,
    subtotal:         total,
    deliveryCost:     order.deliveryCost ?? order.delivery ?? 0,
    total,
    estado:           order.status ?? "completado",
    estadoPago:       mapOrderEstadoPago(order),
    paymentMethod:    order.paymentMethod ?? null,
    notas:            order.notes ?? "",
  };
}

// Normalize a venta to a unified operacion shape
function ventaToOperacion(v: any): any {
  return {
    id:               v.id,
    _tipo:            "venta",
    origen:           v.channel ?? "presencial",
    fecha:            v.createdAt ?? "",
    fechaEfectiva:    v.fecha ?? v.createdAt?.slice(0, 10) ?? "",
    clienteNombre:    v.clienteName ?? "",
    clienteTelefono:  v.clientePhone ?? "",
    clienteDireccion: v.clienteAddress ?? "",
    items:            (v.cart ?? []).map((it: any) => ({
      nombre: it.name ?? it.id,
      qty:    it.qty ?? 1,
      precio: it.price ?? 0,
    })),
    subtotal:         v.subtotal  ?? v.totalPrice ?? 0,
    deliveryCost:     v.deliveryCost ?? 0,
    total:            v.totalPrice ?? 0,
    estado:           v.status ?? "confirmada",
    estadoPago:       v.paymentState ?? null,
    notas:            v.notas ?? "",
    ventaId:          v.id,
    orderId:          v.orderId ?? null,
  };
}

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { searchParams } = new URL(req.url);
  const desde   = searchParams.get("desde");
  const hasta   = searchParams.get("hasta");
  const cliente = searchParams.get("cliente")?.toLowerCase();
  const origen  = searchParams.get("origen");
  const page    = Math.max(1, parseInt(searchParams.get("page")  ?? "1",  10));
  const limit   = Math.min(200, parseInt(searchParams.get("limit") ?? "30", 10));

  const [orders, ventas] = await Promise.all([
    storage.getOrders(),
    storage.getVentas(),
  ]);

  // Build set of orderId values already registered as ventas
  const ordenesRegistradas = new Set<string>(
    ventas.map((v: any) => v.orderId).filter(Boolean)
  );

  const ops: any[] = [
    ...ventas.map(ventaToOperacion),
    ...orders
      .filter((o: any) => !ordenesRegistradas.has(o.id))
      .map(orderToOperacion),
  ];

  ops.sort((a, b) => b.fecha.localeCompare(a.fecha));

  let filtered = ops;
  if (desde)   filtered = filtered.filter((op) => op.fechaEfectiva >= desde);
  if (hasta)   filtered = filtered.filter((op) => op.fechaEfectiva <= hasta);
  if (origen)  filtered = filtered.filter((op) => op.origen === origen);
  if (cliente) {
    filtered = filtered.filter((op) =>
      op.clienteNombre.toLowerCase().includes(cliente) ||
      op.clienteTelefono?.includes(cliente)
    );
  }

  const total = filtered.length;
  const data  = filtered.slice((page - 1) * limit, page * limit);

  const pedidosWeb  = filtered.filter((op) => op._tipo === "pedido_web").length;
  const ventasAdmin = filtered.filter((op) => op._tipo === "venta").length;
  const totalImporte = parseFloat(
    filtered.reduce((s, op) => s + (op.total ?? 0), 0).toFixed(2)
  );

  return NextResponse.json({
    operaciones: data,
    total,
    page,
    limit,
    pages: Math.ceil(total / limit),
    resumen: { pedidosWeb, ventasAdmin, totalOperaciones: total, totalImporte },
  });
}
