// GET   /api/recetas2/[id]  — single recipe with cost
// PATCH /api/recetas2/[id]  — update
// DELETE /api/recetas2/[id] — deactivate

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";

async function calcularCostoReceta(ingredientes: any[]) {
  const insumos = await storage.getInsumos();
  const insumoMap = new Map(insumos.map((i: any) => [i.id, i]));
  let costoIngredientes = 0, costoEmpaque = 0;
  const insumosSinCosto: string[] = [];
  for (const ing of ingredientes) {
    const insumo = insumoMap.get(ing.insumoId) as any;
    if (!insumo || !insumo.costoPromedioPonderado) { insumosSinCosto.push(ing.nombre ?? ing.insumoId); continue; }
    const cantBase = ing.cantidad * (ing.factorConversion ?? 1);
    const c = cantBase * insumo.costoPromedioPonderado;
    if (insumo.categoria === "empaque") costoEmpaque += c;
    else costoIngredientes += c;
  }
  const costoTotal = costoIngredientes + costoEmpaque;
  return {
    costoIngredientes: Math.round(costoIngredientes * 10000) / 10000,
    costoEmpaque:      Math.round(costoEmpaque      * 10000) / 10000,
    costoTotal:        Math.round(costoTotal         * 10000) / 10000,
    insumosSinCosto,
    cobertura: { total: ingredientes.length, conCosto: ingredientes.length - insumosSinCosto.length },
  };
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin(req);
  if (authError) return authError;
  const { id } = await params;
  const recetas = await storage.getRecetas2();
  const receta = recetas.find((r: any) => r.id === id);
  if (!receta) return NextResponse.json({ error: "No encontrada" }, { status: 404 });
  const costo = await calcularCostoReceta(receta.ingredientes ?? []);
  return NextResponse.json({ receta: { ...receta, costo } });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin(req);
  if (authError) return authError;
  const { id } = await params;
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  const recetas = await storage.getRecetas2();
  const existing = recetas.find((r: any) => r.id === id);
  if (!existing) return NextResponse.json({ error: "No encontrada" }, { status: 404 });

  const updated = { ...existing, ...body, id, updatedAt: new Date().toISOString() };
  await storage.saveReceta2(updated);
  const costo = await calcularCostoReceta(updated.ingredientes ?? []);
  return NextResponse.json({ receta: { ...updated, costo } });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin(req);
  if (authError) return authError;
  const { id } = await params;
  const recetas = await storage.getRecetas2();
  const existing = recetas.find((r: any) => r.id === id);
  if (!existing) return NextResponse.json({ error: "No encontrada" }, { status: 404 });
  await storage.saveReceta2({ ...existing, estado: "inactivo", updatedAt: new Date().toISOString() });
  return NextResponse.json({ ok: true });
}
