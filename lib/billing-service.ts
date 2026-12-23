// ============================================================
// BILLING SERVICE — Factory singleton
// Santo Dilema Fase 4A
// ============================================================
// Controls which billing provider is active.
// Set BILLING_MODE env var:
//   "mock"     → MockBillingProvider (simulation, default, safe)
//   "nubefact" → NubefactProvider (real SUNAT-valid comprobantes)
//
// All other code should import from here, NOT from individual providers.
// ============================================================

import type { BillingProvider } from "./billing-provider";
import { MockBillingProvider } from "./billing-mock";
import { NubefactProvider }    from "./billing-nubefact";

const BILLING_MODE = (process.env.BILLING_MODE ?? "mock").toLowerCase();

function createBillingProvider(): BillingProvider {
  if (BILLING_MODE === "nubefact") {
    return new NubefactProvider();
  }
  return new MockBillingProvider();
}

export const billingService: BillingProvider = createBillingProvider();

export function getBillingMode(): "mock" | "nubefact" | string {
  return BILLING_MODE;
}
