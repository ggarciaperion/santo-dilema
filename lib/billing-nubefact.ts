// ============================================================
// NUBEFACT BILLING PROVIDER — Adaptador para facturación electrónica real
// Santo Dilema Fase 4A
// ============================================================
//
// IMPORTANTE: Este proveedor requiere configuración completa antes de usar.
// Por defecto, el sistema usa BILLING_MODE=mock (simulación).
//
// Para activar Nubefact real:
//   1. Obtener cuenta Nubefact independiente para Santo Dilema
//      (NO usar cuenta Qoricash ni ninguna cuenta de otra empresa)
//   2. Configurar las variables de entorno:
//      BILLING_MODE=nubefact
//      NUBEFACT_TOKEN=<token de api de Nubefact>
//      NUBEFACT_RUC_EMISOR=<RUC confirmado con contador>
//      NUBEFACT_RAZON_SOCIAL=<Razón social exacta en SUNAT>
//      NUBEFACT_SERIE_BOLETA=B001   (ajustar según series habilitadas)
//      NUBEFACT_SERIE_FACTURA=F001
//      NUBEFACT_URL_API=https://api.nubefact.com/api/v1/
//   3. Confirmar régimen tributario y series con contador
//   4. Realizar pruebas en modo demo de Nubefact antes de producción
//
// ANTI-DUPLICACIÓN:
//   - El correlativo se reserva ANTES de llamar a Nubefact
//   - Si la llamada falla, el correlativo se "quema" (no se reutiliza)
//     para evitar problemas con SUNAT (números de serie duplicados)
//   - La capa de idempotencia está en /api/ventas/[id]/comprobante:
//     antes de llamar a este provider, el route verifica si ya existe
//     un comprobante activo para la venta
//   - Timeout: 15s. Si Nubefact no responde, se guarda estado "pendiente"
//     para reintentar manualmente desde FacturacionAdmin
//
// REINICIO DE SERVIDOR:
//   - El estado "pendiente" en DB permite recuperar tras reinicio
//   - Al reiniciar, el FacturacionAdmin muestra comprobantes pendientes
//   - Staff puede re-emitir o confirmar manualmente
//
// API NUBEFACT (referencia):
//   POST {url}/comprobantes — emite boleta/factura
//   POST {url}/bajas — solicita baja (anulación)
//   Autenticación: Authorization: Token {NUBEFACT_TOKEN}
//   Docs: https://www.nubefact.com/api-docs/
// ============================================================

import type { BillingProvider, BillingResult, BajaResult } from "./billing-provider";
import type { MockComprobante, EmitComprobanteRequest, Sale } from "./sales-types";
import { getTaxConfigForDate, limaDateISO } from "./sales-types";

// ── Env vars (must be set for real billing) ──────────────────────────────────
const NUBEFACT_URL    = process.env.NUBEFACT_URL_API       ?? "https://api.nubefact.com/api/v1/";
const NUBEFACT_TOKEN  = process.env.NUBEFACT_TOKEN          ?? "";
const NUBEFACT_RUC    = process.env.NUBEFACT_RUC_EMISOR     ?? "";
const NUBEFACT_RAZON  = process.env.NUBEFACT_RAZON_SOCIAL   ?? "SANTO DILEMA";
const SERIE_BOLETA    = process.env.NUBEFACT_SERIE_BOLETA   ?? "B001";
const SERIE_FACTURA   = process.env.NUBEFACT_SERIE_FACTURA  ?? "F001";
const EMIT_TIMEOUT_MS = 15_000;

// ── Nubefact tipo_de_comprobante codes ───────────────────────────────────────
const TIPO_BOLETA  = 2;  // Boleta de venta electrónica
const TIPO_FACTURA = 1;  // Factura electrónica
const TIPO_NOTA_CR = 7;  // Nota de crédito

// ── Helpers ──────────────────────────────────────────────────────────────────

function toNubefactDate(isoDateOrNow: string | null): string {
  const d = isoDateOrNow ? new Date(isoDateOrNow) : new Date();
  const y = d.toLocaleString("sv-SE", { timeZone: "America/Lima" }).slice(0, 10);
  return y;
}

function buildNubefactItems(sale: Sale, tasaIgv: number) {
  const items = sale.cart.map((item) => {
    const precioUnitario = +(item.price).toFixed(2);
    const cantidad       = item.qty;
    const totalItem      = +(precioUnitario * cantidad).toFixed(2);
    const valorUnitario  = +(precioUnitario / (1 + tasaIgv)).toFixed(6);
    const igvItem        = +(totalItem - valorUnitario * cantidad).toFixed(2);

    return {
      unidad_de_medida:            "ZZ",
      codigo:                       item.id,
      descripcion:                  item.name ?? item.id,
      cantidad,
      valor_unitario:               +valorUnitario.toFixed(2),
      precio_unitario:              precioUnitario,
      descuento:                    "",
      subtotal:                     +(valorUnitario * cantidad).toFixed(2),
      tipo_de_igv:                  1, // Gravado — operación onerosa
      igv:                          igvItem,
      total:                        totalItem,
      anticipo_regularizacion:      false,
      anticipo_documento_serie:     "",
      anticipo_documento_numero:    "",
    };
  });

  if (sale.deliveryCost > 0) {
    const precioUnitario = +(sale.deliveryCost).toFixed(2);
    const valorUnitario  = +(precioUnitario / (1 + tasaIgv)).toFixed(2);
    const igvItem        = +(precioUnitario - valorUnitario).toFixed(2);
    items.push({
      unidad_de_medida:            "ZZ",
      codigo:                       "DELIVERY",
      descripcion:                  "Servicio de delivery",
      cantidad:                     1,
      valor_unitario:               valorUnitario,
      precio_unitario:              precioUnitario,
      descuento:                    "",
      subtotal:                     valorUnitario,
      tipo_de_igv:                  1,
      igv:                          igvItem,
      total:                        precioUnitario,
      anticipo_regularizacion:      false,
      anticipo_documento_serie:     "",
      anticipo_documento_numero:    "",
    });
  }

  return items;
}

function buildNubefactPayload(
  sale: Sale,
  request: EmitComprobanteRequest,
  correlativo: number,
  tasaIgv: number
) {
  const isBoleta = request.tipo !== "factura";
  const serie    = isBoleta ? SERIE_BOLETA : SERIE_FACTURA;
  const tipoCode = isBoleta ? TIPO_BOLETA  : TIPO_FACTURA;

  // Use split importe or full sale total
  const totalConIgv = request.importe ?? sale.totalPrice;
  const totalSinIgv = +(totalConIgv / (1 + tasaIgv)).toFixed(2);
  const totalIgv    = +(totalConIgv - totalSinIgv).toFixed(2);
  const items       = request.items?.length
    ? request.items.map((it) => ({
        unidad_de_medida:         "ZZ",
        codigo:                   it.codigo,
        descripcion:              it.descripcion,
        cantidad:                 it.cantidad,
        valor_unitario:           it.valorUnitario ?? +(it.precioUnitario / (1 + tasaIgv)).toFixed(2),
        precio_unitario:          it.precioUnitario,
        descuento:                "",
        subtotal:                 +((it.valorUnitario ?? it.precioUnitario / (1 + tasaIgv)) * it.cantidad).toFixed(2),
        tipo_de_igv:              1,
        igv:                      it.igv ?? +(it.total - (it.valorUnitario ?? it.precioUnitario / (1 + tasaIgv)) * it.cantidad).toFixed(2),
        total:                    it.total,
        anticipo_regularizacion:  false,
        anticipo_documento_serie: "",
        anticipo_documento_numero:"",
      }))
    : buildNubefactItems(sale, tasaIgv);

  // Receptor fiscal — use explicit receptor data only (Bloque 1: never auto-use client profile)
  // receptorTipoDoc: 0=sin doc (consumidor final), 1=DNI, 6=RUC
  let clienteTipo: 0 | 1 | 6;
  let clienteDoc: string;
  let clienteDenom = request.receptorNombre || "—";

  if (request.receptorTipoDoc !== undefined) {
    // Explicit override from request
    clienteTipo = request.receptorTipoDoc as 0 | 1 | 6;
    clienteDoc  = request.receptorDoc ?? (clienteTipo === 0 ? "-" : "");
  } else if (!isBoleta && request.receptorDoc?.length === 11) {
    // Factura with RUC
    clienteTipo = 6;
    clienteDoc  = request.receptorDoc;
  } else if (isBoleta && request.receptorDoc?.length === 8) {
    // Boleta con DNI
    clienteTipo = 1;
    clienteDoc  = request.receptorDoc;
  } else {
    // Consumidor final (boleta simple) — SUNAT/Nubefact format: tipo=0, doc="-"
    clienteTipo = 0;
    clienteDoc  = "-";
    clienteDenom = "-";
  }

  return {
    operacion:                   "generar_comprobante",
    tipo_de_comprobante:          tipoCode,
    serie,
    numero:                       correlativo,
    sunat_transaction:            1,
    cliente_tipo_de_documento:    clienteTipo,
    cliente_numero_de_documento:  clienteDoc,
    cliente_denominacion:         clienteDenom,
    cliente_direccion:            request.receptorDireccion ?? "",
    cliente_email:                request.receptorEmail ?? "",
    fecha_de_emision:             toNubefactDate(sale.fecha ?? null),
    moneda:                       1,  // 1 = PEN
    tipo_de_cambio:               "",
    porcentaje_de_igv:            +(tasaIgv * 100).toFixed(2),
    descuento_global:             0,
    total_descuento:              0,
    total_anticipo:               0,
    total_gravada:                totalSinIgv,
    total_inafecta:               0,
    total_exonerada:              0,
    total_igv:                    totalIgv,
    total_gratuita:               0,
    total_otros_cargos:           0,
    total:                        totalConIgv,
    percepcion_tipo:              "",
    percepcion_base_imponible:    0,
    total_percepcion:             0,
    total_incluido_percepcion:    totalConIgv,
    detraccion:                   false,
    observaciones:                `Venta ${sale.id}`,
    items,
  };
}

// ── NubefactProvider ─────────────────────────────────────────────────────────

export class NubefactProvider implements BillingProvider {
  readonly name = "nubefact";
  readonly isSimulation = false;

  async emitirComprobante(
    sale: Sale,
    request: EmitComprobanteRequest,
    correlativo: number
  ): Promise<BillingResult> {
    if (!NUBEFACT_TOKEN || !NUBEFACT_RUC) {
      return {
        success: false,
        error: "NUBEFACT_TOKEN y NUBEFACT_RUC_EMISOR son requeridos. Configure las variables de entorno.",
      };
    }

    // Use the tax config for the sale's commercial date, not today
    const emisionDate = sale.fecha ?? limaDateISO();
    const taxCfg = getTaxConfigForDate(emisionDate);
    if (taxCfg.tasaIgv === null) {
      return {
        success: false,
        error: `Tasa IGV no configurada para ${emisionDate} (régimen: ${taxCfg.regimen}). Confirmar con contador.`,
      };
    }
    if (!taxCfg.confirmed) {
      return {
        success: false,
        error: `Período tributario ${emisionDate} no confirmado con contador (${taxCfg.regimen}). Validar requisitos antes de emitir comprobantes reales.`,
      };
    }

    const isBoleta = request.tipo !== "factura";
    const serie    = isBoleta ? SERIE_BOLETA : SERIE_FACTURA;

    const payload = buildNubefactPayload(sale, request, correlativo, taxCfg.tasaIgv);

    let response: Response;
    try {
      const controller = new AbortController();
      const timeoutId  = setTimeout(() => controller.abort(), EMIT_TIMEOUT_MS);
      response = await fetch(`${NUBEFACT_URL}comprobantes`, {
        method:  "POST",
        headers: {
          "Content-Type":  "application/json",
          "Authorization": `Token ${NUBEFACT_TOKEN}`,
        },
        body:   JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
    } catch (err: any) {
      // Timeout or network error — return "pendiente" so staff can retry
      const isTimeout = err.name === "AbortError";
      return {
        success: false,
        error:   isTimeout ? "Timeout al contactar Nubefact (>15s). El comprobante queda pendiente para reintentar." : `Error de red: ${err.message}`,
      };
    }

    let nubefactBody: any;
    try { nubefactBody = await response.json(); } catch { nubefactBody = {}; }

    if (!response.ok) {
      return {
        success: false,
        error:   nubefactBody?.errors
          ? `Nubefact error: ${JSON.stringify(nubefactBody.errors)}`
          : `Nubefact HTTP ${response.status}: ${nubefactBody?.message ?? "error desconocido"}`,
      };
    }

    // Map Nubefact response to MockComprobante shape
    const importe = request.importe ?? sale.totalPrice;
    const comprobante: MockComprobante = {
      id:              `NF-${Date.now()}-${correlativo}`,
      saleId:          sale.id,
      idempotencyKey:  request.idempotencyKey,
      tipo:            request.tipo ?? "boleta",
      modalidad:       request.modalidad,
      serie,
      numero:          correlativo,
      estado:          "emitido",

      emisorNombre:    NUBEFACT_RAZON,
      emisorRuc:       NUBEFACT_RUC,

      // Receptor fiscal — explicit only, no auto-fallback to client profile (Bloque 1)
      receptorTipoDoc: request.receptorTipoDoc,
      receptorDoc:     request.receptorDoc,
      receptorNombre:  request.receptorNombre,
      receptorEmail:   request.receptorEmail,
      receptorDireccion: request.receptorDireccion,

      importe,
      montoBase:       +(importe / (1 + taxCfg.tasaIgv)).toFixed(2),
      montoIgv:        +(importe - importe / (1 + taxCfg.tasaIgv)).toFixed(2),
      montoTotal:      importe,

      items:           sale.cart.map(i => ({
        codigo:         i.id,
        descripcion:    i.name ?? i.id,
        cantidad:       i.qty,
        precioUnitario: i.price,
        valorUnitario:  +(i.price / (1 + taxCfg.tasaIgv!)).toFixed(2),
        igv:            +(i.price - i.price / (1 + taxCfg.tasaIgv!)).toFixed(2),
        total:          i.price * i.qty,
      })),

      pdfUrl:         nubefactBody?.enlace_del_pdf ?? nubefactBody?.pdf_link ?? undefined,
      xmlUrl:         nubefactBody?.enlace_del_xml ?? undefined,
      cdrUrl:         nubefactBody?.enlace_del_cdr ?? undefined,
      providerRef:    nubefactBody?.hash ?? nubefactBody?.numero_ticket ?? undefined,
      simulacionNota: "",  // Not a simulation
      createdAt:      new Date().toISOString(),
      emitidoAt:      new Date().toISOString(),
    };

    return { success: true, comprobante };
  }

  async solicitarBaja(
    comprobante: MockComprobante,
    motivo: string
  ): Promise<BajaResult> {
    if (!NUBEFACT_TOKEN) {
      return { success: false, error: "NUBEFACT_TOKEN no configurado" };
    }

    const fechaBaja = toNubefactDate(null);
    const bajaPayload = {
      operacion:           "generar_baja",
      tipo_de_comprobante: comprobante.tipo === "factura" ? TIPO_FACTURA : TIPO_BOLETA,
      serie:               comprobante.serie,
      numero:              comprobante.numero,
      fecha_de_emision:    fechaBaja,
      motivo_de_baja:      motivo,
    };

    let response: Response;
    try {
      const controller = new AbortController();
      const timeoutId  = setTimeout(() => controller.abort(), EMIT_TIMEOUT_MS);
      response = await fetch(`${NUBEFACT_URL}bajas`, {
        method:  "POST",
        headers: {
          "Content-Type":  "application/json",
          "Authorization": `Token ${NUBEFACT_TOKEN}`,
        },
        body:   JSON.stringify(bajaPayload),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
    } catch (err: any) {
      return { success: false, error: `Error de red: ${err.message}` };
    }

    if (!response.ok) {
      let body: any = {};
      try { body = await response.json(); } catch {}
      return { success: false, error: `Nubefact baja HTTP ${response.status}: ${body?.message ?? "error"}` };
    }

    return { success: true };
  }
}
