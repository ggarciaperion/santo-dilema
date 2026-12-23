// GET /api/costos/resumen — cost and margin analysis per product
//
// Coverage: all 18 active catalog products (not just those with recipes).
// Recipes without ingredients → incompleta=true, null margins.
// rendimiento and mermaEstandar from stored recipe are applied.

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";
import { calcularCostoReceta, CATALOGO_PRODUCTOS_ACTIVOS } from "@/lib/costos-service";

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  try {
    const [recetas, insumos] = await Promise.all([
      storage.getRecetas2(),
      storage.getInsumos(),
    ]);

    const insumoMap = new Map(insumos.map((i: any) => [i.id, i]));
    const recetasActivas = recetas.filter((r: any) => r.estado !== "inactivo");

    // Build a map productoId → recipe (most recently updated wins)
    const recetaByProducto = new Map<string, any>();
    for (const r of recetasActivas) {
      if (r.productoId) {
        const existing = recetaByProducto.get(r.productoId);
        if (!existing || r.updatedAt > existing.updatedAt) {
          recetaByProducto.set(r.productoId, r);
        }
      }
    }

    // Also index recipes with no productoId by their id
    const recetasSinProducto = recetasActivas.filter((r: any) => !r.productoId);

    // 1. Catalog products with or without recipe
    const catalogoResumen = CATALOGO_PRODUCTOS_ACTIVOS.map((prod) => {
      const r = recetaByProducto.get(prod.id);
      if (!r) {
        return {
          id: prod.id,
          nombre: prod.nombre,
          productoId: prod.id,
          precioVenta: prod.precio,
          costoPreparacion: 0,
          costoUnitario: 0,
          margenBruto: null,
          margenPct: null,
          foodCostPct: null,
          incompleta: true,
          motivoIncompleta: "sin_receta",
          insumosSinCosto: [],
          cobertura: { total: 0, conCosto: 0 },
          rendimiento: 1,
          mermaEstandar: 0,
          recetaId: null,
          recetaNombre: null,
        };
      }
      const precioVenta = r.precioVenta ?? prod.precio;
      const result = calcularCostoReceta(r.ingredientes ?? [], insumoMap as any, {
        rendimiento: r.rendimiento,
        mermaEstandar: r.mermaEstandar,
        precioVenta,
      });
      return {
        id: r.id,
        nombre: prod.nombre,
        productoId: prod.id,
        precioVenta,
        costoPreparacion: result.costoPreparacion,
        costoUnitario: result.costoUnitario,
        margenBruto: result.margenBruto,
        margenPct: result.margenPct,
        foodCostPct: result.foodCostPct,
        incompleta: result.incompleta,
        motivoIncompleta: result.motivoIncompleta,
        insumosSinCosto: result.insumosSinCosto,
        cobertura: result.cobertura,
        rendimiento: result.rendimiento,
        mermaEstandar: result.mermaEstandar,
        recetaId: r.id,
        recetaNombre: r.nombre,
      };
    });

    // 2. Additional recipes not linked to catalog
    const extrasResumen = recetasSinProducto.map((r: any) => {
      const precioVenta = r.precioVenta ?? null;
      const result = calcularCostoReceta(r.ingredientes ?? [], insumoMap as any, {
        rendimiento: r.rendimiento,
        mermaEstandar: r.mermaEstandar,
        precioVenta,
      });
      return {
        id: r.id,
        nombre: r.nombre,
        productoId: null,
        precioVenta,
        costoPreparacion: result.costoPreparacion,
        costoUnitario: result.costoUnitario,
        margenBruto: result.margenBruto,
        margenPct: result.margenPct,
        foodCostPct: result.foodCostPct,
        incompleta: result.incompleta,
        motivoIncompleta: result.motivoIncompleta,
        insumosSinCosto: result.insumosSinCosto,
        cobertura: result.cobertura,
        rendimiento: result.rendimiento,
        mermaEstandar: result.mermaEstandar,
        recetaId: r.id,
        recetaNombre: r.nombre,
      };
    });

    const resumen = [...catalogoResumen, ...extrasResumen];
    const conReceta = catalogoResumen.filter((r) => r.recetaId !== null).length;
    const completos = resumen.filter((r) => !r.incompleta).length;

    return NextResponse.json({
      resumen,
      cobertura: {
        totalCatalogo: CATALOGO_PRODUCTOS_ACTIVOS.length,
        conReceta,
        sinReceta: CATALOGO_PRODUCTOS_ACTIVOS.length - conReceta,
        completos,
        pendientes: resumen.length - completos,
      },
    });
  } catch (err) {
    console.error("costos/resumen error:", err);
    return NextResponse.json({ error: "Error al calcular costos" }, { status: 500 });
  }
}
