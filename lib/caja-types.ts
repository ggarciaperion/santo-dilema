// ============================================================
// CAJA TYPES — Santo Dilema Fase 3
// Apertura, Cierre, Movimientos, Conciliación
// ============================================================

export type CajaEstado = "abierta" | "cerrada";

export type MovimientoCajaTipo =
  | "aporte_propietario"
  | "retiro_propietario"
  | "ingreso_extraordinario"
  | "salida_extraordinaria"
  | "transferencia_interna"
  | "ajuste"
  | "deposito_banco";

export type MedioCaja =
  | "efectivo"
  | "yape"
  | "plin"
  | "transferencia"
  | "tarjeta"
  | "otros";

export const MEDIOS_CAJA: MedioCaja[] = ["efectivo", "yape", "plin", "transferencia", "tarjeta", "otros"];

export interface CajaCierreData {
  fondoInicial:            number;
  totalVendido:            number;   // ventas no canceladas
  totalCobrado:            number;   // sum of payments received
  cobradoPorMedio:         Record<string, number>;  // by payment method
  comprasPagadas:          number;   // compras pagadas en esta jornada
  gastosPagados:           number;   // gastos pagados en esta jornada
  devoluciones:            number;   // devoluciones (refunds)
  ingresosExtraordinarios: number;
  retiros:                 number;
  efectivoEsperado:        number;   // computed: fondoInicial + cobrado efectivo - pagos efectivo - retiros
  efectivoContado:         number;   // entered by cashier
  diferencia:              number;   // efectivoContado - efectivoEsperado
  justificacionDiferencia?: string;  // required when diferencia != 0
  responsable:             string;
  fechaCierre:             string;   // ISO
}

export interface CajaAuditEntry {
  ts:     string;
  event:  string;
  actor?: string;
  meta?:  Record<string, unknown>;
}

export interface Caja {
  id:                     string;    // "CAJA-YYYYMMDD-NNN"
  fechaComercial:         string;    // "YYYY-MM-DD" Lima timezone
  fechaApertura:          string;    // ISO timestamp
  fechaCierre?:           string;    // ISO timestamp
  responsableApertura:    string;
  responsableCierre?:     string;
  fondoInicial:           number;    // S/ efectivo al abrir
  estado:                 CajaEstado;
  observacionesApertura?: string;
  observacionesCierre?:   string;
  cierre?:                CajaCierreData;
  idempotencyKey:         string;
  auditTrail:             CajaAuditEntry[];
  createdAt:              string;
  updatedAt:              string;
}

export interface MovimientoCaja {
  id:                   string;
  cajaId:               string;
  fechaComercial:       string;   // Lima date YYYY-MM-DD
  fechaEfectiva:        string;   // ISO — real timestamp of operation
  tipo:                 MovimientoCajaTipo;
  importe:              number;   // always positive; direction inferred from tipo
  medioOrigen?:         MedioCaja;
  medioDestino?:        MedioCaja;
  referencia?:          string;   // bank ref, operation code, etc.
  responsable:          string;
  motivo:               string;
  operacionRelacionada?: string;  // linked venta/compra/gasto id
  idempotencyKey:       string;
  auditTrail:           CajaAuditEntry[];
  createdAt:            string;
}

export interface ConciliacionMedio {
  id:                   string;
  cajaId:               string;
  medio:                MedioCaja;
  fechaComercial:       string;
  importeEsperado:      number;   // from ventas + movimientos
  importeVerificado?:   number;   // entered by user
  diferencia?:          number;   // importeVerificado - importeEsperado
  estado:               "pendiente" | "conciliado" | "discrepancia";
  fechaVerificacion?:   string;
  responsable?:         string;
  notas?:               string;
  idempotencyKey:       string;
  createdAt:            string;
  updatedAt:            string;
}

// ── Helpers ─────────────────────────────────────────────────────────────────

/** Tipos de movimiento que incrementan el saldo del medio. */
export const MOVIMIENTOS_ENTRADA: Set<MovimientoCajaTipo> = new Set([
  "aporte_propietario",
  "ingreso_extraordinario",
]);

/** Tipos que reducen el saldo del medio. */
export const MOVIMIENTOS_SALIDA: Set<MovimientoCajaTipo> = new Set([
  "retiro_propietario",
  "salida_extraordinaria",
  "deposito_banco",
]);

/** Tipos que mueven entre medios (no afectan totales netos). */
export const MOVIMIENTOS_TRANSFERENCIA: Set<MovimientoCajaTipo> = new Set([
  "transferencia_interna",
  "ajuste",
]);

/**
 * Extract the Lima commercial date from a date string.
 * - If input is already YYYY-MM-DD (commercial date), return it unchanged.
 *   This prevents the UTC-midnight bug: new Date("2026-12-23") parses as
 *   UTC midnight, then shifts to Lima (UTC-5) → 2026-12-22 (WRONG).
 * - If input is an ISO timestamp with time component, convert to Lima time.
 */
export function limaDateFromISO(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  return new Date(iso).toLocaleString("sv-SE", { timeZone: "America/Lima" }).slice(0, 10);
}

export function limaDateNow(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
}
