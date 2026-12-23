// GET  /api/recetas2       — list all recipes with cost calculation
// POST /api/recetas2       — create or update recipe

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";

/** Calculate recipe cost from ingredients using current CPP */
async function calcularCostoReceta(ingredientes: any[]): Promise<{
  costoIngredientes: number;
  costoEmpaque: number;
  costoTotal: number;
  insumosSinCosto: string[];
  cobertura: { total: number; conCosto: number };
}> {
  const insumos = await storage.getInsumos();
  const insumoMap = new Map(insumos.map((i: any) => [i.id, i]));

  let costoIngredientes = 0;
  let costoEmpaque = 0;
  const insumosSinCosto: string[] = [];

  for (const ing of ingredientes) {
    const insumo = insumoMap.get(ing.insumoId) as any;
    if (!insumo) { insumosSinCosto.push(ing.nombre ?? ing.insumoId); continue; }
    const cpp = insumo.costoPromedioPonderado ?? 0;
    if (cpp === 0) { insumosSinCosto.push(insumo.nombre); continue; }

    // Convert quantity to base units
    const cantBase = ing.cantidad * (ing.factorConversion ?? 1);
    const costoLin = cantBase * cpp;

    if (insumo.categoria === "empaque") costoEmpaque += costoLin;
    else costoIngredientes += costoLin;
  }

  return {
    costoIngredientes: Math.round(costoIngredientes * 10000) / 10000,
    costoEmpaque:      Math.round(costoEmpaque      * 10000) / 10000,
    costoTotal:        Math.round((costoIngredientes + costoEmpaque) * 10000) / 10000,
    insumosSinCosto,
    cobertura: {
      total: ingredientes.length,
      conCosto: ingredientes.length - insumosSinCosto.length,
    },
  };
}

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;
  try {
    const recetas = await storage.getRecetas2();
    const { searchParams } = new URL(req.url);
    const productoId = searchParams.get("productoId");
    let result = productoId ? recetas.filter((r: any) => r.productoId === productoId) : recetas;

    // Enrich with current costs
    const enriched = await Promise.all(result.map(async (r: any) => {
      const costo = await calcularCostoReceta(r.ingredientes ?? []);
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
    notas: body.notas?.trim() ?? "",
    estado: body.estado ?? "activo",
    vigenciaDesde: body.vigenciaDesde ?? now.slice(0, 10),
    createdAt: body.createdAt ?? now,
    updatedAt: now,
  };

  await storage.saveReceta2(receta);
  const costo = await calcularCostoReceta(receta.ingredientes);
  return NextResponse.json({ receta: { ...receta, costo } }, { status: 201 });
}
