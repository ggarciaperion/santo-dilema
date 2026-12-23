// ============================================================
// GET  /api/gastos-recurrentes  — list templates
// POST /api/gastos-recurrentes  — create template
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin, decodeToken } from "@/lib/admin-auth";
import { isValidAmount, limaToday } from "@/lib/money";

function getActor(req: NextRequest): string {
  const token = req.headers.get("Authorization")?.split(" ")[1] ?? "";
  return decodeToken(token)?.username ?? "admin";
}

const VALID_FRECUENCIAS = ["diario", "semanal", "quincenal", "mensual", "bimestral", "trimestral", "anual"];
const VALID_CATEGORIAS = ["alquiler", "agua", "luz", "internet", "contabilidad", "software", "sueldos", "movilidad", "marketing", "operativos", "otros"];

export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  let body: any;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  if (!body.concepto?.trim()) return NextResponse.json({ error: "concepto requerido" }, { status: 400 });
  if (!isValidAmount(body.importe)) return NextResponse.json({ error: "importe debe ser un número positivo con máximo 2 decimales" }, { status: 400 });
  if (!VALID_FRECUENCIAS.includes(body.frecuencia)) return NextResponse.json({ error: `frecuencia inválida: ${VALID_FRECUENCIAS.join(",")}` }, { status: 400 });
  if (!VALID_CATEGORIAS.includes(body.categoria)) return NextResponse.json({ error: `categoria inválida` }, { status: 400 });
  if (!body.diaDelMes || !Number.isInteger(body.diaDelMes) || body.diaDelMes < 1 || body.diaDelMes > 31) {
    return NextResponse.json({ error: "diaDelMes debe ser un entero entre 1 y 31" }, { status: 400 });
  }

  const now = new Date().toISOString();
  const plantilla = {
    id: `RECUR-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    concepto: body.concepto.trim(),
    categoria: body.categoria,
    importe: body.importe,
    frecuencia: body.frecuencia,
    diaDelMes: body.diaDelMes,
    proveedorNombre: body.proveedorNombre?.trim() || undefined,
    proveedorId: body.proveedorId || undefined,
    observaciones: body.observaciones?.trim() || undefined,
    activo: true,
    ultimaGeneracion: null as string | null,
    createdAt: now,
    createdBy: getActor(req),
  };

  await storage.saveGastoRecurrente(plantilla);
  return NextResponse.json({ plantilla, created: true }, { status: 201 });
}

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;
  const plantillas = await storage.getGastosRecurrentes();
  return NextResponse.json({ plantillas });
}
