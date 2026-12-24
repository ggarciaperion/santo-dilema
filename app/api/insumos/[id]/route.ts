// GET   /api/insumos/[id]   — get single insumo
// PATCH /api/insumos/[id]   — update insumo metadata
// DELETE /api/insumos/[id]  — deactivate insumo

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin(req);
  if (authError) return authError;
  const { id } = await params;
  const insumos = await storage.getInsumos();
  const insumo = insumos.find((i: any) => i.id === id);
  if (!insumo) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  const kardex = (await storage.getKardex(id)).slice(0, 50);
  return NextResponse.json({ insumo, kardex });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin(req);
  if (authError) return authError;
  const { id } = await params;
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  const insumos = await storage.getInsumos();
  const existing = insumos.find((i: any) => i.id === id);
  if (!existing) return NextResponse.json({ error: "No encontrado" }, { status: 404 });

  // Only allow safe field updates (not stock directly — use ajuste for that)
  const allowed = ["nombre","categoria","unidadBase","unidadCompra","factorConversion","stockMinimo","proveedorId","notas","estado"];
  const updates: any = {};
  for (const k of allowed) if (body[k] !== undefined) updates[k] = body[k];

  const updated = await storage.updateInsumo(id, updates);
  return NextResponse.json({ insumo: updated });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin(req);
  if (authError) return authError;
  const { id } = await params;
  // Soft delete — mark as inactivo
  const updated = await storage.updateInsumo(id, { estado: "inactivo" });
  if (!updated) return NextResponse.json({ error: "No encontrado" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
