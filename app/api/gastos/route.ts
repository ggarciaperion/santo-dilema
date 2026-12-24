// ============================================================
// GET  /api/gastos  — list with filters + KPIs
// POST /api/gastos  — create (idempotent)
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin, decodeToken } from "@/lib/admin-auth";
import type { CreateGastoRequest } from "@/lib/compras-types";

function getActor(req: NextRequest): string {
  const token = req.headers.get("Authorization")?.split(" ")[1] ?? "";
  return decodeToken(token)?.username ?? "admin";
}

export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  let body: CreateGastoRequest;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  if (!body.idempotencyKey) return NextResponse.json({ error: "idempotencyKey requerido" }, { status: 400 });
  if (!body.fecha || !/^\d{4}-\d{2}-\d{2}$/.test(body.fecha)) return NextResponse.json({ error: "fecha inválida (YYYY-MM-DD)" }, { status: 400 });
  if (!body.categoria) return NextResponse.json({ error: "categoria requerida" }, { status: 400 });
  if (!body.concepto?.trim()) return NextResponse.json({ error: "concepto requerido" }, { status: 400 });
  if (body.importe == null || !Number.isFinite(body.importe) || body.importe <= 0) return NextResponse.json({ error: "importe debe ser mayor a 0" }, { status: 400 });
  if (Math.round(body.importe * 100) !== body.importe * 100) return NextResponse.json({ error: "importe con precisión inválida: máximo 2 decimales" }, { status: 422 });
  if (!["contado", "credito"].includes(body.modalidadPago)) return NextResponse.json({ error: "modalidadPago inválida" }, { status: 400 });

  // Idempotency check
  const existing = await storage.findGastoByIdempotencyKey(body.idempotencyKey);
  if (existing) return NextResponse.json({ gasto: existing, created: false }, { status: 200 });

  const now = new Date().toISOString();
  const importe = parseFloat(body.importe.toFixed(2));
  const isPagadoAhora = body.modalidadPago === "contado" && body.medio;

  const gasto = {
    id: `GASTO-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    idempotencyKey: body.idempotencyKey,
    fecha: body.fecha,
    categoria: body.categoria,
    concepto: body.concepto.trim(),
    proveedorId: body.proveedorId,
    proveedorNombre: body.proveedorNombre?.trim(),
    importe,
    comprobante: body.comprobante,
    modalidadPago: body.modalidadPago,
    medio: body.medio,
    fechaVencimiento: body.fechaVencimiento,
    totalPagado: isPagadoAhora ? importe : 0,
    saldoPendiente: isPagadoAhora ? 0 : importe,
    estadoPago: isPagadoAhora ? "pagado" : "pendiente",
    recurrente: body.recurrente ?? false,
    frecuencia: body.frecuencia,
    observaciones: body.observaciones?.trim(),
    cancelado: false,
    createdAt: now,
    updatedAt: now,
    createdBy: getActor(req),
  };

  await storage.saveGasto(gasto);

  if (isPagadoAhora) {
    const pago = {
      id: `GPAG-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      obligacionId: gasto.id,
      obligacionTipo: "gasto",
      importe,
      medio: body.medio,
      fechaEfectiva: body.fecha,  // payment date = commercial date of the expense
      idempotencyKey: `${body.idempotencyKey}-pago-inicial`,
      createdAt: now,
      createdBy: getActor(req),
    };
    await storage.saveGastoPago(pago);
  }

  return NextResponse.json({ gasto, created: true }, { status: 201 });
}

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { searchParams } = new URL(req.url);
  const desde = searchParams.get("desde");
  const hasta = searchParams.get("hasta");
  const categoria = searchParams.get("categoria");
  const estadoPago = searchParams.get("estadoPago");
  const search = searchParams.get("search")?.toLowerCase();
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
  const limit = Math.min(100, parseInt(searchParams.get("limit") ?? "50", 10));

  let gastos = await storage.getGastos();

  // Filtros por fecha COMERCIAL (campo `fecha`, YYYY-MM-DD, zona Lima).
  if (desde) gastos = gastos.filter((g: any) => g.fecha >= desde);
  if (hasta) gastos = gastos.filter((g: any) => g.fecha <= hasta);
  if (categoria) gastos = gastos.filter((g: any) => g.categoria === categoria);
  if (estadoPago) gastos = gastos.filter((g: any) => g.estadoPago === estadoPago);
  if (search) {
    gastos = gastos.filter(
      (g: any) =>
        g.concepto?.toLowerCase().includes(search) ||
        g.proveedorNombre?.toLowerCase().includes(search) ||
        g.id.toLowerCase().includes(search)
    );
  }

  const activos = gastos.filter((g: any) => !g.cancelado);
  const totalGastado = activos.reduce((s: number, g: any) => s + g.importe, 0);
  const totalPagado = activos.reduce((s: number, g: any) => s + (g.totalPagado ?? 0), 0);
  const saldoPendiente = activos.reduce((s: number, g: any) => s + (g.saldoPendiente ?? 0), 0);
  const porPagar = activos.filter((g: any) => g.estadoPago !== "pagado" && g.estadoPago !== "cancelado").length;

  gastos.sort((a: any, b: any) => b.createdAt.localeCompare(a.createdAt));
  const total = gastos.length;
  const start = (page - 1) * limit;
  const data = gastos.slice(start, start + limit);

  return NextResponse.json({
    gastos: data,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    kpis: {
      totalGastos: total,
      totalGastado: parseFloat(totalGastado.toFixed(2)),
      totalPagado: parseFloat(totalPagado.toFixed(2)),
      saldoPendiente: parseFloat(saldoPendiente.toFixed(2)),
      porPagar,
    },
  });
}
