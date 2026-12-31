# Checklist de Producción — Facturación Electrónica T1

Santo Dilema · Terminal 1 · 2026-12-30

---

## A. Boleta Genérica (consumidor final)

**Requisitos previos:**
- [ ] `BILLING_MODE=production` en Vercel
- [ ] `NUBEFACT_PROD_TOKEN` configurado (token real de Nubefact)
- [ ] `NUBEFACT_PROD_RUC` = RUC real del emisor (confirmado con contador)
- [ ] `NUBEFACT_PROD_RAZON_SOCIAL` = razón social legal
- [ ] `NUBEFACT_PROD_SERIE_BOLETA` = serie habilitada en Nubefact (ej. `B001`)
- [ ] Régimen tributario confirmado en `lib/sales-types.ts` (`confirmed: true`)
- [ ] Tasa IGV confirmada con contador (Ley 31556/32219 para restaurantes: 10.5% en 2026)
- [ ] `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN` configurados
- [ ] `NUBEFACT_PROD_SERIE_BOLETA_INICIO` = último correlativo emitido en Nubefact

**Pasos de validación:**
1. Realizar venta de prueba con monto < S/700 (ej. S/22.00), sin datos del cliente
2. Verificar en panel admin: estado `emitido`, `aceptada_por_sunat: true`
3. Descargar PDF y verificar datos del emisor y monto
4. Verificar correlativo en Nubefact coincide con el esperado

**Evidencia requerida:**
- Captura del PDF del comprobante
- Log del servidor mostrando `emitido` y hash SUNAT
- Consulta exitosa del comprobante en Nubefact

---

## B. Boleta con DNI

**Requisitos previos:** (mismos que A) +
- [ ] Campo DNI visible y validado en el formulario de venta (8 dígitos)
- [ ] Nombre del cliente requerido cuando hay DNI

**Pasos de validación:**
1. Realizar venta con DNI `12345678` y nombre `CLIENTE PRUEBA`
2. Verificar comprobante: `receptorTipoDoc: 1`, `receptorDoc: "12345678"`
3. Verificar nombre en PDF del comprobante

**Evidencia requerida:**
- Captura del formulario con DNI ingresado
- PDF con nombre y DNI del receptor

---

## C. Boleta con RUC (cuando el comprador lo solicita)

**Nota SUNAT:** No existe límite general para identificar compradores con RUC en boletas
(el límite S/700 era del RUS, que fue derogado). Un comprador puede solicitar boleta
con su RUC si lo prefiere a la factura.

**Requisitos previos:** (mismos que A) +
- [ ] Formulario permite ingresar RUC (11 dígitos) como alternativa al DNI
- [ ] Admin puede seleccionar "boleta" explícitamente aunque haya RUC

**Pasos de validación:**
1. Ingresar RUC `20123456789` con `opts.tipo=boleta`
2. Verificar comprobante generado es tipo BOLETA con `receptorTipoDoc: 6`

---

## D. Factura Electrónica con RUC

**Requisitos previos:** (mismos que A) +
- [ ] `NUBEFACT_PROD_SERIE_FACTURA` = serie habilitada en Nubefact (ej. `F001`)
- [ ] `NUBEFACT_PROD_SERIE_FACTURA_INICIO` = último correlativo de facturas
- [ ] Formulario de venta tiene campo RUC con validación de 11 dígitos
- [ ] Campo razón social / nombre empresa requerido cuando hay RUC

**Pasos de validación:**
1. Ingresar RUC `20123456789`, razón social `EMPRESA DEMO SAC`
2. Verificar comprobante: tipo=`factura`, `receptorTipoDoc: 6`
3. Verificar que el PDF es tipo FACTURA (no boleta)
4. Verificar `aceptada_por_sunat: true` en el panel

**Evidencia requerida:**
- PDF de factura con datos completos del receptor
- Comprobante en panel admin con estado `emitido`

---

## Configuración previa en Nubefact

**Antes de activar producción:**
1. Confirmar con Nubefact que la cuenta está en modo **producción** (no demo)
2. Verificar series habilitadas: `B001` (boletas), `F001` (facturas)
3. Configurar `NUBEFACT_PROD_SERIE_BOLETA_INICIO` y `_FACTURA_INICIO` con los últimos
   números emitidos en la cuenta de Nubefact (evita duplicados de correlativo)
4. Confirmar RUC del emisor con SUNAT (consulta en sunat.gob.pe)
5. Confirmar régimen tributario con contador antes de fijar `confirmed: true`

---

## Mecanismos de Conciliación

**Duplicados:** El sistema verifica `ventaId` antes de emitir. Si Nubefact reporta
código 23 (ya existe), consulta y valida el comprobante existente antes de asociarlo.

**Correlativos perdidos:** Si un correlativo se reservó pero la emisión falló:
- El número queda "quemado" en Redis
- Nubefact puede tener huecos en la serie (aceptado por SUNAT)
- Revisar logs del servidor para identificar correlativos sin comprobante asociado

**Consulta de estado:** `GET /api/admin/nubefact-demo-estado` en DEMO,
equivalente en producción por implementar (dependencia T3).

**Período de pruebas DEMO:** Configurar `NUBEFACT_DEMO_EXPIRY` si Nubefact extiende
el período de cuenta demo más allá de `2027-03-31`.

---

## Riesgos y Dependencias

| Riesgo | Impacto | Mitigación |
|--------|---------|------------|
| Régimen tributario no confirmado | Emisión bloqueada en prod | Confirmar con contador antes de activar |
| Serie no habilitada en Nubefact | Error 400 en emisión | Verificar en panel Nubefact |
| Correlativo inicial incorrecto | Duplicado con emisiones previas | Configurar `*_INICIO` correctamente |
| Redis no disponible en producción | Falla correlativo en prod | Redis es obligatorio en BILLING_MODE=production |
| `confirmed=false` en sales-types | Bloquea toda emisión real | Actualizar solo con validación del contador |
