# Compatibilidad: fix/mercadopago-checkout-recovery × PR #6 (fix/billing-integrity-final)

> Documento de auditoría — rama `fix/mercadopago-checkout-recovery`  
> PR #6 permanece ABIERTO. No realizar merge hasta validación en staging.

---

## Resumen ejecutivo

La rama de recovery de MP (`fix/mercadopago-checkout-recovery`) es **compatible** con PR #6 sin conflictos. Ambas ramas tocan archivos distintos en su mayoría; el único archivo compartido es `app/api/orders/route.ts`, y los cambios son aditivos y no contradictorios.

---

## Archivos modificados por cada rama

| Archivo | PR #6 | MP Recovery | Conflicto |
|---|---|---|---|
| `app/api/orders/route.ts` | Agrega `billing`, `autoEmitIfApplicable`, `emitirComprobanteOrder` | Agrega `mpPaymentId`, `mpExternalRef`, `mpStatus`, idempotencia, `payment_pending` status | **NO** — campos distintos |
| `lib/billing-order-service.ts` | CREA | No toca | Ninguno |
| `lib/billing-provider.ts` | CREA/MODIFICA | No toca | Ninguno |
| `app/components/MpCardModal.tsx` | No toca | MODIFICA | Ninguno |
| `app/checkout/page.tsx` | Agrega `BillingChooser`, `billingConfig` | Agrega `mpExternalRef`, `handleMpPending`, `paymentInProgress` | **NO** — secciones distintas |
| `lib/mp-config.ts` | No existe | CREA | Ninguno |
| `app/api/mp-health/route.ts` | No existe | CREA | Ninguno |
| `app/api/mercadopago/payment/route.ts` | No toca | MODIFICA (input validation, external_reference) | Ninguno |
| `app/api/mercadopago/route.ts` | No toca | MODIFICA (getMpAccessToken) | Ninguno |

---

## Análisis del archivo compartido: `app/api/orders/route.ts`

### PR #6 agrega:
- Lectura de campo `billing` desde FormData
- Validación de `receptorDni` / `receptorRuc`
- `autoEmitIfApplicable()` para `tarjeta-mp` y métodos contra-entrega
- Import de `emitirComprobanteOrder`

### MP Recovery agrega:
- Lectura de campos `mpPaymentId`, `mpExternalRef`, `mpStatus` desde FormData
- Idempotencia: si llega `mpPaymentId` ya registrado → devuelve pedido existente (HTTP 200)
- Status `payment_pending` cuando `mpStatus === 'pending'`
- Guarda `mpPaymentId`, `mpExternalRef`, `mpStatus` en `newOrder`
- Guard en auto-emit: solo ejecuta `autoEmitIfApplicable` si `mpStatus === 'approved'`

### Interacción entre ambas:

La función `autoEmitIfApplicable` de PR #6 se activa por `paymentMethod === 'tarjeta-mp'` + `newStatus === 'confirmed'`. La MP Recovery reemplaza esa condición por una más precisa: `paymentMethod === 'tarjeta-mp' && mpStatus === 'approved'`. Esto es **más correcto** que PR #6 porque:

1. Evita emitir para pagos en estado `pending` / `in_process` (MP puede revertirlos)
2. Mantiene el comportamiento para `approved` exactamente igual que PR #6

Al mergear PR #6 sobre MP Recovery (o viceversa), el único punto de integración es este bloque en `orders/route.ts`. La versión de MP Recovery es un **superset correcto** del comportamiento de PR #6.

---

## Flujo de datos completo (post-integración)

```
Cliente → MpCardModal
         ├─ Brick onSubmit → POST /api/mercadopago/payment
         │   ├─ Valida token (503 si ausente)
         │   ├─ Valida campos (400 si incompletos)
         │   ├─ Envía external_reference al MP API
         │   └─ Retorna { status, status_detail, id, external_reference }
         │
         ├─ status === 'approved' → onSuccess(paymentId)
         │   └─ handleMpSuccess → confirmOrder('tarjeta-mp', paymentId, ref, 'approved')
         │       └─ POST /api/orders
         │           ├─ Idempotencia: si mpPaymentId duplicado → HTTP 200 (no duplica)
         │           ├─ Guarda mpPaymentId, mpExternalRef, mpStatus
         │           ├─ status = 'pending' (flujo normal)
         │           └─ autoEmitIfApplicable (mpStatus=approved → emite)
         │
         ├─ status === 'in_process'|'pending' → onPending(paymentId)
         │   └─ handleMpPending → confirmOrder('tarjeta-mp', paymentId, ref, 'pending')
         │       └─ POST /api/orders
         │           ├─ Idempotencia: si mpPaymentId duplicado → HTTP 200
         │           ├─ status = 'payment_pending' (admin puede ver)
         │           └─ NO autoEmit (espera confirmación)
         │
         └─ status rejected/error → onPaymentError(detail)
             └─ handleMpError → setMpErrorMessage (UI toast, no alert())
```

---

## Garantías de seguridad mantenidas

| Garantía | Estado |
|---|---|
| `BILLING_MODE=mock` siempre | ✅ No tocado |
| `confirmed=false` en emisión | ✅ No tocado |
| No cobros reales | ✅ Sandbox/mock |
| No merge de PR #6 | ✅ PR permanece abierto |
| No credenciales productivas modificadas | ✅ |
| No deploy a producción | ✅ Solo push a rama de staging |

---

## Pasos para merge futuro

Cuando el dueño autorice:

1. Merge PR #6 (`fix/billing-integrity-final`) a `main`
2. Rebase `fix/mercadopago-checkout-recovery` sobre el nuevo `main`
3. Resolver el único conflicto esperado en `orders/route.ts`: mantener la condición `mpStatus === 'approved'` de MP Recovery (es un superset correcto de PR #6)
4. Push y PR de `fix/mercadopago-checkout-recovery`
5. Validar en staging antes de producción

---

*Generado: 2026-12-27 — rama fix/mercadopago-checkout-recovery*
