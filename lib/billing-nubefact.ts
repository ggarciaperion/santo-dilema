// ============================================================
// NUBEFACT BILLING PROVIDER — Adaptador corregido contra manual oficial v3.1
// Santo Dilema — Fase 4B/4C
// ============================================================
//
// CORRECCIONES APLICADAS (vs v1):
//   - cliente_tipo_de_documento: "-" (consumidor final), "1" (DNI), "6" (RUC) — strings, no enteros
//     El código 0 corresponde a exportaciones sin RUC, NO a consumidor final.
//   - fecha_de_emision: Lima today en DD-MM-YYYY. El manual indica "debe ser la fecha actual".
//     La fecha histórica del pedido (sale.fecha) se guarda solo como referencia interna.
//   - URL: POST directo a la RUTA configurada. Sin sufijos /comprobantes ni /bajas.
//   - Authorization header: valor del token directamente. Sin "Bearer" ni "Token" prefix.
//   - Operaciones correctas: generar_comprobante, consultar_comprobante,
//     generar_anulacion, consultar_anulacion
//   - tipo_de_comprobante: 1=Factura, 2=Boleta, 3=Nota de crédito, 4=Nota de débito
//   - Verificar aceptada_por_sunat (no interpretar HTTP 200 como aceptación automática)
//   - Manejo de código SUNAT 23 (documento ya existe en Nubefact → consultar existente)
//   - Campos opcionales como "" (string vacío) según especificación del manual
//   - Incluir enviar_automaticamente_a_la_sunat: true, cancelado: true
//
// MODOS:
//   BILLING_MODE=demo       → NUBEFACT_DEMO_* vars, cuenta demo, sin validez fiscal
//   BILLING_MODE=production → NUBEFACT_PROD_* vars, emisión real SUNAT (deshabilitado)
//
// ANTI-DUPLICACIÓN:
//   El correlativo se reserva ANTES de llamar a Nubefact.
//   Si Nubefact devuelve código 23 (ya existe), se consulta y retorna el existente.
//   La capa de idempotencia por clave está en /api/ventas/[id]/comprobante.
// ============================================================

import type { BillingProvider, BillingResult, BajaResult } from "./billing-provider";
import type { MockComprobante, EmitComprobanteRequest, Sale } from "./sales-types";
import { getTaxConfigForDate, limaDateISO } from "./sales-types";

const EMIT_TIMEOUT_MS = 15_000;

// Tipos de comprobante según manual Nubefact
const NUBEFACT_TIPO_FACTURA  = 1;
const NUBEFACT_TIPO_BOLETA   = 2;
const NUBEFACT_TIPO_NC       = 3;  // Nota de crédito
const NUBEFACT_TIPO_ND       = 4;  // Nota de débito

// cliente_tipo_de_documento según manual Nubefact (todos strings)
const DOC_TIPO_RUC            = "6";   // RUC
const DOC_TIPO_DNI            = "1";   // DNI
const DOC_TIPO_CONSUMIDOR     = "-";   // Ventas menores a S/700 / consumidor final

// ── Config por modo ───────────────────────────────────────────────────────────

interface NubefactConfig {
  url:          string;  // Ruta completa (incluye el UUID de la cuenta)
  token:        string;  // Token de API (valor directo en Authorization header)
  ruc:          string;  // RUC emisor
  razonSocial:  string;  // Razón social emisor
  serieBoleta:  string;  // Serie para boletas (ej: B001)
  serieFactura: string;  // Serie para facturas (ej: F001)
  isDemoMode:   boolean; // true → bypass confirmed check, mostrar badge DEMO
}

function getDemoConfig(): NubefactConfig {
  return {
    url:          process.env.NUBEFACT_DEMO_URL          ?? "",
    token:        process.env.NUBEFACT_DEMO_TOKEN         ?? "",
    ruc:          process.env.NUBEFACT_DEMO_RUC           ?? "",
    razonSocial:  process.env.NUBEFACT_DEMO_RAZON_SOCIAL  ?? "SANTO DILEMA DEMO",
    serieBoleta:  process.env.NUBEFACT_DEMO_SERIE_BOLETA  ?? "B001",
    serieFactura: process.env.NUBEFACT_DEMO_SERIE_FACTURA ?? "F001",
    isDemoMode:   true,
  };
}

function getProdConfig(): NubefactConfig {
  return {
    url:          process.env.NUBEFACT_PROD_URL          ?? "",
    token:        process.env.NUBEFACT_PROD_TOKEN         ?? "",
    ruc:          process.env.NUBEFACT_PROD_RUC           ?? "",
    razonSocial:  process.env.NUBEFACT_PROD_RAZON_SOCIAL  ?? "SANTO DILEMA SAC",
    serieBoleta:  process.env.NUBEFACT_PROD_SERIE_BOLETA  ?? "B001",
    serieFactura: process.env.NUBEFACT_PROD_SERIE_FACTURA ?? "F001",
    isDemoMode:   false,
  };
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Lima today in DD-MM-YYYY format.
 * El manual Nubefact indica: "fecha_de_emision debe ser la fecha actual."
 * Se usa la zona horaria America/Lima independientemente de la fecha histórica del pedido.
 */
function limaEmisionDate(): string {
  const now  = new Date();
  const lima = new Date(now.toLocaleString("en-US", { timeZone: "America/Lima" }));
  const d    = String(lima.getDate()).padStart(2, "0");
  const m    = String(lima.getMonth() + 1).padStart(2, "0");
  const y    = lima.getFullYear();
  return `${d}-${m}-${y}`;
}

/** Resolve Nubefact cliente_tipo_de_documento string from request */
function resolveClienteTipo(request: EmitComprobanteRequest): string {
  const trd = request.receptorTipoDoc;
  if (trd === 6 || (!trd && request.receptorDoc?.length === 11)) return DOC_TIPO_RUC;
  if (trd === 1 || (!trd && request.receptorDoc?.length === 8))  return DOC_TIPO_DNI;
  return DOC_TIPO_CONSUMIDOR;
}

/** Build Nubefact item lines from sale cart + optional delivery */
function buildItemLines(sale: Sale, tasaIgv: number, totalConIgv: number) {
  const isFullSale = Math.abs((sale.totalPrice ?? 0) - totalConIgv) < 0.01;

  if (!isFullSale) {
    // Split/division: single summary line for the partial amount
    const totalSinIgv = +(totalConIgv / (1 + tasaIgv)).toFixed(2);
    const igvLine     = +(totalConIgv - totalSinIgv).toFixed(2);
    return [{
      unidad_de_medida:            "ZZ",
      codigo:                      "SD-SPLIT",
      descripcion:                 "Consumo gastronómico (parcial)",
      cantidad:                    1,
      valor_unitario:              totalSinIgv,
      precio_unitario:             totalConIgv,
      descuento:                   "",
      subtotal:                    totalSinIgv,
      tipo_de_igv:                 1,
      igv:                         igvLine,
      total:                       totalConIgv,
      anticipo_regularizacion:     false,
      anticipo_documento_serie:    "",
      anticipo_documento_numero:   "",
    }];
  }

  const lines: any[] = sale.cart.map((item) => {
    const precioUnitario = +(item.price).toFixed(2);
    const cantidad       = item.qty;
    const valorUnitario  = +(precioUnitario / (1 + tasaIgv)).toFixed(2);
    const subtotal       = +(valorUnitario * cantidad).toFixed(2);
    const igvLine        = +(precioUnitario * cantidad - subtotal).toFixed(2);
    const total          = +(precioUnitario * cantidad).toFixed(2);
    return {
      unidad_de_medida:            "ZZ",
      codigo:                      item.commercialCode ?? item.id ?? "SD",
      descripcion:                 (item.name ?? item.id ?? "Consumo gastronómico").slice(0, 250),
      cantidad,
      valor_unitario:              valorUnitario,
      precio_unitario:             precioUnitario,
      descuento:                   "",
      subtotal,
      tipo_de_igv:                 1,
      igv:                         igvLine,
      total,
      anticipo_regularizacion:     false,
      anticipo_documento_serie:    "",
      anticipo_documento_numero:   "",
    };
  });

  if ((sale.deliveryCost ?? 0) > 0) {
    const precioUnitario = +(sale.deliveryCost).toFixed(2);
    const valorUnitario  = +(precioUnitario / (1 + tasaIgv)).toFixed(2);
    const igvLine        = +(precioUnitario - valorUnitario).toFixed(2);
    lines.push({
      unidad_de_medida:            "ZZ",
      codigo:                      "SD-DEL",
      descripcion:                 "Servicio de delivery",
      cantidad:                    1,
      valor_unitario:              valorUnitario,
      precio_unitario:             precioUnitario,
      descuento:                   "",
      subtotal:                    valorUnitario,
      tipo_de_igv:                 1,
      igv:                         igvLine,
      total:                       precioUnitario,
      anticipo_regularizacion:     false,
      anticipo_documento_serie:    "",
      anticipo_documento_numero:   "",
    });
  }

  return lines;
}

/** Build the full Nubefact payload for generar_comprobante */
function buildPayload(
  sale: Sale,
  request: EmitComprobanteRequest,
  correlativo: number,
  tasaIgv: number,
  cfg: NubefactConfig
) {
  const isBoleta       = request.tipo !== "factura";
  const serie          = isBoleta ? cfg.serieBoleta : cfg.serieFactura;
  const tipoCode       = isBoleta ? NUBEFACT_TIPO_BOLETA : NUBEFACT_TIPO_FACTURA;
  const totalConIgv    = +(request.importe ?? sale.totalPrice).toFixed(2);
  const totalSinIgv    = +(totalConIgv / (1 + tasaIgv)).toFixed(2);
  const totalIgv       = +(totalConIgv - totalSinIgv).toFixed(2);

  const clienteTipo    = resolveClienteTipo(request);
  const clienteDoc     = clienteTipo === DOC_TIPO_CONSUMIDOR ? "-" : (request.receptorDoc ?? "");
  // Nubefact requiere mínimo 3 caracteres en cliente_denominacion.
  // Para consumidor final (tipo "-") usamos "---" como placeholder.
  const clienteDenom   = clienteTipo === DOC_TIPO_CONSUMIDOR
    ? "---"
    : ((request.receptorNombre ?? "").slice(0, 100) || "---");
  const clienteDir     = request.receptorDireccion?.slice(0, 100) ?? "";
  const clienteEmail   = request.receptorEmail?.slice(0, 250) ?? "";

  const items = buildItemLines(sale, tasaIgv, totalConIgv);

  return {
    operacion:                      "generar_comprobante",
    tipo_de_comprobante:             tipoCode,
    serie,
    numero:                          correlativo,
    sunat_transaction:               1,

    // Receptor
    cliente_tipo_de_documento:       clienteTipo,
    cliente_numero_de_documento:     clienteDoc,
    cliente_denominacion:            clienteDenom,
    cliente_direccion:               clienteDir,
    cliente_email:                   clienteEmail,
    cliente_email_1:                 "",
    cliente_email_2:                 "",

    // Emisión — DEBE ser la fecha actual en Lima (no la fecha histórica del pedido)
    fecha_de_emision:                limaEmisionDate(),
    fecha_de_vencimiento:            "",

    moneda:                          1,  // 1 = Soles (PEN)
    tipo_de_cambio:                  "",
    porcentaje_de_igv:               +(tasaIgv * 100).toFixed(2),

    // Totales (campos opcionales vacíos como "")
    descuento_global:                "",
    total_descuento:                 "",
    total_anticipo:                  "",
    total_gravada:                   totalSinIgv,
    total_inafecta:                  "",
    total_exonerada:                 "",
    total_igv:                       totalIgv,
    total_gratuita:                  "",
    total_otros_cargos:              "",
    total:                           totalConIgv,

    // Percepción / retención / detracción — no aplica
    percepcion_tipo:                 "",
    percepcion_base_imponible:       "",
    total_percepcion:                "",
    total_incluido_percepcion:       "",
    retencion_tipo:                  "",
    retencion_base_imponible:        "",
    total_retencion:                 "",
    total_impuestos_bolsas:          "",
    detraccion:                      false,

    observaciones:                   "",
    documento_que_se_modifica_tipo:  "",
    documento_que_se_modifica_serie: "",
    documento_que_se_modifica_numero:"",
    tipo_de_nota_de_credito:         "",
    tipo_de_nota_de_debito:          "",

    enviar_automaticamente_a_la_sunat: true,
    enviar_automaticamente_al_cliente: false,
    condiciones_de_pago:             "",
    medio_de_pago:                   "",
    cancelado:                       true,
    placa_vehiculo:                  "",
    orden_compra_servicio:           "",
    formato_de_pdf:                  "",
    generado_por_contingencia:       "",
    bienes_region_selva:             "",
    servicios_region_selva:          "",

    items,
  };
}

// ── Validación de recuperación (código SUNAT 23) ─────────────────────────────
//
// Cuando Nubefact reporta que un comprobante ya existe, consultamos el documento
// existente y validamos que corresponde inequívocamente a la MISMA operación antes
// de asociarlo. Si alguna verificación crítica falla → error de conciliación.

interface RecuperacionContext {
  tipoCode:    number;   // 1=Factura, 2=Boleta
  serie:       string;
  correlativo: number;
  importe:     number;   // Con IGV
  today:       string;   // "DD-MM-YYYY" Lima
  receptorDoc?: string;  // Documento del receptor (si se proporcionó)
}

export function validarRecuperacion(
  existingDoc: any,
  ctx: RecuperacionContext
): { ok: true } | { ok: false; razon: string } {
  if (!existingDoc || typeof existingDoc !== "object") {
    return { ok: false, razon: "Documento recuperado vacío o malformado" };
  }

  // 1. Tipo de comprobante — crítico
  if (
    existingDoc.tipo_de_comprobante !== undefined &&
    existingDoc.tipo_de_comprobante !== ctx.tipoCode
  ) {
    return {
      ok: false,
      razon: `Tipo de comprobante no coincide: esperado ${ctx.tipoCode}, recuperado ${existingDoc.tipo_de_comprobante}`,
    };
  }

  // 2. Importe total — tolerancia S/0.10
  if (existingDoc.total !== undefined && typeof existingDoc.total === "number") {
    const diff = Math.abs(existingDoc.total - ctx.importe);
    if (diff > 0.10) {
      return {
        ok: false,
        razon: `Importe no coincide: esperado S/${ctx.importe.toFixed(2)}, recuperado S/${existingDoc.total.toFixed(2)}`,
      };
    }
  }

  // 3. Moneda — debe ser PEN (1)
  if (existingDoc.moneda !== undefined && existingDoc.moneda !== 1) {
    return {
      ok: false,
      razon: `Moneda no coincide: esperado 1 (PEN), recuperado ${existingDoc.moneda}`,
    };
  }

  // 4. Fecha de emisión — debe ser la fecha Lima de hoy
  if (
    existingDoc.fecha_de_emision !== undefined &&
    existingDoc.fecha_de_emision !== ctx.today
  ) {
    return {
      ok: false,
      razon: `Fecha de emisión no coincide: esperado ${ctx.today}, recuperado ${existingDoc.fecha_de_emision}. Puede ser de otra sesión del mismo día o de otra fecha.`,
    };
  }

  // 5. Documento del receptor — solo si se proporcionó y no es consumidor final
  if (
    ctx.receptorDoc &&
    ctx.receptorDoc !== "-" &&
    ctx.receptorDoc !== "0" &&
    existingDoc.cliente_numero_de_documento !== undefined &&
    existingDoc.cliente_numero_de_documento !== ctx.receptorDoc
  ) {
    return {
      ok: false,
      razon: `Documento del receptor no coincide: esperado ${ctx.receptorDoc}, recuperado ${existingDoc.cliente_numero_de_documento}. Este comprobante pertenece a otro receptor. Requiere conciliación manual.`,
    };
  }

  return { ok: true };
}

// ── NubefactProvider ──────────────────────────────────────────────────────────

export class NubefactProvider implements BillingProvider {
  readonly name: string;
  readonly isSimulation = false;

  private cfg: NubefactConfig;

  constructor(cfg: NubefactConfig) {
    this.cfg  = cfg;
    this.name = cfg.isDemoMode ? "nubefact-demo" : "nubefact";
  }

  // ── Validaciones previas ──────────────────────────────────────────────────

  private validateConfig(): string | null {
    if (!this.cfg.url)   return "URL de Nubefact no configurada (NUBEFACT_DEMO_URL o NUBEFACT_PROD_URL).";
    if (!this.cfg.token) return "Token de Nubefact no configurado.";
    if (!this.cfg.ruc)   return "RUC del emisor no configurado.";
    return null;
  }

  // ── HTTP helper ───────────────────────────────────────────────────────────

  private async postToNubefact(payload: object): Promise<{ ok: boolean; status: number; body: any }> {
    const controller = new AbortController();
    const timeoutId  = setTimeout(() => controller.abort(), EMIT_TIMEOUT_MS);
    try {
      // Authorization: token directo (sin prefijos Bearer/Token — según manual Nubefact)
      const response = await fetch(this.cfg.url, {
        method:  "POST",
        headers: {
          "Content-Type":  "application/json",
          "Authorization": this.cfg.token,
        },
        body:   JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      let body: any;
      try { body = await response.json(); } catch { body = {}; }
      return { ok: response.ok, status: response.status, body };
    } catch (err: any) {
      clearTimeout(timeoutId);
      const isTimeout = err.name === "AbortError";
      throw new Error(isTimeout
        ? "Timeout al contactar Nubefact (>15s). Comprobante queda pendiente para reintentar."
        : `Error de red al contactar Nubefact: ${err.message}`
      );
    }
  }

  // ── Consultar comprobante existente (ej: tras código SUNAT 23) ────────────

  async consultarComprobante(
    tipo: number,
    serie: string,
    numero: number
  ): Promise<any | null> {
    const cfgErr = this.validateConfig();
    if (cfgErr) return null;
    try {
      const { ok, body } = await this.postToNubefact({
        operacion:           "consultar_comprobante",
        tipo_de_comprobante:  tipo,
        serie,
        numero,
      });
      return ok ? body : null;
    } catch {
      return null;
    }
  }

  // ── Emitir comprobante ────────────────────────────────────────────────────

  async emitirComprobante(
    sale: Sale,
    request: EmitComprobanteRequest,
    correlativo: number
  ): Promise<BillingResult> {
    // Validar configuración
    const cfgErr = this.validateConfig();
    if (cfgErr) return { success: false, error: cfgErr };

    // Validar tax config
    const emisionDate = limaDateISO();
    const taxCfg = getTaxConfigForDate(emisionDate);

    if (taxCfg.tasaIgv === null) {
      return {
        success: false,
        error: `Tasa IGV no configurada para ${emisionDate} (${taxCfg.regimen}). Confirmar con contador.`,
      };
    }

    // Demo: bypass confirmed check (no emite comprobantes fiscales reales)
    // Producción: requiere confirmación formal del contador
    if (!this.cfg.isDemoMode && !taxCfg.confirmed) {
      return {
        success: false,
        error: `Período tributario ${emisionDate} no confirmado con contador (${taxCfg.regimen}). ` +
               `Validar con contador antes de emitir comprobantes reales.`,
      };
    }

    const isBoleta = request.tipo !== "factura";
    const serie    = isBoleta ? this.cfg.serieBoleta : this.cfg.serieFactura;
    const tipoCode = isBoleta ? NUBEFACT_TIPO_BOLETA : NUBEFACT_TIPO_FACTURA;
    const importe  = +(request.importe ?? sale.totalPrice).toFixed(2);

    const payload = buildPayload(sale, request, correlativo, taxCfg.tasaIgv, this.cfg);

    let nubefactBody: any;
    let httpOk: boolean;
    let httpStatus: number;

    try {
      ({ ok: httpOk, status: httpStatus, body: nubefactBody } = await this.postToNubefact(payload));
    } catch (err: any) {
      return { success: false, error: err.message };
    }

    // Manejar HTTP errors — verificar si es "ya existe" (código SUNAT 23)
    if (!httpOk) {
      const errMsg: string = JSON.stringify(nubefactBody ?? "");
      const yaExiste = errMsg.includes("ya fue emitido") ||
                       errMsg.includes("ya existe") ||
                       errMsg.includes("ya emitido") ||
                       (nubefactBody?.sunat_responsecode === "23") ||
                       errMsg.includes("comprobante ya");

      if (yaExiste) {
        // Documento ya existe en Nubefact — consultar y validar antes de asociar
        const existing = await this.consultarComprobante(tipoCode, serie, correlativo);
        if (existing) {
          const validacion = validarRecuperacion(existing, {
            tipoCode, serie, correlativo, importe,
            today: limaEmisionDate(),
            receptorDoc: request.receptorDoc,
          });
          if (!validacion.ok) {
            return {
              success: false,
              error: `${serie}-${correlativo} ya existe en Nubefact pero no corresponde a esta operación (${validacion.razon}). Requiere conciliación manual antes de emitir.`,
            };
          }
          const comp = this.mapToComprobante(sale, request, correlativo, serie, taxCfg.tasaIgv, importe, existing);
          return { success: true, comprobante: comp };
        }
      }

      return {
        success: false,
        error: `Nubefact HTTP ${httpStatus}: ${
          nubefactBody?.errors
            ? JSON.stringify(nubefactBody.errors).slice(0, 300)
            : nubefactBody?.message ?? errMsg.slice(0, 200)
        }`,
      };
    }

    // HTTP 200 — verificar aceptación de SUNAT (HTTP 200 no garantiza aceptación)
    // Si sunat_responsecode = "23", el comprobante ya existía → validar antes de asociar
    if (nubefactBody?.sunat_responsecode === "23") {
      const existing = await this.consultarComprobante(tipoCode, serie, correlativo);
      if (!existing) {
        // Código 23 pero no se pudo recuperar el documento para verificarlo —
        // nunca retornar success:true sin verificación inequívoca.
        return {
          success: false,
          error: `${serie}-${correlativo} ya existe en Nubefact (código 23) pero no se pudo recuperar para verificación. Requiere conciliación manual.`,
        };
      }
      const validacion = validarRecuperacion(existing, {
        tipoCode, serie, correlativo, importe,
        today: limaEmisionDate(),
        receptorDoc: request.receptorDoc,
      });
      if (!validacion.ok) {
        return {
          success: false,
          error: `${serie}-${correlativo} ya existe en Nubefact pero no corresponde a esta operación (${validacion.razon}). Requiere conciliación manual antes de emitir.`,
        };
      }
      const comp = this.mapToComprobante(sale, request, correlativo, serie, taxCfg.tasaIgv, importe, existing);
      return { success: true, comprobante: comp };
    }

    if (nubefactBody?.sunat_soap_error && String(nubefactBody.sunat_soap_error).trim()) {
      // In DEMO mode, SUNAT SOAP errors are expected (fictitious RUCs, test data).
      // The document was still registered in Nubefact — treat as emitido with SOAP note.
      if (!this.cfg.isDemoMode) {
        return {
          success: false,
          error: `Error SOAP SUNAT: ${nubefactBody.sunat_soap_error}`,
        };
      }
      // Demo: continue and map the comprobante, sunatNote will carry the SOAP error
    }

    // Comprobante emitido (aceptada_por_sunat puede ser false si está en proceso async)
    const comp = this.mapToComprobante(sale, request, correlativo, serie, taxCfg.tasaIgv, importe, nubefactBody);
    return { success: true, comprobante: comp };
  }

  // ── Map Nubefact response → MockComprobante ───────────────────────────────

  private mapToComprobante(
    sale: Sale,
    request: EmitComprobanteRequest,
    correlativo: number,
    serie: string,
    tasaIgv: number,
    importe: number,
    nf: any
  ): MockComprobante {
    const aceptada = nf?.aceptada_por_sunat === true;
    // Demo: Nubefact DEMO never submits to SUNAT, aceptada_por_sunat is always false.
    // A successful HTTP 200 from Nubefact DEMO means the document was registered — treat as emitido.
    const estadoFinal = (this.cfg.isDemoMode || aceptada) ? "emitido" : "pendiente";
    return {
      id:              `NF-${this.cfg.isDemoMode ? "DEMO" : "PROD"}-${Date.now()}-${correlativo}`,
      saleId:          sale.id,
      idempotencyKey:  request.idempotencyKey,
      tipo:            request.tipo ?? "boleta",
      modalidad:       request.modalidad,
      serie,
      numero:          correlativo,
      // Estado refleja resultado SUNAT (en demo: siempre emitido si Nubefact aceptó)
      estado:          estadoFinal,

      emisorNombre:    this.cfg.razonSocial,
      emisorRuc:       this.cfg.ruc,

      // Receptor fiscal — solo datos explícitos, nunca auto-fallback al perfil cliente
      receptorTipoDoc:   request.receptorTipoDoc,
      receptorDoc:       request.receptorDoc,
      receptorNombre:    request.receptorNombre,
      receptorEmail:     request.receptorEmail,
      receptorDireccion: request.receptorDireccion,

      importe,
      montoBase:  +(importe / (1 + tasaIgv)).toFixed(2),
      montoIgv:   +(importe - importe / (1 + tasaIgv)).toFixed(2),
      montoTotal: importe,

      items: sale.cart.map((i) => ({
        codigo:         i.commercialCode ?? i.id,
        descripcion:    i.name ?? i.id,
        cantidad:       i.qty,
        precioUnitario: i.price,
        valorUnitario:  +(i.price / (1 + tasaIgv)).toFixed(2),
        igv:            +(i.price * i.qty - (i.price / (1 + tasaIgv)) * i.qty).toFixed(2),
        total:          +(i.price * i.qty).toFixed(2),
      })),

      pdfUrl:         nf?.enlace_del_pdf  ?? undefined,
      xmlUrl:         nf?.enlace_del_xml  ?? undefined,
      cdrUrl:         nf?.enlace_del_cdr  ?? undefined,
      providerRef:    nf?.codigo_hash     ?? nf?.sunat_ticket_numero ?? undefined,
      simulacionNota: this.cfg.isDemoMode ? "NUBEFACT DEMO — SIN VALIDEZ TRIBUTARIA" : "",

      // SUNAT metadata
      sunatAceptada:    aceptada,
      sunatDescription: nf?.sunat_description ?? undefined,
      sunatNote:        nf?.sunat_note ?? nf?.sunat_soap_error ?? undefined,
      sunatResponseCode:nf?.sunat_responsecode ?? undefined,

      createdAt:  new Date().toISOString(),
      emitidoAt:  new Date().toISOString(),
    };
  }

  // ── Solicitar baja (anulación) ────────────────────────────────────────────

  async solicitarBaja(comprobante: MockComprobante, motivo: string): Promise<BajaResult> {
    const cfgErr = this.validateConfig();
    if (cfgErr) return { success: false, error: cfgErr };

    const tipoCode = comprobante.tipo === "factura" ? NUBEFACT_TIPO_FACTURA : NUBEFACT_TIPO_BOLETA;
    const payload = {
      operacion:           "generar_anulacion",
      tipo_de_comprobante:  tipoCode,
      serie:               comprobante.serie,
      numero:              comprobante.numero,
      motivo:              motivo.slice(0, 200),
      codigo_unico:        "",
    };

    try {
      const { ok, status, body } = await this.postToNubefact(payload);
      if (!ok) {
        // Rechazo definitivo de Nubefact (HTTP error response)
        return {
          success: false,
          error: `Nubefact baja HTTP ${status}: ${body?.message ?? JSON.stringify(body).slice(0, 200)}`,
        };
      }
      return { success: true };
    } catch (err: any) {
      // Defecto 7: Distinguir timeout de rechazo definitivo
      // Timeout o error de transporte → estado incierto, NO rechazo definitivo
      const isAbort     = err?.name === "AbortError" || (err?.message ?? "").includes("abort");
      const isTransport = err?.name === "TypeError"  || err?.code === "ECONNRESET" || err?.code === "ETIMEDOUT";
      if (isAbort || isTransport) {
        // Re-throw so the caller's catch block handles it as "baja_incierta"
        throw err;
      }
      return { success: false, error: err.message };
    }
  }

  // ── Consultar anulación ───────────────────────────────────────────────────

  async consultarAnulacion(
    tipo: number,
    serie: string,
    numero: number
  ): Promise<any | null> {
    const cfgErr = this.validateConfig();
    if (cfgErr) return null;
    try {
      const { ok, body } = await this.postToNubefact({
        operacion:           "consultar_anulacion",
        tipo_de_comprobante:  tipo,
        serie,
        numero,
      });
      return ok ? body : null;
    } catch {
      return null;
    }
  }
}

// ── Factory functions ─────────────────────────────────────────────────────────

export function createDemoProvider(): NubefactProvider {
  return new NubefactProvider(getDemoConfig());
}

export function createProdProvider(): NubefactProvider {
  return new NubefactProvider(getProdConfig());
}
