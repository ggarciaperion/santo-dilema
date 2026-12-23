// ============================================================
// PATCH /api/gastos-recurrentes/[id] — activate/deactivate
// DELETE /api/gastos-recurrentes/[id] — delete template
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin, decodeToken } from "@/lib/admin-auth";

function getActor(req: NextRequest): string {
  const token = req.headers.get("Authorization")?.split(" ")[1] ?? "";
  return decodeToken(token)?.username ?? "admin";
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin(req);
  if (authError) return authError;
  const { id } = await params;
  let body: any = {};
  try { body = await req.json(); } catch {}
  const plantilla = await storage.updateGastoRecurrente(id, { activo: body.activo !== false });
  if (!plantilla) return NextResponse.json({ error: "Plantilla no encontrada" }, { status: 404 });
  return NextResponse.json({ plantilla });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin(req);
  if (authError) return authError;
  const { id } = await params;
  await storage.updateGastoRecurrente(id, { activo: false });
  return NextResponse.json({ deleted: true });
}
