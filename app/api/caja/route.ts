// GET  /api/caja — list cajas with filters
// POST /api/caja — apertura de caja (idempotent)

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin, decodeToken } from "@/lib/admin-auth";
import { limaDateNow } from "@/lib/caja-types";

function getActor(req: NextRequest): string {
  const token = req.headers.get("Authorization")?.split(" ")[1] ?? "";
  return decodeToken(token)?.username ?? "admin";
}

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { searchParams } = new URL(req.url);
  const estado = searchParams.get("estado");
  const fecha  = searchParams.get("fecha");
  const page   = Math.max(1, parseInt(searchParams.get("page") ?? "1", 10));
  const limit  = Math.min(100, parseInt(searchParams.get("limit") ?? "30", 10));

  let cajas = await (storage as any).getCajas();
  if (estado) cajas = cajas.filter((c: any) => c.estado === estado);
  if (fecha)  cajas = cajas.filter((c: any) => c.fechaComercial === fecha);
  cajas.sort((a: any, b: any) => b.createdAt.localeCompare(a.createdAt));

  const total      = cajas.length;
  const data       = cajas.slice((page - 1) * limit, page * limit);
  const cajaAbierta = (await (storage as any).getCajas()).find((c: any) => c.estado === "abierta") ?? null;

  return NextResponse.json({ cajas: data, total, page, limit, cajaAbierta });
}

export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  let body: any;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  if (!body.idempotencyKey) return NextResponse.json({ error: "idempotencyKey requerido" }, { status: 400 });
  if (body.fondoInicial == null || isNaN(Number(body.fondoInicial)) || Number(body.fondoInicial) < 0)
    return NextResponse.json({ error: "fondoInicial debe ser >= 0" }, { status: 422 });

  const existing = await (storage as any).findCajaByIdempotencyKey(body.idempotencyKey);
  if (existing) return NextResponse.json({ caja: existing, created: false });

  const cajas   = await (storage as any).getCajas();
  const abierta = cajas.find((c: any) => c.estado === "abierta");
  if (abierta) return NextResponse.json({ error: "Ya existe una caja abierta", cajaId: abierta.id }, { status: 409 });

  const now            = new Date();
  const fechaComercial = body.fechaComercial ?? limaDateNow();
  const actor          = body.responsable ?? getActor(req);
  const count          = cajas.filter((c: any) => c.fechaComercial === fechaComercial).length;
  const id             = `CAJA-${fechaComercial.replace(/-/g, "")}-${String(count + 1).padStart(3, "0")}`;

  const caja = {
    id, fechaComercial,
    fechaApertura:         now.toISOString(),
    responsableApertura:   actor,
    fondoInicial:          parseFloat(Number(body.fondoInicial).toFixed(2)),
    estado:                "abierta",
    observacionesApertura: body.observaciones ?? body.observacionesApertura,
    idempotencyKey:        body.idempotencyKey,
    auditTrail: [{ ts: now.toISOString(), event: "caja_apertura", actor, meta: { fondoInicial: body.fondoInicial } }],
    createdAt: now.toISOString(), updatedAt: now.toISOString(),
  };

  await (storage as any).saveCaja2(caja);
  return NextResponse.json({ caja, created: true }, { status: 201 });
}
