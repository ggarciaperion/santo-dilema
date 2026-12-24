// ============================================================
// Tipos para Compras, Gastos, Proveedores y Cuentas por Pagar
// Santo Dilema — Fase 1B
// ============================================================

import { limaDateKey, limaDateISO } from "./sales-types";

// ── Proveedor ─────────────────────────────────────────────────────────────────

export type ProveedorCategoria =
  | "insumos-carnes"
  | "insumos-vegetales"
  | "insumos-bebidas"
  | "insumos-envases"
  | "servicios"
  | "marketing"
  | "tecnologia"
  | "otros";

export interface Proveedor {
  id: string;
  ruc?: string;
  razonSocial: string;
  nombreComercial?: string;
  contacto?: string;
  telefono?: string;
  whatsapp?: string;
  email?: string;
  direccion?: string;
  categoria: ProveedorCategoria;
  condicionPago: "contado" | "credito" | "mixto";
  diasCredito?: number;              // días de crédito cuando aplica
  observaciones?: string;
  activo: boolean;
  createdAt: string;
  updatedAt: string;
}

// ── Unidades de medida ────────────────────────────────────────────────────────

export type UnidadMedida =
  | "kg"      // kilogramo
  | "g"       // gramo
  | "l"       // litro
  | "ml"      // mililitro
  | "und"     // unidad
  | "paq"     // paquete
  | "caj"     // caja
  | "doc"     // docena
  | "bolsa"
  | "saco"
  | "balde"
  | "otro";

export const UNIDAD_LABEL: Record<UnidadMedida, string> = {
  kg: "Kilogramo",
  g: "Gramo",
  l: "Litro",
  ml: "Mililitro",
  und: "Unidad",
  paq: "Paquete",
  caj: "Caja",
  doc: "Docena",
  bolsa: "Bolsa",
  saco: "Saco",
  balde: "Balde",
  otro: "Otro",
};

// ── Línea de item en una compra ───────────────────────────────────────────────

export interface CompraItem {
  id: string;             // línea ID (para edición)
  insumoId?: string;      // referencia a supply existente (opcional)
  nombre: string;         // nombre del insumo
  categoria?: string;     // categoría del insumo
  cantidad: number;
  unidad: UnidadMedida;
  precioUnitario: number; // con precisión suficiente (ej. 4 decimales)
  descuento?: number;     // descuento en S/ sobre la línea
  importe: number;        // cantidad * precioUnitario - descuento, redondeado a 2 dec
}

// ── Tipos de comprobante ──────────────────────────────────────────────────────

export type TipoComprobante =
  | "factura"
  | "boleta"
  | "recibo-honorarios"
  | "recibo-servicios"
  | "ticket"
  | "sin-comprobante"
  | "otro";

export const TIPO_COMPROBANTE_LABEL: Record<TipoComprobante, string> = {
  "factura": "Factura",
  "boleta": "Boleta",
  "recibo-honorarios": "Recibo por Honorarios",
  "recibo-servicios": "Recibo de Servicios",
  "ticket": "Ticket",
  "sin-comprobante": "Sin comprobante",
  "otro": "Otro",
};

// ── Comprobante adjunto ────────────────────────────────────────────────────────

export interface ComprobanteCompra {
  tipo: TipoComprobante;
  serie?: string;
  numero?: string;
  fechaEmision?: string;         // YYYY-MM-DD
  rucEmisor?: string;
  razonSocialEmisor?: string;
  baseImponible?: number;        // base imponible en S/
  igv?: number;                  // IGV en S/
  otrosConceptos?: number;
  total?: number;
  archivoUrl?: string;           // URL en Cloudinary (u otro)
  archivoNombre?: string;
}

// ── Medios de pago ─────────────────────────────────────────────────────────────

export type MedioPago = "efectivo" | "yape" | "plin" | "transferencia" | "tarjeta" | "otros";

export const MEDIO_PAGO_LABEL: Record<MedioPago, string> = {
  efectivo: "Efectivo",
  yape: "Yape",
  plin: "Plin",
  transferencia: "Transferencia",
  tarjeta: "Tarjeta",
  otros: "Otros",
};

// ── Estado de pago de obligación ──────────────────────────────────────────────

export type EstadoPago = "pendiente" | "parcial" | "pagado" | "vencido" | "cancelado";

// ── Pago de obligación ────────────────────────────────────────────────────────

export interface PagoObligacion {
  id: string;
  obligacionId: string;          // ID de Compra o Gasto
  obligacionTipo: "compra" | "gasto";
  importe: number;               // importe aplicado en S/
  medio: MedioPago;
  referencia?: string;
  nota?: string;
  idempotencyKey: string;
  createdAt: string;
  createdBy: string;
}

// ── Compra ────────────────────────────────────────────────────────────────────

export interface Compra {
  id: string;
  idempotencyKey: string;

  proveedorId?: string;
  proveedorNombre: string;        // desnormalizado para historial
  proveedorRuc?: string;

  fecha: string;                  // YYYY-MM-DD (fecha de compra, hora Lima)
  items: CompraItem[];

  subtotal: number;               // suma de importes
  descuentoTotal?: number;
  total: number;                  // subtotal - descuentoTotal

  comprobante?: ComprobanteCompra;

  // Pago y crédito
  modalidadPago: "contado" | "credito";
  fechaVencimiento?: string;      // cuando modalidad = credito, YYYY-MM-DD
  totalPagado: number;
  saldoPendiente: number;
  estadoPago: EstadoPago;

  observaciones?: string;
  cancelada: boolean;
  cancelReason?: string;
  canceledAt?: string;

  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

// ── Categorías de gastos ──────────────────────────────────────────────────────

export type CategoriaGasto =
  | "alquiler"
  | "electricidad"
  | "agua"
  | "gas"
  | "internet"
  | "telefonia"
  | "publicidad"
  | "sueldos"
  | "movilidad"
  | "delivery-tercero"
  | "limpieza"
  | "mantenimiento"
  | "contabilidad"
  | "comisiones-bancarias"
  | "software"
  | "otros";

export const CATEGORIA_GASTO_LABEL: Record<CategoriaGasto, string> = {
  alquiler: "Alquiler",
  electricidad: "Electricidad",
  agua: "Agua",
  gas: "Gas",
  internet: "Internet",
  telefonia: "Telefonía",
  publicidad: "Publicidad",
  sueldos: "Sueldos",
  movilidad: "Movilidad",
  "delivery-tercero": "Delivery tercerizado",
  limpieza: "Limpieza",
  mantenimiento: "Mantenimiento",
  contabilidad: "Contabilidad",
  "comisiones-bancarias": "Comisiones bancarias",
  software: "Software y suscripciones",
  otros: "Otros",
};

// ── Gasto ─────────────────────────────────────────────────────────────────────

export interface Gasto {
  id: string;
  idempotencyKey: string;

  fecha: string;                  // YYYY-MM-DD (hora Lima)
  categoria: CategoriaGasto;
  concepto: string;               // descripción del gasto

  proveedorId?: string;
  proveedorNombre?: string;

  importe: number;
  comprobante?: ComprobanteCompra;

  modalidadPago: "contado" | "credito";
  medio?: MedioPago;              // cuando es contado
  fechaVencimiento?: string;
  totalPagado: number;
  saldoPendiente: number;
  estadoPago: EstadoPago;

  recurrente: boolean;
  frecuencia?: "mensual" | "semanal" | "quincenal" | "anual";

  observaciones?: string;
  cancelado: boolean;
  cancelReason?: string;
  canceledAt?: string;

  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

// ── Request types ─────────────────────────────────────────────────────────────

export interface CreateProveedorRequest {
  ruc?: string;
  razonSocial: string;
  nombreComercial?: string;
  contacto?: string;
  telefono?: string;
  whatsapp?: string;
  email?: string;
  direccion?: string;
  categoria?: ProveedorCategoria;
  condicionPago?: "contado" | "credito" | "mixto";
  diasCredito?: number;
  observaciones?: string;
}

export interface CreateCompraRequest {
  idempotencyKey: string;
  proveedorId?: string;
  proveedorNombre: string;
  proveedorRuc?: string;
  fecha: string;
  items: Omit<CompraItem, "id">[];
  comprobante?: Partial<ComprobanteCompra>;
  modalidadPago: "contado" | "credito";
  fechaVencimiento?: string;
  medio?: MedioPago;              // si es contado y se paga al momento
  observaciones?: string;
}

export interface CreateGastoRequest {
  idempotencyKey: string;
  fecha: string;
  categoria: CategoriaGasto;
  concepto: string;
  proveedorId?: string;
  proveedorNombre?: string;
  importe: number;
  comprobante?: Partial<ComprobanteCompra>;
  modalidadPago: "contado" | "credito";
  medio?: MedioPago;
  fechaVencimiento?: string;
  recurrente?: boolean;
  frecuencia?: "mensual" | "semanal" | "quincenal" | "anual";
  observaciones?: string;
}

export interface AddPagoObligacionRequest {
  idempotencyKey: string;
  importe: number;
  medio: MedioPago;
  referencia?: string;
  nota?: string;
}

// ── Helpers de fecha Lima ─────────────────────────────────────────────────────

export function limaToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
}
