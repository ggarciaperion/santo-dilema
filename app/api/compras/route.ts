// ============================================================
// GET  /api/compras  — list with filters + KPIs
// POST /api/compras  — create (idempotent)
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin, decodeToken } from "@/lib/admin-auth";
import type { CreateCompraRequest } from "@/lib/compras-types";
import { convertirUnidad } from "@/lib/costos-service";

function getActor(req: NextRequest): string {
  const token = req.headers.get("Authorization")?.split(" ")[1] ?? "";
  return decodeToken(token)?.username ?? "admin";
}

export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  let body: CreateCompraRequest;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  if (!body.idempotencyKey) return NextResponse.json({ error: "idempotencyKey requerido" }, { status: 400 });
  if (!body.proveedorNombre?.trim()) return NextResponse.json({ error: "proveedorNombre requerido" }, { status: 400 });
  if (!body.fecha || !/^\d{4}-\d{2}-\d{2}$/.test(body.fecha)) return NextResponse.json({ error: "fecha inválida (YYYY-MM-DD)" }, { status: 400 });
  if (!["contado", "credito"].includes(body.modalidadPago)) return NextResponse.json({ error: "modalidadPago inválida" }, { status: 400 });
  if (!body.items?.length) return NextResponse.json({ error: "items requeridos" }, { status: 400 });

  // Idempotency check
  const existing = await storage.findCompraByIdempotencyKey(body.idempotencyKey);
  if (existing) return NextResponse.json({ compra: existing, created: false }, { status: 200 });

  // Duplicate comprobante detection: same tipo+numero+proveedor → 409
  if (body.comprobante?.tipo && body.comprobante?.numero) {
    const dup = await (storage as any).findCompraByComprobante(body.comprobante.tipo, body.comprobante.numero, body.proveedorId, body.proveedorNombre?.trim());
    if (dup) {
      return NextResponse.json({
        error: `Comprobante duplicado: ya existe una compra con ${body.comprobante.tipo} N° ${body.comprobante.numero} (ID: ${dup.id})`,
        duplicadoId: dup.id,
      }, { status: 409 });
    }
  }

  // Validate and calculate items
  let subtotal = 0;
  let descuentoTotal = 0;
  const items: any[] = [];
  for (let i = 0; i < body.items.length; i++) {
    const item = body.items[i];
    if (!item.nombre?.trim()) return NextResponse.json({ error: `Item ${i + 1}: nombre requerido` }, { status: 422 });
    if (!Number.isFinite(item.cantidad) || item.cantidad <= 0) return NextResponse.json({ error: `Item ${i + 1}: cantidad debe ser mayor a 0` }, { status: 422 });
    if (!Number.isFinite(item.precioUnitario) || item.precioUnitario < 0) return NextResponse.json({ error: `Item ${i + 1}: precioUnitario inválido` }, { status: 422 });
    const descItem = item.descuento ?? 0;
    if (!Number.isFinite(descItem) || descItem < 0) return NextResponse.json({ error: `Item ${i + 1}: descuento inválido` }, { status: 422 });
    const lineaBase = parseFloat((item.cantidad * item.precioUnitario).toFixed(4));
    if (descItem > lineaBase) return NextResponse.json({ error: `Item ${i + 1}: descuento (${descItem}) supera el importe de la línea (${lineaBase.toFixed(2)})` }, { status: 422 });
    const importe = parseFloat((lineaBase - descItem).toFixed(2));
    if (importe < 0) return NextResponse.json({ error: `Item ${i + 1}: importe resultante negativo` }, { status: 422 });
    subtotal = parseFloat((subtotal + importe).toFixed(2));
    descuentoTotal = parseFloat((descuentoTotal + descItem).toFixed(2));
    items.push({ id: `ITEM-${Date.now()}-${i}`, ...item, importe });
  }

  if (subtotal <= 0) return NextResponse.json({ error: "El total de la compra debe ser mayor a 0" }, { status: 422 });
  const total = subtotal; // descuentos ya aplicados por línea

  const now = new Date().toISOString();
  const isPagadoAhora = body.modalidadPago === "contado" && body.medio;

  const compra = {
    id: `COMPRA-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    idempotencyKey: body.idempotencyKey,
    proveedorId: body.proveedorId,
    proveedorNombre: body.proveedorNombre.trim(),
    proveedorRuc: body.proveedorRuc?.trim(),
    fecha: body.fecha,
    items,
    subtotal,
    descuentoTotal: descuentoTotal > 0 ? descuentoTotal : undefined,
    total,
    comprobante: body.comprobante,
    modalidadPago: body.modalidadPago,
    fechaVencimiento: body.fechaVencimiento,
    totalPagado: isPagadoAhora ? total : 0,
    saldoPendiente: isPagadoAhora ? 0 : total,
    estadoPago: isPagadoAhora ? "pagado" : "pendiente",
    observaciones: body.observaciones?.trim(),
    cancelada: false,
    createdAt: now,
    updatedAt: now,
    createdBy: getActor(req),
  };

  await storage.saveCompra(compra);

  // Auto-update insumos inventory for items with insumoId (callback-based atomic)
  for (let itemIdx = 0; itemIdx < items.length; itemIdx++) {
    const item = items[itemIdx];
    if (!item.insumoId) continue;

    // Determine converted quantity once (before the lock — purely arithmetic)
    const insumosList = await storage.getInsumos();
    const insumoRef = insumosList.find((i: any) => i.id === item.insumoId);
    if (!insumoRef) continue;

    const unidadCompra = item.unidadCompra ?? item.unidad ?? insumoRef.unidadCompra ?? insumoRef.unidadBase;
    const cantConvertida = convertirUnidad(item.cantidad, unidadCompra, insumoRef.unidadBase);
    const cantidadBase = cantConvertida ?? item.cantidad * (insumoRef.factorConversion ?? 1);
    const costoUnitarioBase = cantidadBase > 0 ? item.importe / cantidadBase : 0;
    // Unique idem key includes itemIdx to handle repeated insumos in one compra
    const idemKey = `${compra.idempotencyKey}-ins-${item.insumoId}-${itemIdx}`;

    await (storage as any).atomicKardexAndInsumoUpdate(
      item.insumoId,
      (insumo: any, kardex: any[]) => {
        // Idempotency inside lock
        const dup = kardex.find((m: any) => m.idempotencyKey === idemKey);
        if (dup) return { duplicate: dup };

        const stockAnterior  = insumo.stockActual ?? 0;
        const cppActual      = insumo.costoPromedioPonderado ?? 0;
        const stockPosterior = stockAnterior + cantidadBase;
        const nuevoCPP = stockPosterior > 0 && costoUnitarioBase > 0
          ? (stockAnterior * cppActual + cantidadBase * costoUnitarioBase) / stockPosterior
          : cppActual;

        const movimiento = {
          id:            `kx-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          insumoId:      item.insumoId,
          insumoNombre:  insumo.nombre,
          tipo:          "compra",
          cantidad:      cantidadBase,
          unidad:        insumo.unidadBase,
          costoUnitario: costoUnitarioBase,
          costoTotal:    item.importe,
          stockAnterior,
          stockPosterior,
          usuario:       getActor(req),
          motivo:        `Compra ${compra.id}`,
          operacionId:   compra.id,
          idempotencyKey: idemKey,
          fecha:         compra.fecha,
          createdAt:     now,
        };
        return {
          movimiento,
          insumoUpdates: {
            stockActual:            stockPosterior,
            costoPromedioPonderado: nuevoCPP,
            ultimoCostoCompra:      costoUnitarioBase,
          },
        };
      },
    );
  }

  // If contado + medio, record the payment
  if (isPagadoAhora) {
    const pago = {
      id: `CPAG-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      obligacionId: compra.id,
      obligacionTipo: "compra",
      importe: total,
      medio: body.medio,
      fechaEfectiva: body.fecha,  // payment date = commercial date of the purchase
      idempotencyKey: `${body.idempotencyKey}-pago-inicial`,
      createdAt: now,
      createdBy: getActor(req),
    };
    await storage.saveCompraPago(pago);
  }

  return NextResponse.json({ compra, created: true }, { status: 201 });
}

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { searchParams } = new URL(req.url);
  const desde = searchParams.get("desde");
  const hasta = searchParams.get("hasta");
  const proveedorId = searchParams.get("proveedorId");
  const estadoPago = searchParams.get("estadoPago");
  const search = searchParams.get("search")?.toLowerCase();
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
  const limit = Math.min(100, parseInt(searchParams.get("limit") ?? "50", 10));

  let compras = await storage.getCompras();

  // Filtros por fecha COMERCIAL (campo `fecha`, YYYY-MM-DD, zona Lima).
  // createdAt se conserva solo para auditoría.
  if (desde) compras = compras.filter((c: any) => c.fecha >= desde);
  if (hasta) compras = compras.filter((c: any) => c.fecha <= hasta);
  if (proveedorId) compras = compras.filter((c: any) => c.proveedorId === proveedorId);
  if (estadoPago) compras = compras.filter((c: any) => c.estadoPago === estadoPago);
  if (search) {
    compras = compras.filter(
      (c: any) =>
        c.proveedorNombre?.toLowerCase().includes(search) ||
        c.id.toLowerCase().includes(search)
    );
  }

  const activas = compras.filter((c: any) => !c.cancelada);
  const totalComprado = activas.reduce((s: number, c: any) => s + c.total, 0);
  const totalPagado = activas.reduce((s: number, c: any) => s + (c.totalPagado ?? 0), 0);
  const saldoPendiente = activas.reduce((s: number, c: any) => s + (c.saldoPendiente ?? 0), 0);
  const porPagar = activas.filter((c: any) => c.estadoPago !== "pagado" && c.estadoPago !== "cancelado").length;

  compras.sort((a: any, b: any) => b.createdAt.localeCompare(a.createdAt));
  const total = compras.length;
  const start = (page - 1) * limit;
  const data = compras.slice(start, start + limit);

  return NextResponse.json({
    compras: data,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    kpis: {
      totalCompras: total,
      totalComprado: parseFloat(totalComprado.toFixed(2)),
      totalPagado: parseFloat(totalPagado.toFixed(2)),
      saldoPendiente: parseFloat(saldoPendiente.toFixed(2)),
      porPagar,
    },
  });
}
