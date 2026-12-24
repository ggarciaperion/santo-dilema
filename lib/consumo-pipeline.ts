// lib/consumo-pipeline.ts
// Shared consumption pipeline — called by ventas/route.ts and the recovery endpoint.
// Fully idempotent: re-running for the same sale is safe.
//
// Recovery correctness (OBJ 5 / Bloque 1 fix):
//   When a kardex movement already exists for a sale (dup returned from atomic lock),
//   we use the CPP from THAT movement — not the current insumo CPP — for history.
//   This guarantees immutability even when CPP changes between the sale and recovery.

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

    // Single computation: quantities and structure from receta
    const consumoResult = calcularConsumo(receta, item.qty, insumoMap);

    // Track actual CPP used per ingredient (from kardex movement or dup)
    // This is the key for recovery correctness: use ORIGINAL CPP, not current.
    const actualCppByIdemKey = new Map<string, number>();

    for (const detalle of consumoResult.ingredientes) {
      const cantTotal = detalle.cantidadTotal;
      if (cantTotal <= 0) continue;

      const idemKey = `${sale.id}-L${lineIdx}-${item.id}-${detalle.insumoId}`;

      const atomicResult = await (storage as any).atomicKardexAndInsumoUpdate(
        detalle.insumoId,
        (insumo: any, kardex: any[]) => {
          const dup = kardex.find((m: any) => m.idempotencyKey === idemKey);
          // Duplicate found: return it so we can extract original CPP for history
          if (dup) return { duplicate: dup };

          const stockAnterior   = insumo.stockActual ?? 0;
          const consumoEfectivo = Math.min(cantTotal, stockAnterior);
          const stockPosterior  = stockAnterior - consumoEfectivo;

          if (cantTotal > stockAnterior) {
            incidencias.push(`stock_insuficiente:${insumo.nombre}:req=${cantTotal.toFixed(4)},avail=${stockAnterior.toFixed(4)}`);
          }

          const cpp = insumo.costoPromedioPonderado ?? 0;
          return {
            movimiento: {
              id:                `kx-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              insumoId:          detalle.insumoId,
              insumoNombre:      insumo.nombre,
              tipo:              "consumo",
              cantidad:          consumoEfectivo,
              cantidadRequerida: cantTotal,
              unidad:            insumo.unidadBase,
              costoUnitario:     cpp,
              costoTotal:        consumoEfectivo * cpp,
              stockAnterior,
              stockPosterior,
              usuario:           "sistema",
              motivo:            `Venta ${sale.id} L${lineIdx} ${item.id} x${item.qty}`,
              operacionId:       sale.id,
              idempotencyKey:    idemKey,
              fecha:             sale.fecha,
              createdAt:         new Date().toISOString(),
            },
            insumoUpdates: { stockActual: stockPosterior },
          };
        },
      );

      if (atomicResult?.error) {
        incidencias.push(`error_atomico:${detalle.insumoId}:${atomicResult.error.message}`);
      }

      // Record the actual CPP used — from dup (original) or new movement (current)
      const usedMov = atomicResult?.duplicate ?? atomicResult?.movimiento;
      if (usedMov) {
        actualCppByIdemKey.set(idemKey, usedMov.costoUnitario ?? detalle.cppAplicado);
      }
    }

    // Build ingredient cost details using actual CPP (recovery-safe)
    const ingredientesConCppReal = consumoResult.ingredientes.map(ing => {
      const idemKey   = `${sale.id}-L${lineIdx}-${item.id}-${ing.insumoId}`;
      const actualCpp = actualCppByIdemKey.get(idemKey) ?? ing.cppAplicado;
      const costoIng  = +(ing.cantidadTotal * actualCpp).toFixed(6);
      return { ...ing, cppAplicado: actualCpp, costoIngrediente: costoIng };
    });

    const costoIngredientesReal = ingredientesConCppReal
      .filter(i => !i.esEmpaque)
      .reduce((s, i) => s + i.costoIngrediente, 0);
    const costoEmpaqueReal = ingredientesConCppReal
      .filter(i => i.esEmpaque)
      .reduce((s, i) => s + i.costoIngrediente, 0);
    const costoTotalReal    = costoIngredientesReal + costoEmpaqueReal;
    const costoUnitarioReal = item.qty > 0 ? costoTotalReal / item.qty : 0;

    costoItems.push({
      lineIdx,
      productoId:        consumoResult.productoId,
      qty:               consumoResult.qtyVendidas,
      recetaId:          consumoResult.recetaId,
      recetaVersion:     consumoResult.recetaVersion,
      rendimiento:       consumoResult.rendimiento,
      mermaEstandar:     consumoResult.mermaEstandar,
      costoUnitario:     +costoUnitarioReal.toFixed(6),
      costoTotal:        +costoTotalReal.toFixed(6),
      costoIngredientes: +costoIngredientesReal.toFixed(6),
      costoEmpaque:      +costoEmpaqueReal.toFixed(6),
      ingredientes:      ingredientesConCppReal,
      incompleta:        consumoResult.incompleta,
      motivoIncompleta:  consumoResult.motivoIncompleta,
    });
  }

  // Upsert historical cost snapshot — only if no existing record (immutable)
  const existing = (await storage.getCostosHistorico()).find((x: any) => x.ventaId === sale.id);
  if (!existing) {
    await storage.saveCostoHistorico({
      id:          `ch-${sale.id}`,
      ventaId:     sale.id,
      fecha:       sale.fecha,
      items:       costoItems,
      totalCosto:  +costoItems.reduce((s, x) => s + (x.costoTotal ?? 0), 0).toFixed(6),
      incidencias: incidencias.length > 0 ? incidencias : undefined,
      createdAt:   new Date().toISOString(),
    });
  }
  // If record already exists (recovery run), do NOT overwrite — history is immutable.

  // If there are incidencias in this run and history was just saved, that's acceptable.
  // The incidencias are stored in the queue record, not the history.
  if (incidencias.length > 0) {
    throw new Error(`consumo_incompleto:${incidencias.join("|")}`);
  }
}
