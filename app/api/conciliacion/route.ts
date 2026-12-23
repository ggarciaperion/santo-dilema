// GET  /api/conciliacion — list all conciliaciones
// POST /api/conciliacion — verify a medio (record importeVerificado)

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin, decodeToken } from "@/lib/admin-auth";

function getActor(req: NextRequest): string {
  const token = req.headers.get("Authorization")?.split(" ")[1] ?? "";
  return decodeToken(token)?.username ?? "admin";
}

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { searchParams } = new URL(req.url);
  const cajaId = searchParams.get("cajaId");
  const estado = searchParams.get("estado");

  let list = await (storage as any).getConciliaciones(cajaId ?? undefined);
  if (estado) list = list.filter((c: any) => c.estado === estado);
  list.sort((a: any, b: any) => b.createdAt.localeCompare(a.createdAt));

  return NextResponse.json({ conciliaciones: list, total: list.length });
}

export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  let body: any;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  if (!body.id) return NextResponse.json({ error: "id de conciliación requerido" }, { status: 400 });
  if (body.importeVerificado == null || isNaN(Number(body.importeVerificado)) || Number(body.importeVerificado) < 0)
    return NextResponse.json({ error: "importeVerificado debe ser >= 0" }, { status: 422 });

  const all   = await (storage as any).getConciliaciones();
  const conc  = all.find((c: any) => c.id === body.id);
  if (!conc)  return NextResponse.json({ error: "Conciliación no encontrada" }, { status: 404 });

  const actor            = body.responsable ?? getActor(req);
  const importeVerificado = parseFloat(Number(body.importeVerificado).toFixed(2));
  const diferencia        = +(importeVerificado - conc.importeEsperado).toFixed(2);
  const estado            = diferencia === 0 ? "conciliado" : "discrepancia";
  const now               = new Date();

  const updated = {
    ...conc,
    importeVerificado,
    diferencia,
    estado,
    fechaVerificacion: now.toISOString(),
    responsable:       actor,
    notas:             body.notas ?? conc.notas,
    updatedAt:         now.toISOString(),
  };

  await (storage as any).saveConciliacion(updated);
  return NextResponse.json({ conciliacion: updated });
}
