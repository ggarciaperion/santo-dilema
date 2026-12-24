# Santo Dilema — Fase 1A: Cierre Validado Final
**Fecha:** 2026-12-22
**Rama:** feature/admin-ventas-facturacion-v1
**Tests:** 53/53 PASS
**Screenshots:** 25 capturas auténticas (desktop, mobile, tablet)

---

## Problemas encontrados y soluciones implementadas

### Problema crítico: Screenshots mostraban formulario de login
**Causa raíz:** Triple condición de fallo:
1. `DEV_BYPASS` del frontend no enviaba token → APIs retornaban 401
2. El handler de error 401 (`loadOrders()` y similares) redirigía a `/admin/login`
3. El `useEffect` de carga de datos corría simultáneamente con `initAuth()` (race condition)

**Solución implementada:**
- Nuevo endpoint `/api/dev-autologin`: genera un token admin real, solo activo en `NODE_ENV=development` + localhost
- `initAuth()` obtiene el token ANTES de que los datos se carguen
- El `useEffect` principal de carga espera `isAuthenticated === true` antes de ejecutar
- Sin depender de variables `NEXT_PUBLIC_` (inlining poco confiable en dev mode)

### Problema: Idempotencia de pagos insuficiente
**Causa:** `findPagoByIdempotencyKey` devolvía el pago sin verificar que pertenecía a la misma venta
**Solución:** Validación completa: saleId + method + monto antes de considerar un retry válido. Keys cruzadas → HTTP 409.

### Problema: Filtros de fecha en UTC
**Causa:** `hasta + "T23:59:59Z"` usaba hora UTC en lugar de Lima
**Solución:** Conversión explícita Lima→UTC: `"2026-12-22"` → `2026-12-23T05:00:00Z` - 1ms

### Problema: Race condition entre autenticación y carga de datos
**Causa:** Múltiples `useEffect` sin dependencia en `isAuthenticated` corrían inmediatamente
**Solución:** `useEffect(..., [isAuthenticated])` — carga solo cuando auth está confirmada

---

## Objetivos implementados

| # | Objetivo | Estado |
|---|----------|--------|
| 1 | Auto-login dev local via `/api/dev-autologin` + `.env.local` | ✅ |
| 2 | Idempotencia validada: saleId + method + monto | ✅ |
| 3 | Atomicidad: `devSaleLocks` (dev) + Lua Redis (prod) | ✅ |
| 4 | Fechas Lima: filtros UTC→Lima corregidos | ✅ |
| 5 | orderId dedup: pedido web no genera dos ventas admin | ✅ |
| 6 | UX: mobile hamburger, 2-col grid, sticky CTA, cart drawer | ✅ |
| 7 | Comprobantes simulados con indicación SIMULACIÓN | ✅ |
| 8 | 25 screenshots auténticos sin formulario de login | ✅ |
| 9 | 53 tests automatizados (36 originales + 17 regresiones) | ✅ |
| 10 | ZIP entregable en ~/Downloads/ | ✅ |

---

## Resultados de tests

```
tests 53
suites 7
pass  53
fail   0
duration_ms ~2400
```

**Suites:**
- T01-T13: Lógica financiera pura (sin servidor) — 13/13
- T14-T20: API — pagos y concurrencia — 7/7
- T21-T24: Persistencia, cancelaciones y reembolsos — 4/4
- T25-T28: Comprobantes simulados — 4/4
- T29-T33: Pedidos web, timezone Lima, validaciones — 5/5
- T34-T36: Dashboard KPIs y venta completa — 3/3
- T37-T53: Regresiones Fase 1A Validado Final — 17/17

---

## Archivos modificados

| Archivo | Cambios |
|---------|---------|
| `lib/admin-auth.ts` | `makeAdminToken()` — genera token sin credenciales, solo dev |
| `lib/sales-types.ts` | Lima timezone helpers, `orderId`, `importeRecibido` |
| `lib/storage.ts` | `devSaleLocks`, `atomicAddPago()`, `findVentaByOrderId()` |
| `app/api/dev-autologin/route.ts` | NUEVO — endpoint autologin dev+localhost |
| `app/api/ventas/route.ts` | Filtros Lima, KPIs corregidos, orderId dedup, validación decimal |
| `app/api/ventas/[id]/pagos/route.ts` | Idempotencia cruzada, lógica efectivo/digital |
| `app/admin/page.tsx` | `initAuth()` async, `useEffect` gated en `isAuthenticated`, badge Entorno local |
| `app/admin/components/VentaRapida.tsx` | Idempotency keys estables, mobile layout |
| `app/admin/components/HistorialVentas.tsx` | Lima timezone, filtros responsivos |

---

## Screenshots capturados (25 archivos)

**Desktop 1440×900 (14 capturas):** Dashboard, Nueva Venta, Catálogo, Modal producto, Carrito, Delivery, Panel cobro, Efectivo+vuelto, Yape, Venta registrada, Historial, Detalle, Cancelación, Comprobante

**Mobile 390×844 (8 capturas):** Dashboard, Navegación, Nueva Venta, Catálogo, Carrito, Pago, Historial, Detalle

**Tablet 768×1024 (3 capturas):** Dashboard, Nueva Venta, Historial

---

## Instrucciones de arranque local

```bash
cd "/Users/gianpierre/Desktop/Santo Dilema/santo-dilema"
PORT=3030 npm run dev
```

Abrir: http://localhost:3030/admin — acceso automático sin credenciales.

El servidor queda en http://localhost:3030/admin.

---

## Restricciones respetadas
- ✅ Sin push a producción ni staging
- ✅ Sin cambios en www.santodilema.com
- ✅ Servidor local en http://localhost:3030
- ✅ Commit local sin push
- ✅ `.env.local` excluido del ZIP

---

## Pendientes reales
- Ninguno en esta fase. Los 53 tests pasan, el autologin funciona en Playwright (sin inyección manual de tokens), las 25 capturas muestran el panel admin real.
- Cuando se active Nubefact real: eliminar `MockBillingProvider` y conectar endpoint real. Los comprobantes simulados tienen la indicación `SIMULACIÓN — SIN VALIDEZ TRIBUTARIA`.
