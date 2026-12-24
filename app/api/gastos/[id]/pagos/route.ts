// ============================================================
// POST /api/gastos/[id]/pagos — register partial/full payment
// GET  /api/gastos/[id]/pagos — list payments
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

  const gastos = await storage.getGastos();
  const gasto = gastos.find((g: any) => g.id === id);
  if (!gasto) return NextResponse.json({ error: "Gasto no encontrado" }, { status: 404 });
  if (gasto.cancelado) return NextResponse.json({ error: "Gasto cancelado" }, { status: 409 });

  let body: any;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  if (!body.idempotencyKey) return NextResponse.json({ error: "idempotencyKey requerido" }, { status: 400 });
  if (!body.medio || !VALID_MEDIOS.includes(body.medio)) return NextResponse.json({ error: "Medio de pago inválido" }, { status: 400 });
  if (!isValidAmount(body.importe)) {
    return NextResponse.json({ error: "Importe debe ser un número positivo con máximo 2 decimales de precisión" }, { status: 422 });
  }

  // Idempotency — misma clave + misma obligación + mismo importe + mismo medio → retry válido
  const existing = await storage.findGastoPagoByIdempotencyKey(body.idempotencyKey);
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
    const gastosActualizados = await storage.getGastos();
    const gastoActual = gastosActualizados.find((g: any) => g.id === id);
    return NextResponse.json({ pago: existing, created: false, totalPagado: gastoActual?.totalPagado ?? 0, saldoPendiente: gastoActual?.saldoPendiente ?? 0, estadoPago: gastoActual?.estadoPago ?? "pendiente" }, { status: 200 });
  }

  const saldoCents = Math.round((gasto.saldoPendiente ?? 0) * 100);
  if (saldoCents <= 0) return NextResponse.json({ error: "Gasto ya completamente pagado" }, { status: 409 });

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
    id: `GPAG-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    obligacionId: id,
    obligacionTipo: "gasto",
    importe,
    medio: body.medio,
    referencia: body.referencia?.trim() || undefined,
    nota: body.nota?.trim() || undefined,
    fechaEfectiva: (body.fechaEfectiva && isValidDate(body.fechaEfectiva)) ? body.fechaEfectiva : limaToday(),
    idempotencyKey: body.idempotencyKey,
    createdAt: now,
    createdBy: getActor(req),
  };

  // Atomic: register pago + update totals
  let result: Awaited<ReturnType<typeof storage.atomicAddGastoPago>>;
  try {
    result = await storage.atomicAddGastoPago(id, pago, importeCents);
  } catch (err: any) {
    if (err.message === 'GASTO_CANCELADO') return NextResponse.json({ error: "Gasto cancelado" }, { status: 409 });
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
  const pagos = await storage.getGastosPagos(id);
  return NextResponse.json({ pagos });
}
