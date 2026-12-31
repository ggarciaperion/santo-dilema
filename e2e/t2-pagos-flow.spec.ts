/**
 * t2-pagos-flow.spec.ts — Terminal 2: E2E flujo comercial MP
 * ESTADO: PENDIENTE DE EJECUCIÓN MANUAL
 * 
 * TARJETAS TEST (MP Perú 2026):
 *   Aprobada:  4075 5957 1562 6 | 11/26 | CVV 123 | Nombre: APRO | DNI: 12345678
 *   Pendiente: 4013 5406 8274 6 | 11/26 | CVV 123 | Nombre: CONT | DNI: 12345678
 *   Rechazada: 4000 0000 0000 0002 | 11/26 | CVV 123 | Nombre: OTHE | DNI: 12345678
 */
import { test, expect } from "@playwright/test";

const STAGING_URL = "https://santo-dilema-iota.vercel.app";

test("staging health check", async ({ page }) => {
  const res = await page.goto(`${STAGING_URL}/api/mp-health`);
  expect(res?.status()).toBe(200);
});

test.skip("flujo completo tarjeta aprobada — ejecutar manualmente", async () => {
  // Pasos: /menu → producto → datos → comprobante → tarjeta MP → Brick → pago → admin
});

test.skip("pago pendiente → paymentStatus=payment_pending", async () => {});
test.skip("pago rechazado → error al cliente, no se crea pedido", async () => {});
test.skip("cierre browser tras pago → webhook recovery (recoveredViaWebhook:true)", async () => {});
