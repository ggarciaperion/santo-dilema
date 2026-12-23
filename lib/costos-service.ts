// lib/costos-service.ts
// Servicio centralizado de cálculo de costos de recetas.
// Usado por: /api/recetas2, /api/costos/resumen, /api/ventas
//
// Definición de cantidades:
//   Las cantidades en ingredientes representan consumo NETO (lo que llega al plato).
//   La merma se aplica como factor multiplicador sobre el bruto necesario:
//     cantidadBruta = cantidadNeta / (1 − mermaEstandar/100)
//   Ejemplo: 1000g neto con merma 20% → se necesitan 1250g brutos.

export interface InsumoRef {
  id: string;
  nombre: string;
  costoPromedioPonderado: number;
  categoria?: string;   // "empaque" | "ingrediente" | ...
  unidadBase?: string;
}

export interface IngredienteInput {
  insumoId: string;
  nombre?: string;
  cantidad: number;      // cantidad NETA (lo que va al plato)
  unidad?: string;
  factorConversion?: number; // qty * factor = unidades base
  esOpcional?: boolean;
}

export interface CostoRecetaResult {
  // Costo total del lote (antes de dividir por porciones)
  costoIngredientes: number;    // ingredientes no-empaque
  costoEmpaque: number;         // empaques y materiales de empaque
  costoPreparacion: number;     // total = ingredientes + empaque (incluye merma)

  // Por porción
  rendimiento: number;
  costoUnitario: number;        // costoPreparacion / rendimiento

  // Análisis de margen
  precioVenta: number | null;
  margenBruto: number | null;   // precioVenta − costoUnitario
  margenPct: number | null;     // margenBruto / precioVenta × 100
  foodCostPct: number | null;   // costoUnitario / precioVenta × 100

  // Metadatos
  mermaEstandar: number;
  incompleta: boolean;          // true si falta algún dato para calcular
  motivoIncompleta?: string;    // razón principal
  insumosSinCosto: string[];    // nombres de insumos sin CPP válido
  cobertura: { total: number; conCosto: number };
}

// Convierte merma% al factor de cantidad bruta necesaria.
// merma=0 → 1.0 (sin desperdicio)
// merma=20 → 1.25 (necesitas 25% más)
// merma≥100 → Infinity (inválido)
function mermaBrutoFactor(merma: number): number {
  if (merma <= 0) return 1;
  if (merma >= 100) return Infinity;
  return 1 / (1 - merma / 100);
}

function r4(n: number) { return Math.round(n * 10000) / 10000; }
function r2(n: number) { return Math.round(n * 100) / 100; }
function r1(n: number) { return Math.round(n * 10) / 10; }

export function calcularCostoReceta(
  ingredientes: IngredienteInput[],
  insumoMap: Map<string, InsumoRef>,
  opciones: {
    rendimiento?: number;
    mermaEstandar?: number;
    precioVenta?: number | null;
  } = {}
): CostoRecetaResult {
  const rendimiento = opciones.rendimiento ?? 1;
  const merma = opciones.mermaEstandar ?? 0;
  const precioVenta = opciones.precioVenta ?? null;

  // Validar rendimiento
  if (!Number.isFinite(rendimiento) || rendimiento <= 0) {
    return resultado0(rendimiento, merma, precioVenta, "rendimiento_invalido", ingredientes.length);
  }

  // Validar merma
  if (!Number.isFinite(merma) || merma < 0 || merma >= 100) {
    return resultado0(rendimiento, merma, precioVenta, "merma_invalida", ingredientes.length);
  }

  // Sin ingredientes obligatorios = incompleta
  const obligatorios = ingredientes.filter(i => !i.esOpcional);
  if (obligatorios.length === 0) {
    return resultado0(rendimiento, merma, precioVenta, "sin_ingredientes_obligatorios", 0);
  }

  const factor = mermaBrutoFactor(merma);
  let costoIngredientes = 0;
  let costoEmpaque = 0;
  const insumosSinCosto: string[] = [];

  for (const ing of obligatorios) {
    const insumo = insumoMap.get(ing.insumoId);
    if (!insumo) {
      insumosSinCosto.push(ing.nombre ?? ing.insumoId);
      continue;
    }
    const cpp = insumo.costoPromedioPonderado ?? 0;
    if (!Number.isFinite(cpp) || cpp <= 0) {
      insumosSinCosto.push(insumo.nombre ?? ing.insumoId);
      continue;
    }

    // Cantidad en unidades base = qty * factorConversion
    const cantBase = ing.cantidad * (ing.factorConversion ?? 1);
    // Cantidad bruta necesaria (con merma)
    const cantBruta = cantBase * factor;
    const costo = cantBruta * cpp;

    if (insumo.categoria === "empaque") {
      costoEmpaque += costo;
    } else {
      costoIngredientes += costo;
    }
  }

  const costoPreparacion = costoIngredientes + costoEmpaque;
  const costoUnitario = r4(costoPreparacion / rendimiento);
  const incompleta = insumosSinCosto.length > 0;

  let margenBruto: number | null = null;
  let margenPct: number | null = null;
  let foodCostPct: number | null = null;

  if (!incompleta && precioVenta != null && Number.isFinite(precioVenta) && precioVenta > 0) {
    margenBruto = r2(precioVenta - costoUnitario);
    margenPct = r1((margenBruto / precioVenta) * 100);
    foodCostPct = r1((costoUnitario / precioVenta) * 100);
  }

  return {
    costoIngredientes: r4(costoIngredientes),
    costoEmpaque: r4(costoEmpaque),
    costoPreparacion: r4(costoPreparacion),
    rendimiento,
    costoUnitario,
    precioVenta,
    margenBruto,
    margenPct,
    foodCostPct,
    mermaEstandar: merma,
    incompleta,
    motivoIncompleta: incompleta ? `Sin CPP: ${insumosSinCosto.join(", ")}` : undefined,
    insumosSinCosto,
    cobertura: { total: obligatorios.length, conCosto: obligatorios.length - insumosSinCosto.length },
  };
}

function resultado0(
  rendimiento: number, merma: number, precioVenta: number | null,
  motivo: string, totalIngs: number
): CostoRecetaResult {
  return {
    costoIngredientes: 0, costoEmpaque: 0, costoPreparacion: 0,
    rendimiento: Math.max(0, rendimiento), costoUnitario: 0,
    precioVenta, margenBruto: null, margenPct: null, foodCostPct: null,
    mermaEstandar: merma, incompleta: true, motivoIncompleta: motivo,
    insumosSinCosto: [motivo],
    cobertura: { total: totalIngs, conCosto: 0 },
  };
}

// ── Catálogo de productos activos (fuente de verdad para cobertura) ───────────
// Productos comercializables que deberían tener receta para análisis de costos.
// Excluye extras sueltos, bebidas, complementos y salsas (no tienen receta propia).
export const CATALOGO_PRODUCTOS_ACTIVOS = [
  { id: "pequeno-dilema",    nombre: "Pequeño Dilema",        precio: 22.00 },
  { id: "duo-dilema",        nombre: "Dúo Dilema",            precio: 34.00 },
  { id: "santo-pecado",      nombre: "Santo Pecado",          precio: 46.00 },
  { id: "ensalada-clasica",  nombre: "Clásica Fresh Bowl",    precio: 18.50 },
  { id: "ensalada-proteica", nombre: "César Power Bowl",      precio: 22.50 },
  { id: "ensalada-caesar",   nombre: "Protein Fit Bowl",      precio: 23.50 },
  { id: "ensalada-mediterranea", nombre: "Tuna Fresh Bowl",   precio: 23.50 },
  { id: "cobb-supreme-bowl", nombre: "Cobb Supreme Bowl",     precio: 22.50 },
  { id: "crispy-chicken-bowl", nombre: "Crispy Chicken Bowl", precio: 22.50 },
  { id: "pasta-power-bowl",  nombre: "Pasta Power Bowl",      precio: 22.50 },
  { id: "taco-duo",          nombre: "Dúo de Tacos",          precio: 24.90 },
  { id: "burger-duo",        nombre: "Dúo Mini Burgers",      precio: 19.90 },
  { id: "burger-trio",       nombre: "Trío Mini Burgers",     precio: 23.50 },
  { id: "combo-chiguan",     nombre: "Combo Chiguan",         precio: 20.00 },
  { id: "combo-perfecto",    nombre: "Combo Perfecto",        precio: 40.00 },
  { id: "combo-especial",    nombre: "Combo Especial",        precio: 42.00 },
  { id: "combo-alitas",      nombre: "Combo Alitas",          precio: 52.00 },
  { id: "combo-santo-dilema",nombre: "Combo Santo Dilema",    precio: 76.00 },
];

// Tabla de conversiones entre unidades (unidadCompra → unidadBase)
export const CONVERSION_UNIDADES: Record<string, number> = {
  "kg-g":    1000,
  "litro-ml": 1000,
  "l-ml":    1000,
  "docena-unidad": 12,
  "doc-und": 12,
  "g-g":     1,
  "ml-ml":   1,
  "unidad-unidad": 1,
  "und-und": 1,
};

export function convertirUnidad(cantidad: number, desde: string, hasta: string): number | null {
  if (desde === hasta) return cantidad;
  const key = `${desde.toLowerCase()}-${hasta.toLowerCase()}`;
  const factor = CONVERSION_UNIDADES[key];
  if (!factor) return null; // conversión desconocida
  return cantidad * factor;
}
