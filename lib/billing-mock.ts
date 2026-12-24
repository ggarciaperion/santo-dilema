// ============================================================
// BILLING MOCK — Simulación de comprobantes
// Santo Dilema Fase 1A
// ============================================================
// TODOS los documentos generados aquí son SIMULACIÓN.
// SIN VALIDEZ TRIBUTARIA. Solo para desarrollo y pruebas internas.

import type { BillingProvider, BillingResult, BajaResult } from "./billing-provider";
import type {
  MockComprobante,
  MockComprobanteItem,
  EmitComprobanteRequest,
  Sale,
} from "./sales-types";
import { getCurrentTaxConfig } from "./sales-types";

const SIMULACION_NOTA = "SIMULACIÓN — SIN VALIDEZ TRIBUTARIA";

// Placeholder RUC until confirmed with contador
const MOCK_RUC_EMISOR = "00000000000";
const MOCK_RAZON_SOCIAL = "SANTO DILEMA [RUC PENDIENTE]";

function buildItems(sale: Sale): MockComprobanteItem[] {
  const taxCfg = getCurrentTaxConfig();
  const igvRate = taxCfg.tasaIgv;

  const items: MockComprobanteItem[] = sale.cart.map((item) => {
    const precioUnitario = item.price;
    const cantidad = item.qty;
    const total = precioUnitario * cantidad;

    let valorUnitario: number | null = null;
    let igv: number | null = null;

    if (igvRate !== null) {
      valorUnitario = parseFloat((precioUnitario / (1 + igvRate)).toFixed(2));
      igv = parseFloat((total - valorUnitario * cantidad).toFixed(2));
    }

    return {
      codigo: item.id,
      descripcion: item.name,
      cantidad,
      precioUnitario,
      valorUnitario,
      igv,
      total,
    };
  });

  // Delivery as line item if applicable
  if (sale.deliveryCost > 0) {
    const precioUnitario = sale.deliveryCost;
    let valorUnitario: number | null = null;
    let igv: number | null = null;

    if (igvRate !== null) {
      valorUnitario = parseFloat((precioUnitario / (1 + igvRate)).toFixed(2));
      igv = parseFloat((precioUnitario - valorUnitario).toFixed(2));
    }

    items.push({
      codigo: `DELIVERY-${sale.deliveryModality.toUpperCase()}`,
      descripcion: `Servicio de delivery — ${sale.deliveryModality.replace("delivery-", "")}`,
      cantidad: 1,
      precioUnitario,
      valorUnitario,
      igv,
      total: precioUnitario,
    });
  }

  return items;
}

// Determine receptor tipo documento Nubefact code
function resolveReceptorTipoDoc(request: EmitComprobanteRequest, tipo: string): number {
  // Explicit override
  if (request.receptorTipoDoc !== undefined) return request.receptorTipoDoc;
  // Factura always requires RUC (tipo 6)
  if (tipo === "factura") return 6;
  // Boleta con DNI
  if (request.receptorDoc && request.receptorDoc.length === 8) return 1;
  // Boleta simple / consumidor final
  return 0;
}

export class MockBillingProvider implements BillingProvider {
  readonly name = "mock-simulacion";
  readonly isSimulation = true;

  async emitirComprobante(
    sale: Sale,
    request: EmitComprobanteRequest,
    correlativo: number
  ): Promise<BillingResult> {
    const taxCfg = getCurrentTaxConfig();
    const igvRate = taxCfg.tasaIgv;

    const isBoleta = !request.tipo || request.tipo === "boleta";
    const serie = isBoleta ? "B001-SIM" : "F001-SIM";
    const tipo = request.tipo ?? "boleta";

    // importe can be a split amount or the full sale total
    const importe = request.importe ?? sale.totalPrice;

    let montoBase: number;
    let montoIgv: number | null = null;

    if (igvRate !== null) {
      montoBase = parseFloat((importe / (1 + igvRate)).toFixed(2));
      montoIgv = parseFloat((importe - montoBase).toFixed(2));
    } else {
      montoBase = importe;
      montoIgv = null;
    }

    const receptorTipoDoc = resolveReceptorTipoDoc(request, tipo);

    // Receptor fiscal — NEVER auto-use client profile data (Bloque 1)
    // The UI/caller is responsible for passing explicit receptor data.
    const receptorDoc = request.receptorDoc ?? undefined;
    const receptorNombre = request.receptorNombre ?? undefined;
    const receptorEmail = request.receptorEmail ?? undefined;

    // Items: use override items if provided (division), otherwise full sale items
    // If importe differs from totalPrice (split), generate a proportional summary line
    let items: MockComprobanteItem[];
    if (request.items && request.items.length > 0) {
      items = request.items;
    } else if (importe !== sale.totalPrice) {
      // Split mode without explicit items: single summary line for the split amount
      let valorUnitario: number | null = null;
      let igv: number | null = null;
      if (igvRate !== null) {
        valorUnitario = parseFloat((importe / (1 + igvRate)).toFixed(2));
        igv = parseFloat((importe - valorUnitario).toFixed(2));
      }
      items = [{
        codigo: "SUMA",
        descripcion: "Productos y servicios Santo Dilema",
        cantidad: 1,
        precioUnitario: importe,
        valorUnitario,
        igv,
        total: importe,
      }];
    } else {
      items = buildItems(sale);
    }

    const comprobante: MockComprobante = {
      id: `MC-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
      saleId: sale.id,
      idempotencyKey: request.idempotencyKey,
      tipo,
      modalidad: request.modalidad,
      serie,
      numero: correlativo,
      estado: "simulado",

      emisorNombre: MOCK_RAZON_SOCIAL,
      emisorRuc: MOCK_RUC_EMISOR,

      receptorTipoDoc,
      receptorDoc,
      receptorNombre,
      receptorEmail,
      receptorDireccion: request.receptorDireccion,

      importe,
      montoBase,
      montoIgv,
      montoTotal: importe,

      items,

      simulacionNota: SIMULACION_NOTA,
      createdAt: new Date().toISOString(),
      emitidoAt: new Date().toISOString(),
    };

    return { success: true, comprobante };
  }

  async solicitarBaja(
    comprobante: MockComprobante,
    motivo: string
  ): Promise<BajaResult> {
    // Simulation: always succeeds
    void motivo;
    void comprobante;
    return { success: true };
  }
}

// Singleton
export const billingProvider: BillingProvider = new MockBillingProvider();
