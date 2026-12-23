// ============================================================
// GET /api/ventas       — list with filters
// POST /api/ventas      — create sale (idempotent)
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin, decodeToken } from "@/lib/admin-auth";
import type { CreateSaleRequest, Sale, SaleAuditEntry } from "@/lib/sales-types";
import { ADMIN_DELIVERY_COSTS, limaDateKey } from "@/lib/sales-types";
import { isValidAmount, limaToday, isValidDate } from "@/lib/money";
import { BASE_PRICES } from "@/lib/price-engine";
import { consumirIngredientesPorVenta } from "@/lib/consumo-pipeline";

// ── Authorized complement prices (admin-side) ────────────────────────────────
const ADMIN_COMPLEMENT_PRICES: Record<string, number> = {
  "extra-papas":    5.00,
  "extra-salsa":    3.00,
  "extra-aderezo":  3.00,
  "pollo-grillado": 5.00,
};
function getComplementPrice(id: string): number {
  if (ADMIN_COMPLEMENT_PRICES[id] !== undefined) return ADMIN_COMPLEMENT_PRICES[id];
  if (id.startsWith("extra-salsa-")) return 3.00;
  return 0;
}

// ── Price recalculation for admin sales ─────────────────────────────────────
function recalculateSale(
  req: CreateSaleRequest,
  extraPrices: Record<string, number> = {},
): {
  cart: Sale["cart"];
  subtotal: number;
  deliveryCost: number;
  totalPrice: number;
} {
  let subtotal = 0;
  const priceCatalog = { ...BASE_PRICES, ...extraPrices };
  const cart = req.cart.map((item) => {
    const basePrice = priceCatalog[item.id];
    if (basePrice === undefined) {
      throw new Error(`Producto no autorizado: ${item.id}`);
    }
    let extrasPrice = 0;
    if (item.extras) {
      for (const e of item.extras) extrasPrice += getComplementPrice(e);
    }
    const unitPrice = basePrice + extrasPrice;
    subtotal += unitPrice * item.qty;
    return { ...item, price: unitPrice };
  });

  const deliveryCost = ADMIN_DELIVERY_COSTS[req.deliveryModality] ?? 0;
  const totalPrice = parseFloat((subtotal + deliveryCost).toFixed(2));
  return { cart, subtotal: parseFloat(subtotal.toFixed(2)), deliveryCost, totalPrice };
}

function getActorFromToken(req: NextRequest): string {
  const token = req.headers.get("Authorization")?.split(" ")[1] ?? "";
  const decoded = decodeToken(token);
  return decoded?.username ?? "admin";
}

// ── POST /api/ventas ─────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  let body: CreateSaleRequest;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  if (!body.idempotencyKey) return NextResponse.json({ error: "idempotencyKey requerido" }, { status: 400 });
  if (!body.clienteName?.trim()) return NextResponse.json({ error: "clienteName requerido" }, { status: 400 });
  if (!body.cart?.length) return NextResponse.json({ error: "El carrito está vacío" }, { status: 400 });

  // Validate cart items
  for (const item of body.cart) {
    if (!Number.isInteger(item.qty) || item.qty <= 0) {
      return NextResponse.json({ error: `Cantidad inválida para ${item.id}: debe ser un entero positivo` }, { status: 422 });
    }
    if (!Number.isFinite(item.price) || item.price < 0) {
      return NextResponse.json({ error: `Precio inválido para ${item.id}` }, { status: 422 });
    }
    // Precisión monetaria: máximo 2 decimales (evitar 0.001, 1.999, etc.)
    if (!isValidAmount(item.price)) {
      return NextResponse.json({ error: `Precio con precisión inválida para ${item.id}: use máximo 2 decimales` }, { status: 422 });
    }
  }

  // Idempotency check
  const existing = await storage.findVentaByIdempotencyKey(body.idempotencyKey);
  if (existing) return NextResponse.json({ sale: existing, created: false }, { status: 200 });

  // Optional commercial date override (retroactive sales, default = Lima today)
  const fechaComercial: string = (body as any).fecha && isValidDate((body as any).fecha)
    ? (body as any).fecha
    : limaToday();

  // Web order dedup: same orderId cannot create two sales
  if (body.orderId) {
    const existingByOrder = await storage.findVentaByOrderId(body.orderId);
    if (existingByOrder) {
      return NextResponse.json({ sale: existingByOrder, created: false, reason: "order_already_registered" }, { status: 200 });
    }
  }

  // Load recetas2 prices to extend the authorized price catalog
  // Products defined in recetas2 (new inventory system) are also valid for POS sales
  let extraPrices: Record<string, number> = {};
  try {
    const recetas2 = await storage.getRecetas2();
    for (const r of recetas2) {
      if (r.productoId && r.precioVenta != null && r.estado !== "inactivo") {
        extraPrices[r.productoId] = r.precioVenta;
      }
    }
  } catch { /* non-critical — fall back to BASE_PRICES only */ }

  // Server-side price recalculation
  let calcResult;
  try { calcResult = recalculateSale(body, extraPrices); }
  catch (err: any) { return NextResponse.json({ error: err.message }, { status: 422 }); }

  const now = new Date();
  // Use Lima timezone for dateKey — prevents nocturnal sales crossing UTC midnight
  const dateKey = limaDateKey();
  const correlativo = await storage.getNextSaleCorrelativo(dateKey);
  const saleId = `VENTA-${dateKey}-${String(correlativo).padStart(3, "0")}`;
  const actor = getActorFromToken(req);

  const auditEntry: SaleAuditEntry = {
    ts: now.toISOString(),
    event: "sale_created",
    actor,
    meta: { channel: body.channel, deliveryModality: body.deliveryModality },
  };

  const sale: Sale = {
    id: saleId,
    correlativo,
    idempotencyKey: body.idempotencyKey,

    channel: body.channel ?? "whatsapp",
    clienteName: body.clienteName.trim(),
    clientePhone: body.clientePhone?.trim(),
    clienteAddress: body.clienteAddress?.trim(),
    clienteDni: body.clienteDni?.trim(),
    clienteEmail: body.clienteEmail?.trim(),
    clienteRuc: body.clienteRuc?.trim(),
    clienteRazonSocial: body.clienteRazonSocial?.trim(),
    requiereFactura: body.requiereFactura ?? false,

    deliveryModality: body.deliveryModality,
    deliveryCost: calcResult.deliveryCost,

    cart: calcResult.cart,
    totalItems: calcResult.cart.reduce((s, i) => s + i.qty, 0),
    subtotal: calcResult.subtotal,
    couponCode: body.couponCode,
    couponDiscount: 0,
    totalPrice: calcResult.totalPrice,

    fecha: fechaComercial,
    status: "abierta",
    paymentState: "pendiente",
    totalPaid: 0,
    saldoPendiente: calcResult.totalPrice,

    ...(body.orderId ? { orderId: body.orderId } : {}),

    auditTrail: [auditEntry],
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  await storage.saveVenta(sale);

  // ── Guaranteed consumption (OBJ 4) ───────────────────────────────────────
  // Queue item is persisted FIRST so a mid-flight crash leaves a recoverable record.
  await (storage as any).addConsumoQueue({
    ventaId:   sale.id,
    estado:    "pendiente",
    intentos:  0,
    createdAt: now.toISOString(),
  });

  let consumoEstado = "procesado";
  let consumoError: string | undefined;
  try {
    await consumirIngredientesPorVenta(sale);
  } catch (err: any) {
    consumoEstado = "incidencia";
    consumoError  = String(err?.message ?? err);
    console.error(`[ventas] consumo error ${sale.id}:`, err);
  }

  await (storage as any).updateConsumoQueue(sale.id, {
    estado:    consumoEstado,
    error:     consumoError,
    procesadoAt: new Date().toISOString(),
  });

  return NextResponse.json({ sale, created: true, consumoEstado }, { status: 201 });
}

// ── GET /api/ventas ──────────────────────────────────────────────────────────
export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { searchParams } = new URL(req.url);
  const desde = searchParams.get("desde");
  const hasta = searchParams.get("hasta");
  const channel = searchParams.get("channel");
  const paymentState = searchParams.get("paymentState");
  const status = searchParams.get("status");
  const search = searchParams.get("search")?.toLowerCase();
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
  const limit = Math.min(100, parseInt(searchParams.get("limit") ?? "50", 10));

  let ventas = await storage.getVentas();

  // Filtros de fecha en hora Lima (America/Lima = UTC-5).
  // 'desde' y 'hasta' llegan como YYYY-MM-DD en hora Lima.
  // Convertimos a instantes UTC exactos para comparar con createdAt (ISO UTC).
  if (desde) {
    // 00:00:00 Lima = 05:00:00 UTC (o 06:00:00 UTC en horario de verano, pero Perú no tiene)
    const desdeUTC = new Date(desde + "T05:00:00Z").toISOString();
    ventas = ventas.filter((v: any) => v.createdAt >= desdeUTC);
  }
  if (hasta) {
    // 23:59:59.999 Lima = 04:59:59.999 UTC del día siguiente
    const hastaUTC = new Date(hasta + "T05:00:00Z");
    hastaUTC.setUTCDate(hastaUTC.getUTCDate() + 1); // avanzar al siguiente día
    hastaUTC.setUTCMilliseconds(-1);                 // 04:59:59.999 UTC
    ventas = ventas.filter((v: any) => v.createdAt <= hastaUTC.toISOString());
  }
  if (channel) ventas = ventas.filter((v: any) => v.channel === channel);
  if (paymentState) ventas = ventas.filter((v: any) => v.paymentState === paymentState);
  if (status) ventas = ventas.filter((v: any) => v.status === status);
  if (search) {
    ventas = ventas.filter(
      (v: any) =>
        v.clienteName?.toLowerCase().includes(search) ||
        v.clientePhone?.includes(search) ||
        v.id.toLowerCase().includes(search)
    );
  }

  ventas.sort((a: any, b: any) => b.createdAt.localeCompare(a.createdAt));

  // KPIs — cancelled sales excluded from revenue metrics
  const allFiltered = ventas;
  const ventasValidas = allFiltered.filter((v: any) => v.status !== "cancelada");
  const ventasCanceladas = allFiltered.filter((v: any) => v.status === "cancelada");
  const totalCobrado = ventasValidas.reduce((s: number, v: any) => s + (v.totalPaid ?? 0), 0);
  const saldoPendienteTotal = ventasValidas.reduce((s: number, v: any) => s + (v.saldoPendiente ?? 0), 0);
  const importeCancelado = ventasCanceladas.reduce((s: number, v: any) => s + (v.totalPrice ?? 0), 0);
  const comprobantePendientes = ventasValidas.filter((v: any) => !v.comprobanteId).length;

  const total = ventas.length;
  const start = (page - 1) * limit;
  const data = ventas.slice(start, start + limit);

  return NextResponse.json({
    ventas: data,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    kpis: {
      totalVentas: total,
      ventasValidas: ventasValidas.length,
      ventasCanceladas: ventasCanceladas.length,
      totalCobrado: parseFloat(totalCobrado.toFixed(2)),
      saldoPendiente: parseFloat(saldoPendienteTotal.toFixed(2)),
      importeCancelado: parseFloat(importeCancelado.toFixed(2)),
      comprobantePendientes,
    },
  });
}
