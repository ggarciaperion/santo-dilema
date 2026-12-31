// ============================================================
// BILLING SERVICE — Factory singleton
// Santo Dilema — Fase 4B/4C
// ============================================================
// BILLING_MODE controla qué proveedor está activo:
//
//   "mock"       → MockBillingProvider (simulación interna, sin llamadas externas)
//   "demo"       → NubefactProvider con cuenta DEMO (integración real, sin validez fiscal)
//   "production" → NubefactProvider con cuenta PROD (emisión fiscal real — DESHABILITADO)
//
// Separación total entre modos:
//   - Series distintas por modo (B001-SIM / NUBEFACT_DEMO_SERIE_BOLETA / NUBEFACT_PROD_SERIE_BOLETA)
//   - Credenciales distintas (NUBEFACT_DEMO_* vs NUBEFACT_PROD_*)
//   - Comprobantes DEMO marcados con simulacionNota = "NUBEFACT DEMO — SIN VALIDEZ TRIBUTARIA"
//   - Comprobantes DEMO tienen estado "emitido" pero NO deben contabilizarse como fiscales
// ============================================================

import type { BillingProvider } from "./billing-provider";
import { MockBillingProvider }              from "./billing-mock";
import { createDemoProvider, createProdProvider } from "./billing-nubefact";

export type BillingModeType = "mock" | "demo" | "production";

const BILLING_MODE = (process.env.BILLING_MODE ?? "mock").toLowerCase().replace(/^"|"$/g, "").trim() as BillingModeType;

function createBillingProvider(): BillingProvider {
  switch (BILLING_MODE) {
    case "demo":
      return createDemoProvider();
    case "production":
      // Production real emission — only enable when authorized
      // Requires confirmed tax period and all NUBEFACT_PROD_* vars set
      return createProdProvider();
    case "mock":
    default:
      return new MockBillingProvider();
  }
}

export const billingService: BillingProvider = createBillingProvider();

export function getBillingMode(): BillingModeType {
  return BILLING_MODE;
}

/** True if running against a real Nubefact account (demo or production) */
export function isNubefactMode(): boolean {
  return BILLING_MODE === "demo" || BILLING_MODE === "production";
}

/** True if demo mode (Nubefact calls, no fiscal validity) */
export function isDemoMode(): boolean {
  return BILLING_MODE === "demo";
}
