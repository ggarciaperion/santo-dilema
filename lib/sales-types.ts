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

// Admin delivery costs (confirmed by owner — different from web checkout)
export const ADMIN_DELIVERY_COSTS: Record<DeliveryModality, number> = {
  "recojo": 0,
  "delivery-centro": 0,
  "delivery-alrededores": 5.00,
};

// Tax config (rate TBD — parameterized by period, NOT hardcoded)
export interface TaxPeriodConfig {
  desde: string;       // ISO date inclusive
  hasta: string | null; // ISO date inclusive, null = current
  regimen: string;     // "MYPE" | "General" | "Nuevo RUS" | "pendiente-confirmar"
  tasaIgv: number | null; // null = not yet confirmed with contador
  nota: string;
}

export const TAX_CONFIG: TaxPeriodConfig[] = [
  {
    desde: "2024-01-01",
    hasta: null,
    regimen: "pendiente-confirmar",
    tasaIgv: null,
    nota: "Régimen exacto pendiente confirmación del contador. Comprobantes reales desactivados hasta confirmar.",
  },
];

export function getCurrentTaxConfig(): TaxPeriodConfig {
  const today = new Date().toISOString().split("T")[0];
  const cfg = TAX_CONFIG.find(
    (c) => c.desde <= today && (c.hasta === null || c.hasta >= today)
  );
  return cfg ?? TAX_CONFIG[TAX_CONFIG.length - 1];
}

// Lima timezone helpers
export function limaDateKey(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" }).replace(/-/g, "");
}

export function limaDateISO(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
}

// Cart item in a sale (mirrors OrderItem from checkout)
export interface SaleCartItem {
  id: string;        // product id
  name: string;
  price: number;     // unit price at time of sale (backend recalculates)
  qty: number;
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

  // Comprobante
  comprobanteId?: string;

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
  tipo: ComprobanteType;
  serie: string;        // "B001-SIM" | "F001-SIM"
  numero: number;
  estado: ComprobanteState;

  emisorNombre: string;
  emisorRuc: string;    // placeholder until confirmed

  receptorDoc?: string;
  receptorNombre?: string;
  receptorEmail?: string;

  montoBase: number;
  montoIgv: number | null;  // null if tax rate not confirmed
  montoTotal: number;

  items: MockComprobanteItem[];

  pdfUrl?: string;
  errorMsg?: string;
  referenciaCancelada?: string; // for nota-credito

  simulacionNota: string; // always "SIMULACIÓN — SIN VALIDEZ TRIBUTARIA"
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
  tipo: ComprobanteType;
  receptorDoc?: string;
  receptorNombre?: string;
  receptorEmail?: string;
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
