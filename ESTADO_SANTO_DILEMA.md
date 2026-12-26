# Estado Santo Dilema — Cierre Nubefact DEMO

**Fecha:** 2026-12-26  
**Branch:** `feature/nubefact-hardening-facturacion`  
**Commits:** `6da5eab` → `5a9f716` (3 commits en rama)  
**Preview:** https://santo-dilema-8muc1o1u2-gians-projects-51f4a827.vercel.app (Ready)

---

## Resumen ejecutivo

Hardening completo de la integración Nubefact DEMO antes del cierre fiscal 2026/2027.
Todos los objetivos de las Fases 1 y 2 completados. 51/51 tests pasan. Preview desplegado y validado.
Producción fiscal bloqueada hasta autorización explícita.

---

## Cambios implementados

### 1. Correlativos — Seguridad (lib/billing-demo.ts)
- **Antes:** Si Redis no tenía el key y `SERIE_INICIO` no estaba configurada, el correlativo arrancaba desde 0 silenciosamente.
- **Ahora:** Lanza error explícito si no existe key en Redis Y no existe `SERIE_INICIO`. Bloquea emisión totalmente.
- **Concurrencia:** Cambiado de `redis.set()` a `redis.setnx()` — atómica, previene race conditions al inicializar.

### 2. Diagnóstico mejorado (app/api/admin/nubefact-demo-estado/route.ts)
- Incluye `tasa_efectiva` con período, régimen, tasa, porcentaje y estado `confirmed`.
- Incluye `serie_inicio` con valores numéricos de las vars de entorno.
- `emision_habilitada` requiere ahora también las vars `SERIE_INICIO` para ser `true`.

### 3. UI Facturación (app/admin/components/HistorialVentas.tsx)
- Muestra desglose: Base imponible + IGV + Total (en lugar de solo total).
- Links de descarga XML y CDR junto al PDF existente.

### 4. UI Panel DEMO (app/admin/components/NubefactDemoPanel.tsx)
- Link de descarga CDR añadido en resultados.

### 5. Tests (\_\_tests\_\_/)
- `billing-tax.test.ts` — 25 tests: períodos fiscales, fronteras año, fórmula IGV inversa, zona horaria Lima.
- `billing-mock.test.ts` — 26 tests: 16 escenarios de facturación completos.
- `vitest.config.mjs` + `package.json` — Vitest 3.2.7 (compatible con @types/node@20).

---

## Variables de entorno Vercel

### Production — vars configuradas hoy
| Variable | Valor | Tipo | Entorno |
|---|---|---|---|
| NUBEFACT_DEMO_SERIE_BOLETA_INICIO | 16 (BBB1-16) | Secret | Production |
| NUBEFACT_DEMO_SERIE_FACTURA_INICIO | 4 (FFF1-4) | Secret | Production |

### Preview — vars añadidas para testing
| Variable | Valor | Tipo | Entorno |
|---|---|---|---|
| NUBEFACT_DEMO_ENABLED | true | Secret | Preview |
| NUBEFACT_DEMO_SERIE_BOLETA_INICIO | 16 | Secret | Preview |
| NUBEFACT_DEMO_SERIE_FACTURA_INICIO | 4 | Secret | Preview |

### Producción — auditoría completa (30 vars)
- **Activas confirmadas:** UPSTASH_REDIS_REST_URL/TOKEN, BILLING_MODE, ADMIN_*, OPERATOR_*, NUBEFACT_DEMO_*, MERCADOPAGO_ACCESS_TOKEN, MP_ACCESS_TOKEN, CLOUDINARY_*, DELIVERY_PIN, FOOTBALL_API_KEY, ODDS_API_KEY
- **Legacy / posible eliminación:** UPSTASH_REDIS_REST_KV_* (5 vars, 332d, no referenciadas en código), REDIS_URL (319d, formato rediss://, no referenciada)
- **Faltantes en Vercel (en .env.local):** BIRTHDAY_EMAIL_* — alertas cumpleaños no funcionan en producción

---

## Configuración fiscal

```
TAX_CONFIG (lib/sales-types.ts):
  2026 (nov-dic):  10.5% = IGV 8% + IPM 2.5%  |  confirmed=false
  2027 (ene-dic):  15%   = IGV 12% + IPM 3%    |  confirmed=false
  ADVERTENCIA: confirmed=false bloquea emisión real. Actualizar con confirmación del contador.
```

---

## Guards fiscales (4 capas)

| Guard | Estado |
|---|---|
| `BILLING_MODE !== "production"` | ✅ Activo |
| `NUBEFACT_DEMO_ENABLED === "true"` | ✅ Activo (Production) |
| `fecha <= 2026-12-31` | ⚠️ Expira en 5 días |
| URL + TOKEN de DEMO presentes | ✅ Configurados |
| `confirmed === false` en TAX_CONFIG | ✅ Bloquea emisión real |

**ACCIÓN REQUERIDA antes de 2027-01-01:** El guard de fecha expirará. Para continuar emitiendo en DEMO en 2027, actualizar `NUBEFACT_DEMO_EXPIRES_DATE` o extender la lógica de fecha en `billing-demo.ts`.

---

## Correlativos Redis (estado al 2026-12-26)

| Serie | Key Redis | Último emitido | INICIO configurado |
|---|---|---|---|
| BBB1 | correlativo:DEMO:BBB1 | 16 (Nubefact DEMO) | ✅ 16 (Production) |
| FFF1 | correlativo:DEMO:FFF1 | 4 (Nubefact DEMO) | ✅ 4 (Production) |

Los keys Redis se inicializan en el primer uso post-deploy. Usar `/api/admin/nubefact-demo-estado` para verificar estado real.

---

## Pasos pendientes antes de go-live fiscal

1. **Contador:** Confirmar régimen tributario exacto para 2027. Actualizar `confirmed=true` en `TAX_CONFIG` en `lib/sales-types.ts`.
2. **Guard de fecha:** Extender o ajustar `NUBEFACT_DEMO_EXPIRES_DATE` para DEMO en 2027 si se necesita seguir probando.
3. **Deploy a producción:** Mergear `feature/nubefact-hardening-facturacion` → `main` para que las nuevas vars `SERIE_INICIO` y el hardening de correlativos estén activos en producción.
4. **Verificar correlativo en producción:** Tras deploy, llamar `/api/admin/nubefact-demo-estado` y confirmar `emision_habilitada: true`.
5. **Autorización fiscal explícita:** Cambiar `BILLING_MODE` de `demo` → `production` SOLO con confirmación escrita del responsable.

---

## Rollback

Si algo falla, revertir a commit `b06f97e` (pre-rama). Los cambios son aditivos y no rompen funcionalidad existente. Las vars de Vercel pueden eliminarse sin impacto hasta que se use la nueva lógica de correlativos.

---

## Tests

```
npm test
# 2 test files, 51 tests, 0 failures
# billing-tax.test.ts  (25 tests) — períodos, fronteras, IGV inverso
# billing-mock.test.ts (26 tests) — 16 escenarios completos de facturación
```
