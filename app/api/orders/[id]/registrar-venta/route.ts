// ============================================================
// POST /api/orders/[id]/registrar-venta
// Converts a web order into an admin sale (ventas module).
// Idempotent: same orderId can only create one venta.
// Preserves the original order completely (read-only).
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin, decodeToken } from "@/lib/admin-auth";
import { BASE_PRICES } from "@/lib/price-engine";
import { limaToday } from "@/lib/money";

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

  const { id: orderId } = await params;

  // Check if already registered
  const existingVenta = await storage.findVentaByOrderId(orderId);
  if (existingVenta) {
    return NextResponse.json({ venta: existingVenta, created: false, reason: "order_already_registered" }, { status: 200 });
  }

  // Load the order
  const orders = await storage.getOrders();
  const order = orders.find((o: any) => o.id === orderId);
  if (!order) {
    return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
  }

  let body: any = {};
  try { body = await req.json(); } catch { /* no body required */ }

  // Build cart from order items — use server-side prices where possible
  const cart: any[] = [];
  let subtotal = 0;

  for (const item of (order.items ?? order.cart ?? [])) {
    const id = item.id ?? item.productId;
    const name = item.name ?? item.nombre ?? id;
    const qty = item.qty ?? item.cantidad ?? 1;
    // Server-side price takes precedence; fall back to order price
    const price = BASE_PRICES[id] ?? item.price ?? item.precio ?? 0;
    cart.push({ id, name, price, qty });
    subtotal += price * qty;
  }

  // Add complementos / adicionales if present
  for (const extra of (order.extras ?? order.adicionales ?? [])) {
    const id = extra.id ?? "extra";
    const name = extra.name ?? extra.nombre ?? id;
    const price = extra.price ?? extra.precio ?? 0;
    const qty = extra.qty ?? 1;
    cart.push({ id, name, price, qty });
    subtotal += price * qty;
  }

  const deliveryCost = order.deliveryCost ?? order.costoDelivery ?? 0;
  const discount = order.couponDiscount ?? order.descuento ?? 0;
  const totalPrice = parseFloat((subtotal + deliveryCost - discount).toFixed(2));

  if (totalPrice <= 0 || cart.length === 0) {
    return NextResponse.json({ error: "El pedido no tiene ítems válidos para registrar" }, { status: 422 });
  }

  const now = new Date().toISOString();
  const fecha = body.fecha ?? limaToday();

  const venta = {
    id: `VENTA-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    correlativo: 0,
    idempotencyKey: `order-${orderId}`,
    orderId,
    fecha,
    channel: "web" as const,
    clienteName: order.customerName ?? order.clienteName ?? "Cliente web",
    clientePhone: order.customerPhone ?? order.clientePhone,
    clienteAddress: order.deliveryAddress ?? order.clienteAddress,
    deliveryModality: order.deliveryModality ?? (deliveryCost > 0 ? "delivery-centro" : "recojo"),
    deliveryCost,
    cart,
    totalItems: cart.reduce((s: number, i: any) => s + i.qty, 0),
    subtotal: parseFloat(subtotal.toFixed(2)),
    couponCode: order.couponCode,
    couponDiscount: discount,
    totalPrice,
    status: "abierta" as const,
    paymentState: "pendiente" as const,
    totalPaid: 0,
    saldoPendiente: totalPrice,
    auditTrail: [{
      ts: now,
      event: "sale_created",
      actor: getActor(req),
      meta: { source: "order_registration", orderId },
    }],
    createdAt: now,
    updatedAt: now,
  };

  await storage.saveVenta(venta);
  return NextResponse.json({ venta, created: true }, { status: 201 });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id: orderId } = await params;
  const venta = await storage.findVentaByOrderId(orderId);
  if (!venta) return NextResponse.json({ error: "No hay venta registrada para este pedido" }, { status: 404 });
  return NextResponse.json({ venta });
}
