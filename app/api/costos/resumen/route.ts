// GET /api/costos/resumen — cost and margin analysis per product

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  try {
    const [recetas, insumos] = await Promise.all([
      storage.getRecetas2(),
      storage.getInsumos(),
    ]);

    const insumoMap = new Map(insumos.map((i: any) => [i.id, i]));

    function calcCosto(ingredientes: any[]) {
      let costoTotal = 0;
      const faltantes: string[] = [];
      for (const ing of ingredientes) {
        const insumo = insumoMap.get(ing.insumoId) as any;
        const cpp = insumo?.costoPromedioPonderado ?? 0;
        if (!insumo || cpp === 0) { faltantes.push(ing.nombre ?? ing.insumoId); continue; }
        costoTotal += ing.cantidad * (ing.factorConversion ?? 1) * cpp;
      }
      return { costoTotal: Math.round(costoTotal * 10000) / 10000, faltantes };
    }

    const resumen = recetas
      .filter((r: any) => r.estado !== "inactivo")
      .map((r: any) => {
        const { costoTotal, faltantes } = calcCosto(r.ingredientes ?? []);
        const precioVenta = r.precioVenta ?? 0;
        const margenBruto = precioVenta - costoTotal;
        const margenPct   = precioVenta > 0 ? (margenBruto / precioVenta) * 100 : null;
        const foodCostPct = precioVenta > 0 ? (costoTotal / precioVenta) * 100 : null;
        return {
          id: r.id,
          nombre: r.nombre,
          productoId: r.productoId,
          precioVenta,
          costoTotal: Math.round(costoTotal * 100) / 100,
          margenBruto: precioVenta > 0 ? Math.round(margenBruto * 100) / 100 : null,
          margenPct:   margenPct != null ? Math.round(margenPct * 10) / 10 : null,
          foodCostPct: foodCostPct != null ? Math.round(foodCostPct * 10) / 10 : null,
          incompleta: faltantes.length > 0,
          insumosSinCosto: faltantes,
          cobertura: {
            total: (r.ingredientes ?? []).length,
            conCosto: (r.ingredientes ?? []).length - faltantes.length,
          },
        };
      });

    const totalProductos = resumen.length;
    const conCostoCompleto = resumen.filter((r: any) => !r.incompleta).length;

    return NextResponse.json({
      resumen,
      cobertura: { total: totalProductos, completos: conCostoCompleto, pendientes: totalProductos - conCostoCompleto },
    });
  } catch { return NextResponse.json({ error: "Error al calcular costos" }, { status: 500 }); }
}
