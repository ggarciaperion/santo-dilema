// ============================================================
// SALES TYPES — Santo Dilema Fase 1A
// Venta Rápida (POS) + Pagos + Comprobantes simulados
// ============================================================

export type SaleChannel = "whatsapp" | "web" | "presencial";
export type DeliveryModality = "recojo" | "delivery-centro" | "delivery-alrededores";
export type PaymentState = "pendiente" | "parcial" | "pagado" | "reembolsado";
export type SaleStatus = "abierta" | "confirmada" | "cancelada";
export type PaymentMethod = "efectivo" | "yape" | "plin" | "transferencia" | "tarjeta" | "otros";
export type ComprobanteType = "boleta" | "factura" | "nota-credito";
export type ComprobanteState = "pendiente" | "emitido" | "rechazado" | "baja" | "simulado";
// Modalidad de comprobante (drives UI + validation)
export type ComprobanteModalidad = "simple" | "dni" | "empresarial" | "dividir";
// Estado de facturación de la venta (independent from paymentState)
export type BillingStatus =
  | "pendiente"              // no comprobantes emitidos
  | "parcial"               // some amount documented, rest pending
  | "documentada"           // full amount covered by active comprobantes
  | "pendiente_confirmacion"// comprobante en estado "pendiente" (nubefact timeout)
  | "incidencia";           // comprobante rechazado o con error

// Admin delivery costs (confirmed by owner — different from web checkout)
export const ADMIN_DELIVERY_COSTS: Record<DeliveryModality, number> = {
  "recojo": 0,
  "delivery-centro": 0,
  "delivery-alrededores": 5.00,
};

// Tax config — parameterized by period, NOT hardcoded
// IMPORTANTE: "confirmed" debe ser true para habilitar emisión real con Nubefact.
// No marcar como confirmed sin validación del contador y los requisitos formales.
export interface TaxPeriodConfig {
  desde: string;        // ISO date inclusive (YYYY-MM-DD)
  hasta: string | null; // ISO date inclusive, null = vigente hasta nuevo período
  regimen: string;
  tasaIgv: number | null; // null = no confirmado, bloquea emisión real
  confirmed: boolean;     // false = período no confirmado con contador, bloquea emisión real
  nota: string;
}

export const TAX_CONFIG: TaxPeriodConfig[] = [
  {
    desde: "2024-01-01",
    hasta: "2026-10-31",
    regimen: "pendiente-confirmar",
    tasaIgv: null,
    confirmed: false,
    nota: "Régimen pendiente confirmación del contador. Emisión real desactivada.",
  },
  {
    // Ley 31556 (publicada 2022-07-14) y Ley 32219 (prorroga 2024).
    // Beneficio para restaurantes, hoteles y alojamientos turísticos:
    //   2026: IGV 8% + IPM 2.5% = tasa efectiva total 10.5%
    // Requisitos: estar inscrito en el Registro Nacional de Establecimientos de Hospedaje
    // o ser restaurante/cafetería/bar/similares según clasificación SUNAT.
    // Fuente: https://orientacion.sunat.gob.pe/reduccion-del-igv-para-restaurantes-hoteles-y-alojamiento-turisticos-1
    // IMPORTANTE: confirmed=false hasta que contador valide que Santo Dilema califica.
    desde: "2026-11-01",
    hasta: "2026-12-31",
    regimen: "Beneficio restaurantes — Ley 31556 / Ley 32219",
    tasaIgv: 0.105, // 8% IGV + 2.5% IPM = 10.5% total
    confirmed: false,
    nota: "IGV 8% + IPM 2.5% = 10.5% total. Ley 31556 (restaurantes/hoteles). Pendiente confirmación formal del contador que Santo Dilema califica.",
  },
  {
    // 2027: IGV 12% + IPM 3% = 15% total (según cronograma Ley 31556/32219).
    // NO activar hasta que el contador confirme vigencia y cumplimiento de requisitos.
    desde: "2027-01-01",
    hasta: "2027-12-31",
    regimen: "Beneficio restaurantes — Ley 31556 / Ley 32219",
    tasaIgv: 0.15, // 12% IGV + 3% IPM = 15% total
    confirmed: false,
    nota: "IGV 12% + IPM 3% = 15% total para 2027. Ley 31556/32219. NO activar sin confirmación del contador.",
  },
  {
    // Catch-all para 2028 en adelante — evita aplicar silenciosamente la tasa de 2027.
    // Actualizar con la tasa correcta cuando el contador confirme el régimen para ese año.
    desde: "2028-01-01",
    hasta: null,
    regimen: "Por confirmar",
    tasaIgv: null,
    confirmed: false,
    nota: "Período no configurado. Confirmar tasa y régimen con contador antes de emitir comprobantes.",
  },
];

export function getTaxConfigForDate(fecha: string): TaxPeriodConfig {
  const cfg = TAX_CONFIG.find(
    (c) => c.desde <= fecha && (c.hasta === null || c.hasta >= fecha)
  );
  return cfg ?? TAX_CONFIG[TAX_CONFIG.length - 1];
}

export function getCurrentTaxConfig(): TaxPeriodConfig {
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
  return getTaxConfigForDate(today);
}

// Lima timezone helpers
export function limaDateKey(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" }).replace(/-/g, "");
}

export function limaDateISO(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
}

// Cart item in a sale (mirrors OrderItem from checkout)
// Per-unit customization (Fase 5 — per-unit modal)
export interface UnitConfig {
  selections: Record<string, string>; // slotKey → optionId (e.g. taco1 → "santo-crujiente")
  extras?: string[];   // paid extra IDs for this unit
  notes?: string;      // per-unit notes
}

export interface SaleCartItem {
  id: string;        // product id
  name: string;
  price: number;     // per-unit price (includes extras averaged across units)
  qty: number;
  commercialCode?: string; // SD-01..SD-25 — used as codigo in Nubefact item lines
  unitConfigs?: UnitConfig[]; // per-unit customization (length === qty)
  // Legacy flat fields — kept for backward compat with historical sales
  salsas?: string[];
  extras?: string[];
  notes?: string;
  discount?: number; // % discount authorized by admin
}

// Payment applied to a sale (supports partial / combined payments)
export interface SalePayment {
  id: string;
  saleId: string;
  method: PaymentMethod;
  amount: number;        // importe aplicado a la venta (cents / 100)
  importeRecibido?: number; // efectivo entregado por el cliente (puede ser mayor)
  vuelto?: number;       // cambio devuelto al cliente (efectivo only)
  referencia?: string;   // operation code for Yape/Plin/transfer
  nota?: string;
  idempotencyKey: string; // prevent double-registration
  createdAt: string;
  createdBy?: string;
}

// Audit trail entry
export interface SaleAuditEntry {
  ts: string;
  event: string;
  actor?: string;
  meta?: Record<string, unknown>;
}

// Main Sale entity
export interface Sale {
  id: string;             // "VENTA-YYYYMMDD-NNN"
  correlativo: number;    // daily auto-increment
  idempotencyKey: string; // client-generated UUID to prevent double-create

  // Channel & client
  channel: SaleChannel;
  clienteName: string;
  clientePhone?: string;
  clienteAddress?: string;
  clienteDni?: string;    // for mock boleta
  clienteRuc?: string;    // for mock factura
  clienteRazonSocial?: string;
  clienteEmail?: string;
  requiereFactura?: boolean;

  // Delivery
  deliveryModality: DeliveryModality;
  deliveryCost: number;

  // Cart
  cart: SaleCartItem[];
  totalItems: number;
  subtotal: number;        // sum of cart items (before delivery)
  couponCode?: string;
  couponDiscount?: number; // amount off (not %)
  totalPrice: number;      // subtotal + deliveryCost - couponDiscount (recalc server-side)

  // Web order link (optional)
  orderId?: string;      // links to pedido from web checkout (prevents duplicate sales)

  // State
  status: SaleStatus;
  cancelReason?: string;
  cancelledAt?: string;

  // Payment
  paymentState: PaymentState;
  totalPaid: number;       // sum of SalePayment.amount
  saldoPendiente: number;  // totalPrice - totalPaid

  // Comprobante — una venta puede tener múltiples comprobantes (p.ej. división de viáticos)
  comprobanteId?: string;    // legacy: primer comprobante emitido
  billingStatus?: BillingStatus;

  // Commercial date (Lima timezone, YYYY-MM-DD)
  fecha?: string;

  // Audit
  auditTrail: SaleAuditEntry[];
  createdAt: string;
  updatedAt: string;
}

// ============================================================
// MOCK COMPROBANTE (simulación sin validez tributaria)
// ============================================================

export interface MockComprobante {
  id: string;
  saleId: string;
  idempotencyKey?: string;  // client-provided, per comprobante (new in 4B)
  tipo: ComprobanteType;
  modalidad?: ComprobanteModalidad;  // "simple" | "dni" | "empresarial"
  serie: string;        // "B001-SIM" | "F001-SIM" (mock) | "B001" | "F001" (nubefact)
  numero: number;
  estado: ComprobanteState;

  emisorNombre: string;
  emisorRuc: string;

  // Receptor fiscal — separado del perfil del cliente (Bloque 1)
  receptorTipoDoc?: number; // 0=sin doc, 1=DNI, 6=RUC (Nubefact codes)
  receptorDoc?: string;
  receptorNombre?: string;
  receptorEmail?: string;
  receptorDireccion?: string;

  // Monto — puede ser menor al totalPrice si es división
  importe?: number;       // importe asignado a este comprobante (default: totalPrice)
  montoBase: number;
  montoIgv: number | null;  // null if tax rate not confirmed
  montoTotal: number;

  items: MockComprobanteItem[];

  pdfUrl?: string;
  xmlUrl?: string;
  cdrUrl?: string;
  errorMsg?: string;
  referenciaCancelada?: string; // for nota-credito

  simulacionNota: string; // "SIMULACIÓN…" (mock) | "NUBEFACT DEMO — SIN VALIDEZ TRIBUTARIA" (demo) | "" (prod)
  providerRef?: string;   // external reference from billing provider (nubefact hash / ticket)

  // SUNAT metadata (populated by Nubefact provider)
  sunatAceptada?:    boolean;
  sunatDescription?: string;
  sunatNote?:        string;
  sunatResponseCode?:string;

  createdAt: string;
  emitidoAt?: string;
}

export interface MockComprobanteItem {
  codigo: string;
  descripcion: string;
  cantidad: number;
  precioUnitario: number;
  valorUnitario: number | null; // null if tax rate not confirmed
  igv: number | null;
  total: number;
}

// ============================================================
// POS UI State types (client-side only, not persisted)
// ============================================================

export interface CartDraft {
  items: SaleCartItem[];
  deliveryModality: DeliveryModality;
  clienteName: string;
  clientePhone: string;
  clienteAddress: string;
  clienteDni: string;
  clienteEmail: string;
  channel: SaleChannel;
  couponCode: string;
  couponDiscount: number;
  note: string;
  requiereFactura: boolean;
  clienteRuc: string;
  clienteRazonSocial: string;
}

export interface PaymentDraft {
  method: PaymentMethod;
  amount: string;
  referencia: string;
  nota: string;
}

// ============================================================
// API request / response types
// ============================================================

export interface CreateSaleRequest {
  idempotencyKey: string;
  channel: SaleChannel;
  deliveryModality: DeliveryModality;
  clienteName: string;
  clientePhone?: string;
  clienteAddress?: string;
  clienteDni?: string;
  clienteEmail?: string;
  clienteRuc?: string;
  clienteRazonSocial?: string;
  requiereFactura?: boolean;
  cart: SaleCartItem[];
  couponCode?: string;
  note?: string;
  orderId?: string;      // web order ID to link (prevents duplicate sales per order)
}

export interface AddPaymentRequest {
  idempotencyKey: string;
  method: PaymentMethod;
  amount: number;
  referencia?: string;
  nota?: string;
}

export interface EmitComprobanteRequest {
  idempotencyKey?: string;    // client-provided, enables per-comprobante idempotency
  tipo: ComprobanteType;
  modalidad?: ComprobanteModalidad;
  receptorTipoDoc?: number;   // 0=sin doc, 1=DNI, 6=RUC
  receptorDoc?: string;
  receptorNombre?: string;
  receptorEmail?: string;
  receptorDireccion?: string;
  importe?: number;           // amount for this comprobante (for split mode)
  items?: MockComprobanteItem[]; // specific items for this comprobante (optional)
}

// División de comprobantes: una venta → múltiples comprobantes
export interface EmitDivisionRequest {
  dividir: true;
  comprobantes: (EmitComprobanteRequest & { idempotencyKey: string; importe: number })[];
}

export interface SalesFilters {
  desde?: string;
  hasta?: string;
  channel?: SaleChannel;
  paymentState?: PaymentState;
  status?: SaleStatus;
  hasComprobantePendiente?: boolean;
  search?: string;
  page?: number;
  limit?: number;
}
