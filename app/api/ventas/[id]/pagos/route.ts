// ============================================================
// POST /api/ventas/[id]/pagos  — register payment (idempotent)
// GET  /api/ventas/[id]/pagos  — list payments for sale
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin, decodeToken } from "@/lib/admin-auth";
import type { SalePayment, AddPaymentRequest, PaymentState } from "@/lib/sales-types";

const VALID_METHODS = ["efectivo", "yape", "plin", "transferencia", "tarjeta", "otros"];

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
  if (!body.amount || body.amount <= 0) {
    return NextResponse.json({ error: "Monto debe ser mayor a 0" }, { status: 400 });
  }

  // Idempotency check
  const existing = await storage.findPagoByIdempotencyKey(body.idempotencyKey);
  if (existing) return NextResponse.json({ pago: existing, created: false }, { status: 200 });

  const totalPaidSoFar = sale.totalPaid ?? 0;
  // Anti-overpayment: allow up to S/5 over (change buffer)
  if (totalPaidSoFar + body.amount > sale.totalPrice + 5.00) {
    return NextResponse.json(
      { error: `Pago excede el total. Total: S/${sale.totalPrice}, Ya pagado: S/${totalPaidSoFar}` },
      { status: 422 }
    );
  }

  let effectiveAmount = parseFloat(body.amount.toFixed(2));
  let vuelto: number | undefined;

  // Handle change for efectivo
  if (body.method === "efectivo") {
    const remaining = parseFloat((sale.totalPrice - totalPaidSoFar).toFixed(2));
    if (effectiveAmount > remaining) {
      vuelto = parseFloat((effectiveAmount - remaining).toFixed(2));
      effectiveAmount = remaining;
    }
  }

  const pago: SalePayment = {
    id: `PAG-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    saleId: id,
    method: body.method,
    amount: effectiveAmount,
    referencia: body.referencia?.trim(),
    nota: body.nota?.trim(),
    idempotencyKey: body.idempotencyKey,
    ...(vuelto !== undefined ? { vuelto } : {}),
    createdAt: new Date().toISOString(),
    createdBy: getActor(req),
  };

  await storage.saveVentaPago(pago);

  // Recalculate sale payment state
  const newTotalPaid = parseFloat((totalPaidSoFar + effectiveAmount).toFixed(2));
  const newSaldo = Math.max(0, parseFloat((sale.totalPrice - newTotalPaid).toFixed(2)));

  let newPaymentState: PaymentState;
  if (newSaldo <= 0.01) newPaymentState = "pagado";
  else if (newTotalPaid > 0) newPaymentState = "parcial";
  else newPaymentState = "pendiente";

  const updatedVenta = {
    totalPaid: newTotalPaid,
    saldoPendiente: newSaldo,
    paymentState: newPaymentState,
  };
  const auditEntry = {
    ts: new Date().toISOString(),
    event: "payment_added",
    actor: getActor(req),
    meta: { method: body.method, amount: effectiveAmount, paymentState: newPaymentState },
  };

  await storage.updateVenta(id, {
    ...updatedVenta,
    auditTrail: [...(sale.auditTrail || []), auditEntry],
  });

  return NextResponse.json({
    pago,
    created: true,
    totalPaid: newTotalPaid,
    saldoPendiente: newSaldo,
    paymentState: newPaymentState,
    vuelto,
  }, { status: 201 });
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
