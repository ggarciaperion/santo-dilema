# Estado Santo Dilema — Cierre Nubefact DEMO v2

**Fecha:** 2026-12-26  
**Branch:** `feature/nubefact-hardening-facturacion`  
**Commits hasta v2:** `cf9e7d3` → (esta sesión)  
**Tests:** 61/61 pasan (3 suites)

---

## Resumen ejecutivo

Hardening completo + auditoría funcional de la integración Nubefact DEMO.
Sistema listo para go-live fiscal una vez obtenidas las confirmaciones externas.
Producción fiscal bloqueada. DEMO expira 2026-12-31 (intencional).

---

## Cambios implementados (sesión anterior + esta sesión)

### 1. Correlativos — Seguridad (lib/billing-demo.ts)
- Bloquea emisión si Redis vacío Y SERIE_INICIO ausente (antes: arrancaba desde 0)
- `redis.setnx()` atómica previene race conditions en inicialización

### 2. BUG FIX — Colisión de contadores en BILLING_MODE=demo
**Archivo:** `app/api/ventas/[id]/comprobante/route.ts`  
**Problema:** El endpoint principal en BILLING_MODE=demo usaba `correlativo:BBB1` (desde 1), mientras los endpoints `-demo` usan `correlativo:DEMO:BBB1` (desde INICIO). Ambos emiten a la misma serie en Nubefact → colisión potencial.  
**Fix:** En modo demo, el endpoint principal ahora usa `getNextDemoCorrelativo` (mismo contador que los endpoints de prueba).

### 3. Diagnóstico mejorado (app/api/admin/nubefact-demo-estado/route.ts)
- Incluye `tasa_efectiva`, `serie_inicio` numérico, `emision_habilitada` requiere SERIE_INICIO

### 4. UI HistorialVentas
- Desglose base/IGV/total + links XML/CDR

### 5. UI NubefactDemoPanel
- Link CDR en resultados

### 6. Tests
- `billing-tax.test.ts` — 25 tests: períodos 2026/2027, fronteras, IGV inverso
- `billing-mock.test.ts` — 26 tests: 16 escenarios completos
- `billing-correlativo.test.ts` — 10 tests: seguridad de correlativos DEMO (nuevo)
- Vitest 3.2.7 (compatible @types/node@20, sin --legacy-peer-deps)

### 7. Dependencias
- Eliminado `@vercel/kv` v3.0.0 de dependencies (instalado pero no importado en ningún archivo)

---

## Auditoría de correlativos — Hallazgo importante

**BBB1-16 y FFF1-4:** Estos valores fueron confirmados en sesión anterior como números mostrados en el panel Nubefact DEMO. El propietario no reconoce esas emisiones.

**Estado real:** Desconocido sin acceso directo a Nubefact. Interpretaciones posibles:
1. BBB1-1 a BBB1-16 fueron emitidos durante pruebas de las fases anteriores (4B/4C)
2. El panel mostraba el próximo disponible (no el último emitido) → último real = 15

**Protección activa:** El endpoint `/api/admin/nubefact-demo-estado` hace `consultar_comprobante` a Nubefact (read-only) para BBB1-16 y BBB1-17. Cuando un admin llame al endpoint, el campo `nubefact_consulta` mostrará si BBB1-16 "existe" o "no-existe":
- "existe" → 16 fue emitido → próximo correcto = 17 (INICIO=16 es correcto)
- "no-existe" → se debe verificar con Nubefact cuántos fueron emitidos realmente

**Acción requerida:** Llamar a `/api/admin/nubefact-demo-estado` y revisar `nubefact_consulta.boleta.ref_existe_en_nubefact`. Si es "no-existe", ajustar `NUBEFACT_DEMO_SERIE_BOLETA_INICIO` al número real del último emitido.

**Emisión bloqueada:** La flag `emision_habilitada` en el diagnóstico mostrará el estado real. Si hay incertidumbre sobre el ambiente (DEMO vs producción), no activar DEMO.

---

## Verificación del ambiente Nubefact (DEMO vs producción)

Nubefact **no expone endpoint** para verificar si una cuenta está en modo prueba o producción. Esto es una limitación del proveedor documentada en los comentarios del código.

**Pasos para verificar con Nubefact:**
1. Contactar soporte Nubefact (soporte@nubefact.com)
2. Confirmar explícitamente: "¿La cuenta con RUC [RUC_EMISOR] está en modo prueba o producción?"
3. Solicitar confirmación escrita
4. Solo activar `NUBEFACT_DEMO_ENABLED=true` después de confirmar modo prueba

Si el proveedor habilitó producción con las mismas credenciales, cualquier comprobante emitido tendría validez tributaria real. No emitir hasta confirmar.

---

## Variables de entorno Vercel — Matriz completa

### Eliminadas en esta sesión (5 vars)
Integración upstash-kv: **Uninstalled**. Config type, 332d, no referenciadas en código.
- `UPSTASH_REDIS_REST_KV_URL`
- `UPSTASH_REDIS_REST_KV_REST_API_TOKEN`
- `UPSTASH_REDIS_REST_KV_REST_API_READ_ONLY_TOKEN`
- `UPSTASH_REDIS_REST_KV_REST_API_URL`
- `UPSTASH_REDIS_REST_REDIS_URL`
**Recuperación:** Valores disponibles en panel Upstash (database: santo-dilema-db).

### Conservadas — Producción (activas y en uso)
- `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` — Storage principal
- `BILLING_MODE` — Modo de facturación
- `ADMIN_USERNAME` / `ADMIN_PASSWORD` / `TOKEN_SECRET` — Auth admin
- `OPERATOR_USERNAME` / `OPERATOR_PASSWORD` — Auth operador
- `NUBEFACT_DEMO_URL` / `NUBEFACT_DEMO_TOKEN` — Credenciales DEMO
- `NUBEFACT_DEMO_RUC` / `NUBEFACT_DEMO_RAZON_SOCIAL` — Emisor DEMO
- `NUBEFACT_DEMO_SERIE_BOLETA` / `NUBEFACT_DEMO_SERIE_FACTURA` — Series DEMO
- `NUBEFACT_DEMO_ENABLED` — Guard DEMO (Production + Preview)
- `NUBEFACT_DEMO_SERIE_BOLETA_INICIO` / `NUBEFACT_DEMO_SERIE_FACTURA_INICIO` — Inicio correlativos (Production + Preview)
- `MP_ACCESS_TOKEN` — MercadoPago (producción)
- `DELIVERY_PIN` — Auth delivery
- `FOOTBALL_API_KEY` / `ODDS_API_KEY` — Mundial 2026

### Conservadas — Pendiente de revisión
- `REDIS_URL` — Formato `rediss://`, 319d. No referenciada en código. CONSERVAR (posible uso externo).
- `CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET/URL` — Solo Development. Uploads no funcionan en Producción. Issue pre-existente.
- `MERCADOPAGO_ACCESS_TOKEN` — Solo Development. Producción usa MP_ACCESS_TOKEN.

### Faltantes en Producción (pre-existentes, fuera de alcance)
- `NUBEFACT_PROD_*` — Para activación fiscal futura
- `BIRTHDAY_EMAIL_*` — Alertas cumpleaños (funcionalidad independiente)

---

## Guards fiscales

| Guard | Estado |
|---|---|
| `BILLING_MODE !== "production"` | Activo |
| `NUBEFACT_DEMO_ENABLED === "true"` | Activo (Prod + Preview) |
| `fecha Lima <= 2026-12-31` | Expira en 5 días — INTENCIONAL |
| URL + TOKEN de DEMO presentes | Activo |
| `confirmed === false` en TAX_CONFIG | Bloquea emisión real |
| `SERIE_INICIO` configuradas | Activo (Prod + Preview) |

**El guard de fecha NO se extenderá** — objetivo es preparar transición a producción real en enero 2027.

---

## Correlativos Redis (estado al 2026-12-26)

| Serie | Key Redis | Ref. Vercel INICIO | Próximo teórico |
|---|---|---|---|
| BBB1 | correlativo:DEMO:BBB1 | 16 | 17 |
| FFF1 | correlativo:DEMO:FFF1 | 4 | 5 |

**Keys no inicializados en Redis hasta primer uso.** Verificar con `/api/admin/nubefact-demo-estado`.

---

## Procedimiento de activación fiscal (enero 2027)

### Pre-requisitos (todos obligatorios)
1. Contador confirma régimen tributario 2027 → actualizar `confirmed=true` en `lib/sales-types.ts`
2. Nubefact confirma por escrito que cuenta está en MODO PRUEBA para tests DEMO
3. Verificar correlativos reales vía `/api/admin/nubefact-demo-estado` (campo `nubefact_consulta`)
4. Ajustar `NUBEFACT_DEMO_SERIE_BOLETA_INICIO` y `NUBEFACT_DEMO_SERIE_FACTURA_INICIO` si el diagnóstico indica valores incorrectos

### Activación DEMO (pruebas con Nubefact real)
1. Verificar `NUBEFACT_DEMO_ENABLED=true` en Vercel Production ✅
2. Verificar `BILLING_MODE=demo` en Vercel Production (actualmente desconocido)
3. Verificar series correctas: `NUBEFACT_DEMO_SERIE_BOLETA` y `_FACTURA` en Vercel Production
4. Llamar `/api/admin/nubefact-demo-estado` → confirmar `emision_habilitada: true`
5. Emitir primer comprobante DEMO de prueba vía panel admin → verificar en Nubefact
6. Confirmar PDF/XML/CDR disponibles

### Activación producción real
1. Todos los pre-requisitos cumplidos
2. Configurar `NUBEFACT_PROD_URL`, `NUBEFACT_PROD_TOKEN`, `NUBEFACT_PROD_RUC`, `NUBEFACT_PROD_RAZON_SOCIAL`, `NUBEFACT_PROD_SERIE_BOLETA`, `NUBEFACT_PROD_SERIE_FACTURA` en Vercel Production
3. Cambiar `BILLING_MODE=production` en Vercel — solo con autorización escrita
4. Primer comprobante real: boleta simple con importe mínimo (S/5 test) → verificar en SUNAT
5. Confirmar `aceptada_por_sunat: true` en respuesta

### Desactivación de emergencia
1. Cambiar `BILLING_MODE=mock` en Vercel Production → inmediata, sin código
2. O cambiar `NUBEFACT_DEMO_ENABLED=false` → bloquea solo DEMO
3. Verificar en `/api/admin/nubefact-demo-estado` que `emision_habilitada: false`

---

## Rollback

Revertir a commit `b06f97e` (pre-rama). Cambios son aditivos. Variables Vercel añadidas se pueden eliminar. Las 5 KV vars eliminadas pueden recuperarse desde Upstash dashboard (santo-dilema-db).

---

## Tests

```
npm test
# 3 test files, 61 tests, 0 failures
# billing-tax.test.ts       (25 tests) — períodos, fronteras, IGV inverso, Lima TZ
# billing-mock.test.ts      (26 tests) — 16 escenarios completos de facturación
# billing-correlativo.test.ts (10 tests) — seguridad correlativos DEMO
```
