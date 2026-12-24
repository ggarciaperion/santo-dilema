// GET  /api/caja/[id]/movimientos — list movimientos for a caja
// POST /api/caja/[id]/movimientos — register a movimiento (idempotent)

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin, decodeToken } from "@/lib/admin-auth";
import {
  MOVIMIENTOS_ENTRADA,
  MOVIMIENTOS_SALIDA,
  MOVIMIENTOS_TRANSFERENCIA,
  limaDateFromISO,
  type MovimientoCajaTipo,
  type MedioCaja,
} from "@/lib/caja-types";

function getActor(req: NextRequest): string {
  const token = req.headers.get("Authorization")?.split(" ")[1] ?? "";
  return decodeToken(token)?.username ?? "admin";
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id }     = await params;
  const movimientos = await (storage as any).getMovimientosCaja(id);
  movimientos.sort((a: any, b: any) => b.createdAt.localeCompare(a.createdAt));
  return NextResponse.json({ movimientos, total: movimientos.length });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const cajas  = await (storage as any).getCajas();
  const caja   = cajas.find((c: any) => c.id === id);

  if (!caja)              return NextResponse.json({ error: "Caja no encontrada" }, { status: 404 });
  if (caja.estado !== "abierta") return NextResponse.json({ error: "La caja no está abierta" }, { status: 409 });

  let body: any;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  if (!body.idempotencyKey) return NextResponse.json({ error: "idempotencyKey requerido" }, { status: 400 });
  if (!body.tipo)           return NextResponse.json({ error: "tipo requerido" }, { status: 422 });
  if (!body.motivo?.trim()) return NextResponse.json({ error: "motivo requerido" }, { status: 422 });
  if (body.importe == null || isNaN(Number(body.importe)) || Number(body.importe) <= 0)
    return NextResponse.json({ error: "importe debe ser > 0" }, { status: 422 });

  const tipo = body.tipo as MovimientoCajaTipo;
  const validTipos = new Set([
    ...MOVIMIENTOS_ENTRADA,
    ...MOVIMIENTOS_SALIDA,
    ...MOVIMIENTOS_TRANSFERENCIA,
  ]);
  if (!validTipos.has(tipo))
    return NextResponse.json({ error: `tipo inválido: ${tipo}` }, { status: 422 });

  // For transferencia_interna, both medioOrigen and medioDestino are required
  if (tipo === "transferencia_interna") {
    if (!body.medioOrigen)  return NextResponse.json({ error: "medioOrigen requerido para transferencia" }, { status: 422 });
    if (!body.medioDestino) return NextResponse.json({ error: "medioDestino requerido para transferencia" }, { status: 422 });
    if (body.medioOrigen === body.medioDestino)
      return NextResponse.json({ error: "medioOrigen y medioDestino deben ser distintos" }, { status: 422 });
  }

  const existing = await (storage as any).findMovimientoCajaByIdempotencyKey(body.idempotencyKey);
  if (existing) return NextResponse.json({ movimiento: existing, created: false });

  const actor = body.responsable ?? getActor(req);
  const now   = new Date();

  const movimiento = {
    id:                   `mcj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    cajaId:               id,
    fechaComercial:       caja.fechaComercial,
    fechaEfectiva:        body.fechaEfectiva ?? now.toISOString(),
    tipo,
    importe:              parseFloat(Number(body.importe).toFixed(2)),
    medioOrigen:          body.medioOrigen as MedioCaja | undefined,
    medioDestino:         body.medioDestino as MedioCaja | undefined,
    referencia:           body.referencia,
    responsable:          actor,
    motivo:               body.motivo.trim(),
    operacionRelacionada: body.operacionRelacionada,
    idempotencyKey:       body.idempotencyKey,
    auditTrail: [{ ts: now.toISOString(), event: "movimiento_caja_created", actor }],
    createdAt:            now.toISOString(),
  };

  await (storage as any).saveMovimientoCaja(movimiento);

  // Update caja auditTrail
  await (storage as any).updateCaja2(id, {
    auditTrail: [
      ...(caja.auditTrail ?? []),
      { ts: now.toISOString(), event: `movimiento_${tipo}`, actor, meta: { movimientoId: movimiento.id, importe: movimiento.importe } },
    ],
  });

  return NextResponse.json({ movimiento, created: true }, { status: 201 });
}
