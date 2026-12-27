# Integración MP Checkout Recovery × Billing Integrity — PR#6

**Rama:** `integration/mp-billing-test`  
**Base:** `fix/mercadopago-checkout-recovery` (commit `3794484`)  
**Merge con:** `fix/billing-integrity-final` (commit `7168cbc`)  
**Fecha:** 2026-12-27  

## Resultado

**274/274 tests pasan** en la rama integrada.

```
Test Files  11 passed (11)
Tests       274 passed (274)
Duration    ~560ms
```

## Conflictos resueltos

### `app/api/orders/route.ts`
- **Ambas ramas** modificaron campos MP en FormData y el bloque de auto-emisión.
- **Resolución**: Usar `verifiedMpStatus` (server-verified) en todos los puntos de decisión. La firma de los campos MP es idéntica; el status almacenado es el verificado por el servidor, no el reportado por el cliente.

### `app/checkout/page.tsx`
- **Billing branch**: `confirmOrder(overridePaymentMethod?, mpPaymentId?)` — firma simple
- **MP-recovery branch**: `confirmOrder(..., mpExtRef?, mpStatus?)` — firma extendida
- **Resolución**: Firma extendida preservada (compatible con `handleMpPending`)

### `vitest.config.mjs`
- **Billing branch**: incluye `billing-integrity.test.ts`
- **MP-recovery branch**: incluye `mp-*.test.ts`
- **Resolución**: Ambos patrones incluidos (union)

## Archivos del merge

| Archivo | Origen | Estado |
|---------|--------|--------|
| `lib/mp-payment-verifier.ts` | mp-recovery | ✅ No conflicto |
| `lib/billing-order-service.ts` | billing | ✅ No conflicto |
| `lib/billing-eligibility.ts` | billing | ✅ No conflicto |
| `lib/billing-venta-service.ts` | billing | ✅ No conflicto |
| `lib/mp-verify.ts` | billing | ✅ No conflicto |
| `app/api/orders/route.ts` | AMBAS | ✅ Resuelto |
| `app/checkout/page.tsx` | AMBAS | ✅ Resuelto |
| `vitest.config.mjs` | AMBAS | ✅ Resuelto |
| `__tests__/billing-rc2.test.ts` | billing | ✅ No conflicto |
| `__tests__/mp-integration.test.ts` | mp-recovery | ✅ No conflicto |

## Restricciones de seguridad (en vigor)

- `BILLING_MODE=mock` — no se emiten comprobantes reales
- `confirmed: false` — comprobantes siempre en modo simulación
- No se han introducido tarjetas reales
- No se han realizado pedidos productivos
- Esta rama es de **testing únicamente** — no hacer merge a main sin autorización
