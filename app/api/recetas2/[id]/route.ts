// GET    /api/recetas2/[id]  — single recipe with cost
// PATCH  /api/recetas2/[id]  — update (preserves all fields, merges body)
// DELETE /api/recetas2/[id]  — soft-delete (estado=inactivo)

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";
import { calcularCostoReceta as calcCosto } from "@/lib/costos-service";

async function enrich(r: any) {
  const insumos = await storage.getInsumos();
  const insumoMap = new Map(insumos.map((i: any) => [i.id, i]));
  const costo = calcCosto(r.ingredientes ?? [], insumoMap as any, {
    rendimiento: r.rendimiento,
    mermaEstandar: r.mermaEstandar,
    precioVenta: r.precioVenta ?? null,
  });
  return { ...r, costo };
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin(req);
  if (authError) return authError;
  const { id } = await params;
  const recetas = await storage.getRecetas2();
  const receta = recetas.find((r: any) => r.id === id);
  if (!receta) return NextResponse.json({ error: "Receta no encontrada" }, { status: 404 });
  return NextResponse.json({ receta: await enrich(receta) });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin(req);
  if (authError) return authError;
  const { id } = await params;
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  const recetas = await storage.getRecetas2();
  const existing = recetas.find((r: any) => r.id === id);
  if (!existing) return NextResponse.json({ error: "Receta no encontrada" }, { status: 404 });

  const now = new Date().toISOString();
  const updated: any = {
    ...existing,
    ...(body.nombre !== undefined      && { nombre: body.nombre.trim() }),
    ...(body.productoId !== undefined  && { productoId: body.productoId }),
    ...(body.descripcion !== undefined && { descripcion: body.descripcion.trim() }),
    ...(body.ingredientes !== undefined && {
      ingredientes: body.ingredientes.map((ing: any) => ({
        insumoId: ing.insumoId,
        nombre: ing.nombre ?? "",
        cantidad: Number(ing.cantidad),
        unidad: ing.unidad,
        factorConversion: ing.factorConversion ?? 1,
        esOpcional: ing.esOpcional ?? false,
      })),
    }),
    ...(body.rendimiento !== undefined   && { rendimiento: body.rendimiento }),
    ...(body.mermaEstandar !== undefined && { mermaEstandar: body.mermaEstandar }),
    ...(body.precioVenta !== undefined   && { precioVenta: body.precioVenta }),
    ...(body.notas !== undefined         && { notas: body.notas.trim() }),
    ...(body.estado !== undefined        && { estado: body.estado }),
    ...(body.vigenciaDesde !== undefined && { vigenciaDesde: body.vigenciaDesde }),
    id,
    updatedAt: now,
  };

  await storage.saveReceta2(updated);
  return NextResponse.json({ receta: await enrich(updated) });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin(req);
  if (authError) return authError;
  const { id } = await params;
  const recetas = await storage.getRecetas2();
  const existing = recetas.find((r: any) => r.id === id);
  if (!existing) return NextResponse.json({ error: "Receta no encontrada" }, { status: 404 });
  await storage.saveReceta2({ ...existing, estado: "inactivo", updatedAt: new Date().toISOString() });
  return NextResponse.json({ deleted: true, id });
}
