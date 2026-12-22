// ============================================================
// BILLING PROVIDER — Abstract interface
// Santo Dilema Fase 1A
// ============================================================
// Concrete implementation: lib/billing-mock.ts (simulation only)
// Future: lib/billing-nubefact.ts (requires contador confirmation)

import type { MockComprobante, EmitComprobanteRequest, Sale } from "./sales-types";

export interface BillingResult {
  success: boolean;
  comprobante?: MockComprobante;
  error?: string;
}

export interface BajaResult {
  success: boolean;
  error?: string;
}

export interface BillingProvider {
  readonly name: string;
  readonly isSimulation: boolean;

  emitirComprobante(
    sale: Sale,
    request: EmitComprobanteRequest,
    correlativo: number
  ): Promise<BillingResult>;

  solicitarBaja(
    comprobante: MockComprobante,
    motivo: string
  ): Promise<BajaResult>;
}
