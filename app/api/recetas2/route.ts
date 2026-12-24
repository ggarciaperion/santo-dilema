// GET  /api/recetas2       — list all recipes with cost calculation
// POST /api/recetas2       — create or update recipe

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";

import { calcularCostoReceta as calcCosto, CATALOGO_PRODUCTOS_ACTIVOS } from "@/lib/costos-service";

async function calcularCostoReceta(ingredientes: any[], rendimiento?: number, mermaEstandar?: number, precioVenta?: number | null) {
  const insumos = await storage.getInsumos();
  const insumoMap = new Map(insumos.map((i: any) => [i.id, i]));
  return calcCosto(ingredientes, insumoMap as any, { rendimiento, mermaEstandar, precioVenta });
}

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;
  try {
    const recetas = await storage.getRecetas2();
    const { searchParams } = new URL(req.url);
    const productoId = searchParams.get("productoId");
    let result = productoId ? recetas.filter((r: any) => r.productoId === productoId) : recetas;

    // Enrich with current costs (pass rendimiento/merma/precioVenta from stored recipe)
    const enriched = await Promise.all(result.map(async (r: any) => {
      const costo = await calcularCostoReceta(r.ingredientes ?? [], r.rendimiento, r.mermaEstandar, r.precioVenta ?? null);
      return { ...r, costo };
    }));

    return NextResponse.json({ recetas: enriched, total: enriched.length });
  } catch { return NextResponse.json({ error: "Error al leer recetas" }, { status: 500 }); }
}

export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  if (!body.nombre?.trim()) return NextResponse.json({ error: "nombre requerido" }, { status: 400 });

  const now = new Date().toISOString();
  const id = body.id ?? `rec-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

  const receta: any = {
    id,
    nombre: body.nombre.trim(),
    productoId: body.productoId ?? null,       // links to catalog product
    descripcion: body.descripcion?.trim() ?? "",
    ingredientes: (body.ingredientes ?? []).map((ing: any) => ({
      insumoId: ing.insumoId,
      nombre: ing.nombre ?? "",
      cantidad: Number(ing.cantidad),
      unidad: ing.unidad,
      factorConversion: ing.factorConversion ?? 1, // qty * factor = base units
      esOpcional: ing.esOpcional ?? false,
    })),
    rendimiento: body.rendimiento ?? 1,          // number of portions
    mermaEstandar: body.mermaEstandar ?? 0,      // percentage 0-100
    precioVenta: body.precioVenta ?? null,        // selling price for margin analysis
    notas: body.notas?.trim() ?? "",
    estado: body.estado ?? "activo",
    vigenciaDesde: body.vigenciaDesde ?? now.slice(0, 10),
    createdAt: body.createdAt ?? now,
    updatedAt: now,
  };

  await storage.saveReceta2(receta);
  const costo = await calcularCostoReceta(receta.ingredientes, receta.rendimiento, receta.mermaEstandar, receta.precioVenta);
  return NextResponse.json({ receta: { ...receta, costo } }, { status: 201 });
}
