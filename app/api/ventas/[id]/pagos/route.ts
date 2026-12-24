// ============================================================
// POST /api/ventas/[id]/pagos  — register payment (idempotent, atomic)
// GET  /api/ventas/[id]/pagos  — list payments for sale
// ============================================================
//
// Payment logic:
//   efectivo  → cliente entrega cualquier billete; vuelto = recibido - saldo
//               efectiveAmount = saldo (importe aplicado, no excede lo que debe)
//   digital   → monto no puede superar saldo pendiente
//
// Arithmetic: integer cents to avoid float errors.
//   "pagado" solo cuando saldoCents === 0 exactly.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin, decodeToken } from "@/lib/admin-auth";
import { isValidAmount, limaToday, isValidDate } from "@/lib/money";
import type { SalePayment, AddPaymentRequest, PaymentState } from "@/lib/sales-types";

const VALID_METHODS = ["efectivo", "yape", "plin", "transferencia", "tarjeta", "otros"];
const DIGITAL_METHODS = ["yape", "plin", "transferencia", "tarjeta", "otros"];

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

  // Load sale for initial validation (pre-lock check)
  const ventas = await storage.getVentas();
  const sale = ventas.find((v: any) => v.id === id);
  if (!sale) return NextResponse.json({ error: "Venta no encontrada" }, { status: 404 });
  if (sale.status === "cancelada") return NextResponse.json({ error: "Venta cancelada" }, { status: 409 });

  let body: AddPaymentRequest;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  if (!body.idempotencyKey) return NextResponse.json({ error: "idempotencyKey requerido" }, { status: 400 });
  if (!body.method || !VALID_METHODS.includes(body.method)) {
    return NextResponse.json({ error: "Método de pago inválido" }, { status: 400 });
  }
  if (!isValidAmount(body.amount)) {
    return NextResponse.json({ error: "Monto debe ser un número positivo con máximo 2 decimales" }, { status: 400 });
  }

  // ── Idempotency pre-check (BEFORE saldo validation) ──────────────────────
  // Garantías:
  // 1. Retry exacto (misma venta + mismo key) → devuelve el pago original sin duplicar.
  // 2. Key reutilizada con otra venta, monto o método incompatibles → HTTP 409.
  // 3. Ninguna respuesta devuelve datos de otra venta.
  const existingPago = await storage.findPagoByIdempotencyKey(body.idempotencyKey);
  if (existingPago) {
    // Verificar que la clave pertenece exactamente a esta venta
    if (existingPago.saleId !== id) {
      return NextResponse.json(
        { error: "La clave de idempotencia ya fue utilizada en otra venta" },
        { status: 409 }
      );
    }
    // Verificar que el método coincide (no se puede cambiar el método de pago en un retry)
    if (existingPago.method !== body.method) {
      return NextResponse.json(
        { error: "La clave de idempotencia ya fue utilizada con un método de pago diferente" },
        { status: 409 }
      );
    }
    // Verificar que el importe recibido es compatible (efectivo: importeRecibido; digital: amount)
    const expectedReceived = existingPago.importeRecibido ?? existingPago.amount;
    const requestedReceived = Math.round(body.amount * 100);
    const storedReceived = Math.round(expectedReceived * 100);
    if (Math.abs(requestedReceived - storedReceived) > 1) { // tolerancia de 1 céntimo por redondeo
      return NextResponse.json(
        { error: "La clave de idempotencia ya fue utilizada con un importe diferente" },
        { status: 409 }
      );
    }
    // Retry válido — devolver respuesta original
    const updatedVentas = await storage.getVentas();
    const updatedSale = updatedVentas.find((v: any) => v.id === id);
    return NextResponse.json(
      {
        pago: existingPago,
        created: false,
        totalPaid: updatedSale?.totalPaid ?? 0,
        saldoPendiente: updatedSale?.saldoPendiente ?? 0,
        paymentState: updatedSale?.paymentState ?? "pendiente",
        ...(existingPago.vuelto !== undefined ? { vuelto: existingPago.vuelto } : {}),
      },
      { status: 200 }
    );
  }

  // ── Integer cents arithmetic ─────────────────────────────────────────────
  const totalPriceCents = Math.round(sale.totalPrice * 100);
  const totalPaidCents = Math.round((sale.totalPaid ?? 0) * 100);
  const saldoCents = totalPriceCents - totalPaidCents;

  if (saldoCents <= 0) {
    return NextResponse.json({ error: "Esta venta ya está completamente pagada" }, { status: 409 });
  }

  const receivedCents = Math.round(body.amount * 100);
  let importeAplicadoCents: number;
  let vueltoCents = 0;

  if (body.method === "efectivo") {
    // Efectivo: cualquier billete es válido. Vuelto = diferencia si sobra.
    importeAplicadoCents = Math.min(receivedCents, saldoCents);
    vueltoCents = Math.max(0, receivedCents - saldoCents);
  } else {
    // Digital: monto no puede superar saldo pendiente
    if (receivedCents > saldoCents) {
      return NextResponse.json(
        {
          error: `Monto excede el saldo pendiente. Saldo: S/${(saldoCents / 100).toFixed(2)}, Monto ingresado: S/${body.amount.toFixed(2)}`,
          saldoPendiente: saldoCents / 100,
        },
        { status: 422 }
      );
    }
    importeAplicadoCents = receivedCents;
  }

  const importeAplicado = importeAplicadoCents / 100;
  const importeRecibido = receivedCents / 100;
  const vuelto = vueltoCents > 0 ? vueltoCents / 100 : undefined;

  const fechaEfectiva: string = (body as any).fecha && isValidDate((body as any).fecha)
    ? (body as any).fecha
    : limaToday();

  const pago: SalePayment = {
    id: `PAG-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    saleId: id,
    method: body.method,
    amount: importeAplicado,
    fechaEfectiva,
    ...(importeRecibido !== importeAplicado ? { importeRecibido } : {}),
    ...(vuelto !== undefined ? { vuelto } : {}),
    referencia: body.referencia?.trim() || undefined,
    nota: body.nota?.trim() || undefined,
    idempotencyKey: body.idempotencyKey,
    createdAt: new Date().toISOString(),
    createdBy: getActor(req),
  };

  const auditEntry = {
    ts: new Date().toISOString(),
    event: "payment_added",
    actor: getActor(req),
    meta: {
      method: body.method,
      importeAplicado,
      ...(importeRecibido !== importeAplicado ? { importeRecibido, vuelto } : {}),
    },
  };

  // ── Atomic operation ────────────────────────────────────────────────────────
  let result: Awaited<ReturnType<typeof storage.atomicAddPago>>;
  try {
    result = await storage.atomicAddPago(id, pago, importeAplicadoCents, receivedCents, vueltoCents);
  } catch (err: any) {
    if (err.message === "SALE_CANCELLED") {
      return NextResponse.json({ error: "Venta cancelada" }, { status: 409 });
    }
    if (err.message?.startsWith("OVERPAYMENT:")) {
      const saldo = err.message.split(":")[1];
      return NextResponse.json(
        { error: `Monto excede el saldo. Saldo disponible: S/${saldo}` },
        { status: 422 }
      );
    }
    return NextResponse.json({ error: err.message ?? "Error al registrar pago" }, { status: 500 });
  }

  if (!result.created) {
    // Idempotent response
    return NextResponse.json(
      {
        pago: result.pago,
        created: false,
        totalPaid: result.totalPaid,
        saldoPendiente: result.saldoPendiente,
        paymentState: result.paymentState,
        ...(result.vuelto !== undefined ? { vuelto: result.vuelto } : {}),
      },
      { status: 200 }
    );
  }

  // Append audit trail (non-atomic, acceptable for audit)
  const updatedVentas = await storage.getVentas();
  const updatedSale = updatedVentas.find((v: any) => v.id === id);
  if (updatedSale) {
    await storage.updateVenta(id, {
      auditTrail: [...(updatedSale.auditTrail || []), auditEntry],
    });
  }

  return NextResponse.json(
    {
      pago: result.pago,
      created: true,
      totalPaid: result.totalPaid,
      saldoPendiente: result.saldoPendiente,
      paymentState: result.paymentState as PaymentState,
      ...(result.vuelto !== undefined ? { vuelto: result.vuelto } : {}),
    },
    { status: 201 }
  );
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const pagos = await storage.getVentaPagos(id);
  return NextResponse.json({ pagos });
}
