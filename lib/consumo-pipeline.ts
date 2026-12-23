// lib/consumo-pipeline.ts
// Shared consumption pipeline — called by ventas/route.ts and the recovery endpoint.
// Applies rendimiento, merma, and CPP at the moment of execution.
// Fully idempotent: re-running for the same sale is safe.

import { storage } from "@/lib/storage";
import { calcularConsumo } from "@/lib/consumo-service";

export async function consumirIngredientesPorVenta(sale: any): Promise<void> {
  const [recetas, insumos] = await Promise.all([
    storage.getRecetas2(),
    storage.getInsumos(),
  ]);

  const insumoMap = new Map(insumos.map((i: any) => [i.id, i]));

  // Map productoId → most recent active recipe
  const recetaByProducto = new Map<string, any>();
  for (const r of recetas) {
    if (r.estado === "inactivo" || !r.productoId) continue;
    const existing = recetaByProducto.get(r.productoId);
    if (!existing || r.updatedAt > existing.updatedAt) recetaByProducto.set(r.productoId, r);
  }

  const incidencias: string[] = [];
  const costoItems: any[] = [];

  for (let lineIdx = 0; lineIdx < sale.cart.length; lineIdx++) {
    const item   = sale.cart[lineIdx];
    const receta = recetaByProducto.get(item.id);

    if (!receta) {
      incidencias.push(`sin_receta:${item.id}`);
      costoItems.push({
        lineIdx, productoId: item.id, qty: item.qty,
        recetaId: null, costoUnitario: 0, costoTotal: 0,
        incompleta: true, motivoIncompleta: "sin_receta",
      });
      continue;
    }

    // Single computation: same numbers drive kardex AND cost history
    const consumoResult = calcularConsumo(receta, item.qty, insumoMap);

    for (const detalle of consumoResult.ingredientes) {
      const cantTotal = detalle.cantidadTotal;
      if (cantTotal <= 0) continue;

      const idemKey = `${sale.id}-L${lineIdx}-${item.id}-${detalle.insumoId}`;

      const atomicResult = await (storage as any).atomicKardexAndInsumoUpdate(
        detalle.insumoId,
        (insumo: any, kardex: any[]) => {
          const dup = kardex.find((m: any) => m.idempotencyKey === idemKey);
          if (dup) return { duplicate: dup };

          const stockAnterior   = insumo.stockActual ?? 0;
          const consumoEfectivo = Math.min(cantTotal, stockAnterior);
          const stockPosterior  = stockAnterior - consumoEfectivo;

          if (cantTotal > stockAnterior) {
            incidencias.push(`stock_insuficiente:${insumo.nombre}:req=${cantTotal.toFixed(4)},avail=${stockAnterior.toFixed(4)}`);
          }

          return {
            movimiento: {
              id:               `kx-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              insumoId:         detalle.insumoId,
              insumoNombre:     insumo.nombre,
              tipo:             "consumo",
              cantidad:         consumoEfectivo,
              cantidadRequerida: cantTotal,
              unidad:           insumo.unidadBase,
              costoUnitario:    insumo.costoPromedioPonderado ?? 0,
              costoTotal:       consumoEfectivo * (insumo.costoPromedioPonderado ?? 0),
              stockAnterior,
              stockPosterior,
              usuario:          "sistema",
              motivo:           `Venta ${sale.id} L${lineIdx} ${item.id} x${item.qty}`,
              operacionId:      sale.id,
              idempotencyKey:   idemKey,
              fecha:            sale.fecha,
              createdAt:        new Date().toISOString(),
            },
            insumoUpdates: { stockActual: stockPosterior },
          };
        },
      );

      if (atomicResult?.error) {
        incidencias.push(`error_atomico:${detalle.insumoId}:${atomicResult.error.message}`);
      }
    }

    costoItems.push({
      lineIdx,
      productoId:        consumoResult.productoId,
      qty:               consumoResult.qtyVendidas,
      recetaId:          consumoResult.recetaId,
      recetaVersion:     consumoResult.recetaVersion,
      rendimiento:       consumoResult.rendimiento,
      mermaEstandar:     consumoResult.mermaEstandar,
      costoUnitario:     consumoResult.costoUnitario,
      costoTotal:        consumoResult.costoTotal,
      costoIngredientes: consumoResult.costoIngredientes,
      costoEmpaque:      consumoResult.costoEmpaque,
      ingredientes:      consumoResult.ingredientes,
      incompleta:        consumoResult.incompleta,
      motivoIncompleta:  consumoResult.motivoIncompleta,
    });
  }

  // Upsert historical cost snapshot (idempotent — same id overwrites)
  const existing = (await storage.getCostosHistorico()).find((x: any) => x.ventaId === sale.id);
  if (!existing) {
    await storage.saveCostoHistorico({
      id:          `ch-${sale.id}`,
      ventaId:     sale.id,
      fecha:       sale.fecha,
      items:       costoItems,
      totalCosto:  costoItems.reduce((s, x) => s + (x.costoTotal ?? 0), 0),
      incidencias: incidencias.length > 0 ? incidencias : undefined,
      createdAt:   new Date().toISOString(),
    });
  }
  // If record already exists (recovery run), do NOT overwrite — it must be immutable.
}
