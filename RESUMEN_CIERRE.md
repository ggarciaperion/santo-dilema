# Santo Dilema — Fase 1A: Cierre Financiero
**Fecha:** 2026-12-22
**Estado:** COMPLETADO ✅
**Tests:** 36/36 pasan
**Screenshots:** 22 capturas (desktop + mobile + tablet)

---

## Objetivos Implementados

### Obj 1 — Lógica de pago efectivo / digital corregida
- **Efectivo**: acepta cualquier billete. `vuelto = recibido − saldo`, `importeAplicado = min(recibido, saldo)`
- **Digital** (Yape, Plin, Transferencia, Tarjeta, Otros): rechaza si `monto > saldo` con HTTP 422
- Archivo: `app/api/ventas/[id]/pagos/route.ts`

### Obj 2 — Aritmética de centavos entera
- `Math.round(amount * 100)` en todos los cálculos de pago
- Estado "pagado" solo cuando `saldoCents === 0` exactamente (sin tolerancia de ±0.01)
- Archivo: `app/api/ventas/[id]/pagos/route.ts`, `lib/storage.ts`

### Obj 3 — Atomicidad en pagos concurrentes
- **Dev (JSON)**: `Map<string, Promise<void>>` (`devSaleLocks`) serializa requests por `saleId`
- **Producción (Redis)**: script Lua de 8 pasos: idempotency → lock → validar → commit pago → actualizar totales → liberar
- Archivo: `lib/storage.ts` → `atomicAddPago()`

### Obj 4 — Idempotency keys estables
- `PaymentEntry.idempotencyKey` generado UNA vez al crear el slot de pago
- Nunca se regenera en el retry loop
- Archivo: `app/admin/components/VentaRapida.tsx`

### Obj 5 — Timezone Lima (America/Lima)
- `limaDateKey()` y `limaDateISO()` usan `toLocaleDateString('en-CA', { timeZone: 'America/Lima' })`
- Correlativo de ventas, filtros de historial y totales diarios todos en hora Lima
- Archivos: `lib/sales-types.ts`, `app/api/ventas/route.ts`, `app/admin/components/HistorialVentas.tsx`

### Obj 6 — KPIs corregidos
- `totalCobrado` y `saldoPendiente` excluyen ventas canceladas
- Nuevo campo `importeCancelado` para monto de ventas anuladas
- Nuevo campo `ventasValidas` / `ventasCanceladas` en respuesta de `/api/ventas`
- Archivo: `app/api/ventas/route.ts`

### Obj 7 — Integración pedidos web → venta admin
- Campo `orderId` en `Sale` y `CreateSaleRequest`
- `findVentaByOrderId()` previene doble registro del mismo pedido
- Respuesta: `{ sale, created: false, reason: "order_already_registered" }` si ya existe
- Archivos: `lib/sales-types.ts`, `lib/storage.ts`, `app/api/ventas/route.ts`

### Obj 8 — UX Mobile overhaul
- Hamburger sidebar con overlay (`lg:hidden`, `-translate-x-full lg:translate-x-0`)
- Catálogo full-width en mobile: `grid-cols-2 sm:grid-cols-3`
- Sticky bottom CTA bar en mobile (total + botón Cobrar)
- Cart drawer deslizante desde abajo en mobile, panel fijo en desktop
- `CartContent` compartido entre ambas vistas
- Archivos: `app/admin/page.tsx`, `app/admin/components/VentaRapida.tsx`

### Obj 9 — 36 tests automatizados
- Framework: `node:test` (built-in Node 18+)
- 6 suites, 36 escenarios
- Cubren: lógica financiera pura, API de pagos, concurrencia, persistencia, cancelaciones, comprobantes, pedidos web, validaciones, KPIs
- Archivo: `__tests__/ventas-unit.test.mjs`
- Resultado: **36/36 PASS** en 1,265ms

---

## Archivos Modificados

| Archivo | Cambios |
|---------|---------|
| `lib/sales-types.ts` | `limaDateKey()`, `limaDateISO()`, `orderId`, `importeRecibido` en `SalePayment` |
| `lib/storage.ts` | `devSaleLocks`, `atomicAddPago()`, `findVentaByOrderId()`, `findPagoByIdempotencyKey()` |
| `app/api/ventas/route.ts` | Lima timezone, KPIs corregidos, orderId dedup, validación de carrito |
| `app/api/ventas/[id]/pagos/route.ts` | Lógica efectivo/digital, aritmética centavos, idempotency pre-check, llamada atómica |
| `app/admin/page.tsx` | Hamburger button, overlay, sidebar responsive |
| `app/admin/components/VentaRapida.tsx` | Idempotency keys estables, mobile layout, cart drawer, sticky CTA |
| `app/admin/components/HistorialVentas.tsx` | Lima timezone, filtros responsivos |

---

## Archivos de Test y Capturas

| Archivo | Descripción |
|---------|-------------|
| `__tests__/ventas-unit.test.mjs` | 36 tests, node:test |
| `__tests__/capture-screenshots.mjs` | Playwright, 22 capturas |
| `__tests__/screenshots-cierre/` | 22 PNGs: 01-11 desktop, 12-16 mobile, 17 tablet |

---

## Resultado de Tests

```
tests 36
pass  36
fail   0
duration_ms 1264
```

---

## Restricciones Respetadas
- ✅ Sin push a producción ni staging
- ✅ Sin cambios en www.santodilema.com
- ✅ Servidor local en http://localhost:3030
- ✅ Commit local preparado (sin push)
