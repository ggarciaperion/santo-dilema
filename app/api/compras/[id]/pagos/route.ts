// ============================================================
// POST /api/compras/[id]/pagos — register partial/full payment
// GET  /api/compras/[id]/pagos — list payments
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin, decodeToken } from "@/lib/admin-auth";
import { isValidAmount, limaToday, isValidDate } from "@/lib/money";

const VALID_MEDIOS = ["efectivo", "yape", "plin", "transferencia", "tarjeta", "otros"];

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

  const { id } = await params;

  const compras = await storage.getCompras();
  const compra = compras.find((c: any) => c.id === id);
  if (!compra) return NextResponse.json({ error: "Compra no encontrada" }, { status: 404 });
  if (compra.cancelada) return NextResponse.json({ error: "Compra cancelada" }, { status: 409 });

  let body: any;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  if (!body.idempotencyKey) return NextResponse.json({ error: "idempotencyKey requerido" }, { status: 400 });
  if (!body.medio || !VALID_MEDIOS.includes(body.medio)) return NextResponse.json({ error: "Medio de pago inválido" }, { status: 400 });
  if (!isValidAmount(body.importe)) {
    return NextResponse.json({ error: "Importe debe ser un número positivo con máximo 2 decimales" }, { status: 400 });
  }

  // Idempotency — misma clave + misma obligación + mismo importe + mismo medio → retry válido
  const existing = await storage.findCompraPagoByIdempotencyKey(body.idempotencyKey);
  if (existing) {
    if (existing.obligacionId !== id) {
      return NextResponse.json({ error: "Clave de idempotencia usada en otra obligación" }, { status: 409 });
    }
    if (existing.medio !== body.medio) {
      return NextResponse.json({ error: "Clave ya usada con distinto medio de pago" }, { status: 409 });
    }
    if (Math.abs(Math.round(existing.importe * 100) - Math.round(body.importe * 100)) > 1) {
      return NextResponse.json({ error: "Clave ya usada con distinto importe" }, { status: 409 });
    }
    // Retry válido — devolver respuesta original
    const comprasActualizadas = await storage.getCompras();
    const compraActual = comprasActualizadas.find((c: any) => c.id === id);
    return NextResponse.json({ pago: existing, created: false, totalPagado: compraActual?.totalPagado ?? 0, saldoPendiente: compraActual?.saldoPendiente ?? 0, estadoPago: compraActual?.estadoPago ?? "pendiente" }, { status: 200 });
  }

  // Pre-lock saldo check
  const saldoCents = Math.round((compra.saldoPendiente ?? 0) * 100);
  if (saldoCents <= 0) return NextResponse.json({ error: "Compra ya completamente pagada" }, { status: 409 });

  const importeCents = Math.round(body.importe * 100);
  if (importeCents > saldoCents) {
    return NextResponse.json({
      error: `Importe excede saldo. Saldo: S/${(saldoCents / 100).toFixed(2)}`,
      saldoPendiente: saldoCents / 100,
    }, { status: 422 });
  }

  const importe = importeCents / 100;
  const now = new Date().toISOString();

  const pago = {
    id: `CPAG-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    obligacionId: id,
    obligacionTipo: "compra",
    importe,
    medio: body.medio,
    referencia: body.referencia?.trim() || undefined,
    nota: body.nota?.trim() || undefined,
    fechaEfectiva: (body.fechaEfectiva && isValidDate(body.fechaEfectiva)) ? body.fechaEfectiva : limaToday(),
    idempotencyKey: body.idempotencyKey,
    createdAt: now,
    createdBy: getActor(req),
  };

  // Atomic: register pago + update totals in one locked operation
  let result: Awaited<ReturnType<typeof storage.atomicAddCompraPago>>;
  try {
    result = await storage.atomicAddCompraPago(id, pago, importeCents);
  } catch (err: any) {
    if (err.message === 'COMPRA_CANCELADA') return NextResponse.json({ error: "Compra cancelada" }, { status: 409 });
    if (err.message?.startsWith('OVERPAYMENT:')) {
      const saldo = err.message.split(':')[1];
      return NextResponse.json({ error: `Importe excede saldo. Saldo disponible: S/${saldo}` }, { status: 422 });
    }
    return NextResponse.json({ error: err.message ?? "Error al registrar pago" }, { status: 500 });
  }

  return NextResponse.json({
    pago: result.pago,
    created: result.created,
    totalPagado: result.totalPagado,
    saldoPendiente: result.saldoPendiente,
    estadoPago: result.estadoPago,
  }, { status: result.created ? 201 : 200 });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const pagos = await storage.getComprasPagos(id);
  return NextResponse.json({ pagos });
}
