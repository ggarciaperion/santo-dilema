// lib/consumo-service.ts
// Centralized computation of ingredient consumption + cost per sale.
// SINGLE SOURCE OF TRUTH: the same numbers feed kardex deductions AND
// the cost-history snapshot. No divergence possible.
//
// Formula for each ingredient:
//   cantBase        = ing.cantidad × factorConversion          (batch total, base units)
//   cantBruta       = cantBase  / (1 − merma/100)             (bruto por batch)
//   cantPorPorcion  = cantBruta / rendimiento                  (bruto por porción)
//   cantTotal       = cantPorPorcion × qtyVendidas             (total a descontar)
//
// Empaques follow the same formula: they are defined per BATCH and
// divided by rendimiento to get the per-portion usage.

export interface IngredienteConsumoDetalle {
  insumoId:         string;
  nombre:           string;
  cantidadNeta:     number;   // per portion, net (before merma)
  cantidadBruta:    number;   // per portion, gross (after merma)
  cantidadTotal:    number;   // for all units sold
  unidad:           string;
  cppAplicado:      number;   // CPP at time of sale
  costoIngrediente: number;   // cantidadTotal × cppAplicado
  esEmpaque:        boolean;
}

export interface ConsumoRecetaResult {
  productoId:        string;
  recetaId:          string;
  recetaVersion:     string;  // receta.updatedAt — for audit trail
  rendimiento:       number;
  mermaEstandar:     number;
  qtyVendidas:       number;
  ingredientes:      IngredienteConsumoDetalle[];
  costoIngredientes: number;
  costoEmpaque:      number;
  costoUnitario:     number;  // total cost / qtyVendidas
  costoTotal:        number;
  incompleta:        boolean;
  motivoIncompleta?: string;
}

export function calcularConsumo(
  receta: any,
  qtyVendidas: number,
  insumoMap: Map<string, any>,
): ConsumoRecetaResult {
  const rendimiento   = Number(receta.rendimiento ?? 1);
  const merma         = Number(receta.mermaEstandar ?? 0);
  const mermaFactor   = merma > 0 && merma < 100 ? 1 / (1 - merma / 100) : 1;

  // Fix: empty recipe must be flagged incompleta (not silently return costo=0 / incompleta=false)
  if (!receta.ingredientes?.length) {
    return {
      productoId:        receta.productoId ?? receta.id,
      recetaId:          receta.id,
      recetaVersion:     receta.updatedAt ?? "",
      rendimiento,
      mermaEstandar:     merma,
      qtyVendidas,
      ingredientes:      [],
      costoIngredientes: 0,
      costoEmpaque:      0,
      costoUnitario:     0,
      costoTotal:        0,
      incompleta:        true,
      motivoIncompleta:  "receta_sin_ingredientes",
    };
  }

  const ingredientes: IngredienteConsumoDetalle[] = [];
  let costoIngredientes = 0;
  let costoEmpaque      = 0;
  let incompleta        = false;
  let motivoIncompleta: string | undefined;

  for (const ing of receta.ingredientes ?? []) {
    if (ing.esOpcional) continue;

    const insumo  = insumoMap.get(ing.insumoId) as any;
    const cpp     = insumo?.costoPromedioPonderado ?? 0;

    // --- quantity pipeline ------------------------------------------------
    const cantBase       = ing.cantidad * (ing.factorConversion ?? 1);
    const cantBruta      = cantBase * mermaFactor;          // per batch
    const cantPorPorcion = cantBruta / rendimiento;         // ← rendimiento applied here
    const cantTotal      = cantPorPorcion * qtyVendidas;
    // -----------------------------------------------------------------------

    if (!insumo || cpp <= 0) {
      incompleta       = true;
      motivoIncompleta = `Sin CPP: ${ing.nombre ?? ing.insumoId}`;
    }

    const costoIng = cantTotal * cpp;
    const esEmpaque = insumo?.categoria === "empaque";
    if (esEmpaque) costoEmpaque      += costoIng;
    else           costoIngredientes += costoIng;

    ingredientes.push({
      insumoId:         ing.insumoId,
      nombre:           ing.nombre ?? insumo?.nombre ?? ing.insumoId,
      cantidadNeta:     +(cantBase   / rendimiento).toFixed(6),
      cantidadBruta:    +cantPorPorcion.toFixed(6),
      cantidadTotal:    +cantTotal.toFixed(6),
      unidad:           insumo?.unidadBase ?? ing.unidad ?? "",
      cppAplicado:      cpp,
      costoIngrediente: +costoIng.toFixed(6),
      esEmpaque,
    });
  }

  const costoTotal   = costoIngredientes + costoEmpaque;
  const costoUnitario = qtyVendidas > 0 ? costoTotal / qtyVendidas : 0;

  return {
    productoId:        receta.productoId ?? receta.id,
    recetaId:          receta.id,
    recetaVersion:     receta.updatedAt ?? "",
    rendimiento,
    mermaEstandar:     merma,
    qtyVendidas,
    ingredientes,
    costoIngredientes: +costoIngredientes.toFixed(6),
    costoEmpaque:      +costoEmpaque.toFixed(6),
    costoUnitario:     +costoUnitario.toFixed(6),
    costoTotal:        +costoTotal.toFixed(6),
    incompleta,
    motivoIncompleta,
  };
}
