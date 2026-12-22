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

    let montoBase: number;
    let montoIgv: number | null = null;

    if (igvRate !== null) {
      montoBase = parseFloat((sale.totalPrice / (1 + igvRate)).toFixed(2));
      montoIgv = parseFloat((sale.totalPrice - montoBase).toFixed(2));
    } else {
      montoBase = sale.totalPrice;
      montoIgv = null;
    }

    const comprobante: MockComprobante = {
      id: `MC-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`,
      saleId: sale.id,
      tipo,
      serie,
      numero: correlativo,
      estado: "simulado",

      emisorNombre: MOCK_RAZON_SOCIAL,
      emisorRuc: MOCK_RUC_EMISOR,

      receptorDoc: request.receptorDoc || (sale.clienteDni ?? ""),
      receptorNombre: request.receptorNombre || sale.clienteName,
      receptorEmail: request.receptorEmail || sale.clienteEmail,

      montoBase,
      montoIgv,
      montoTotal: sale.totalPrice,

      items: buildItems(sale),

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
