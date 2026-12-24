// ============================================================
// POST /api/gastos-recurrentes/[id]/generar
// Generates a pending gasto obligation from a recurring template.
// Idempotent: same template + same period cannot generate twice.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin, decodeToken } from "@/lib/admin-auth";
import { limaToday, isValidDate } from "@/lib/money";

function getActor(req: NextRequest): string {
  const token = req.headers.get("Authorization")?.split(" ")[1] ?? "";
  return decodeToken(token)?.username ?? "admin";
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const plantillas = await storage.getGastosRecurrentes();
  const plantilla = plantillas.find((p: any) => p.id === id);
  if (!plantilla) return NextResponse.json({ error: "Plantilla no encontrada" }, { status: 404 });
  if (!plantilla.activo) return NextResponse.json({ error: "Plantilla desactivada" }, { status: 409 });

  let body: any = {};
  try { body = await req.json(); } catch {}

  const fecha = (body.fecha && isValidDate(body.fecha)) ? body.fecha : limaToday();
  const periodo = body.periodo ?? fecha.slice(0, 7); // YYYY-MM fallback
  const idempotencyKey = `recur-${id}-${periodo}`;

  // Check if already generated for this period
  const gastos = await storage.getGastos();
  const yaGenerado = gastos.find((g: any) => g.idempotencyKey === idempotencyKey);
  if (yaGenerado) {
    return NextResponse.json({ gasto: yaGenerado, created: false, reason: "ya_generado_en_periodo" }, { status: 200 });
  }

  const now = new Date().toISOString();
  const gasto = {
    id: `GASTO-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    idempotencyKey,
    plantillaId: id,
    fecha,
    categoria: plantilla.categoria,
    concepto: `${plantilla.concepto} [${periodo}]`,
    proveedorNombre: plantilla.proveedorNombre || undefined,
    proveedorId: plantilla.proveedorId || undefined,
    importe: plantilla.importe,
    modalidadPago: "credito",
    totalPagado: 0,
    saldoPendiente: plantilla.importe,
    estadoPago: "pendiente",
    cancelado: false,
    observaciones: `Generado automáticamente desde plantilla ${id}`,
    createdAt: now,
    updatedAt: now,
    createdBy: getActor(req),
  };

  await storage.saveGasto(gasto);
  await storage.updateGastoRecurrente(id, { ultimaGeneracion: fecha });

  return NextResponse.json({ gasto, created: true }, { status: 201 });
}
