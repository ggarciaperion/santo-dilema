// GET /api/admin/nubefact-demo-estado
//
// Verifica el estado completo del sistema DEMO de Nubefact:
//   - Estado de cada guard de seguridad
//   - Correlativos actuales (consulta Nubefact sin emitir)
//   - Variables de entorno presentes (sin exponer valores)
//
// CONSULTA DE CORRELATIVOS:
//   Envía operacion="consultar_comprobante" para los números de referencia.
//   Si BBB1-N "existe" → N es el último emitido, próximo = N+1.
//   Si BBB1-N "no existe" → puede ser el próximo disponible.
//
// NOTA: Nubefact no ofrece endpoint para verificar si la cuenta está en modo
// prueba o producción. Esta verificación debe hacerse manualmente con soporte
// Nubefact antes de activar NUBEFACT_DEMO_ENABLED=true.

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getBillingMode } from "@/lib/billing-service";
import { createDemoProvider } from "@/lib/billing-nubefact";
import { getCurrentTaxConfig } from "@/lib/sales-types";
import { Redis } from "@upstash/redis";

const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({ url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN })
    : null;

function limaDateISO(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
}

type ConsultaEstado =
  | "existe"
  | "no-existe"
  | "sin-credenciales"
  | "error-autenticacion"   // 401/403 — token incorrecto o sin permisos
  | "error-conectividad"    // timeout o DNS failure
  | "error-respuesta";      // HTTP inesperado o respuesta malformada

async function consultarNumero(
  tipo: number,
  serie: string,
  numero: number
): Promise<ConsultaEstado> {
  const url   = process.env.NUBEFACT_DEMO_URL;
  const token = process.env.NUBEFACT_DEMO_TOKEN;
  if (!url || !token) return "sin-credenciales";

  const controller = new AbortController();
  const tid = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(url, {
      method:  "POST",
      headers: { "Content-Type": "application/json", "Authorization": token },
      body:    JSON.stringify({ operacion: "consultar_comprobante", tipo_de_comprobante: tipo, serie, numero }),
      signal:  controller.signal,
    });
    clearTimeout(tid);

    if (res.status === 401 || res.status === 403) return "error-autenticacion";

    let body: any;
    try { body = await res.json(); } catch { return "error-respuesta"; }

    if (!res.ok) {
      // 404: comprobante definitivamente no existe
      if (res.status === 404) return "no-existe";
      // 400: Nubefact lo usa también para "no encontrado" — verificar por contenido
      if (res.status === 400) {
        const bodyStr = JSON.stringify(body ?? "").toLowerCase();
        if (
          bodyStr.includes("no existe") || bodyStr.includes("no encontrado") ||
          bodyStr.includes("no fue emitido") || bodyStr.includes("no emitido")
        ) return "no-existe";
      }
      // 500 u otros errores indeterminados → nunca interpretar como "no existe"
      return "error-respuesta";
    }
    // HTTP 200: document exists if body has serie/numero fields
    return (body && (body.serie || body.numero)) ? "existe" : "no-existe";
  } catch (err: any) {
    clearTimeout(tid);
    return err.name === "AbortError" ? "error-conectividad" : "error-conectividad";
  }
}

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const today = limaDateISO();

  const guards = {
    billing_mode: {
      ok:    getBillingMode() !== "production",
      valor: getBillingMode(),
      nota:  getBillingMode() === "production"
        ? "BLOQUEADO: cambiar BILLING_MODE a mock"
        : "OK — no es production",
    },
    demo_enabled: {
      ok:          process.env.NUBEFACT_DEMO_ENABLED === "true",
      configurado: !!process.env.NUBEFACT_DEMO_ENABLED,
      valor:       process.env.NUBEFACT_DEMO_ENABLED ?? "(no configurado)",
      nota:        process.env.NUBEFACT_DEMO_ENABLED === "true"
        ? "Habilitado — verificar con Nubefact que cuenta está en pruebas"
        : "Deshabilitado (default seguro). Configurar en Vercel Production solo tras confirmar con Nubefact.",
    },
    fecha: {
      ok:      today <= "2026-12-31",
      hoy:     today,
      expira:  "2026-12-31",
      nota:    today <= "2026-12-31"
        ? `OK — ${Math.round((new Date("2027-01-01").getTime() - new Date(today).getTime()) / 86400000)} días restantes`
        : "EXPIRADO — período de pruebas vencido el 31/12/2026",
    },
    credenciales: {
      NUBEFACT_DEMO_URL:                  !!process.env.NUBEFACT_DEMO_URL,
      NUBEFACT_DEMO_TOKEN:                !!process.env.NUBEFACT_DEMO_TOKEN,
      NUBEFACT_DEMO_RUC:                  !!process.env.NUBEFACT_DEMO_RUC,
      NUBEFACT_DEMO_RAZON_SOCIAL:         !!process.env.NUBEFACT_DEMO_RAZON_SOCIAL,
      NUBEFACT_DEMO_SERIE_BOLETA:         !!process.env.NUBEFACT_DEMO_SERIE_BOLETA,
      NUBEFACT_DEMO_SERIE_FACTURA:        !!process.env.NUBEFACT_DEMO_SERIE_FACTURA,
      NUBEFACT_DEMO_ENABLED:              !!process.env.NUBEFACT_DEMO_ENABLED,
      NUBEFACT_DEMO_SERIE_BOLETA_INICIO:  !!process.env.NUBEFACT_DEMO_SERIE_BOLETA_INICIO,
      NUBEFACT_DEMO_SERIE_FACTURA_INICIO: !!process.env.NUBEFACT_DEMO_SERIE_FACTURA_INICIO,
    },
  };

  const serieBoleta  = process.env.NUBEFACT_DEMO_SERIE_BOLETA  ?? "BBB1";
  const serieFactura = process.env.NUBEFACT_DEMO_SERIE_FACTURA ?? "FFF1";

  let redisBoletaActual: number | null = null;
  let redisFacturaActual: number | null = null;
  try {
    if (redis) {
      redisBoletaActual  = await redis.get<number>(`correlativo:DEMO:${serieBoleta}`);
      redisFacturaActual = await redis.get<number>(`correlativo:DEMO:${serieFactura}`);
    }
  } catch { /* non-fatal */ }

  const boletaInicioEnv  = process.env.NUBEFACT_DEMO_SERIE_BOLETA_INICIO;
  const facturaInicioEnv = process.env.NUBEFACT_DEMO_SERIE_FACTURA_INICIO;
  const boletaRefParsed  = boletaInicioEnv  ? parseInt(boletaInicioEnv,  10) : NaN;
  const facturaRefParsed = facturaInicioEnv ? parseInt(facturaInicioEnv, 10) : NaN;
  const boletaRefOk  = !isNaN(boletaRefParsed)  && boletaRefParsed  >= 0;
  const facturaRefOk = !isNaN(facturaRefParsed) && facturaRefParsed >= 0;
  // Use parsed value only when valid; fallback to 16/4 as documentation default (not for queries)
  const boletaRef  = boletaRefOk  ? boletaRefParsed  : 16;
  const facturaRef = facturaRefOk ? facturaRefParsed :  4;

  // Consulta Nubefact sin emitir — tipo 2=Boleta, 1=Factura
  let nubefactConsulta: any = {
    nota: "Consulta Nubefact sin emisión — determina si el número referencial ya fue emitido",
    advertencia_ambiente: "Nubefact no dispone de endpoint para verificar modo prueba vs producción. " +
      "Confirmar manualmente con soporte Nubefact antes de activar NUBEFACT_DEMO_ENABLED=true.",
    boleta:  null,
    factura: null,
  };

  const credencialesPresentes =
    process.env.NUBEFACT_DEMO_URL &&
    process.env.NUBEFACT_DEMO_TOKEN &&
    // Detectar placeholder "[SENSITIVE]" — var existe pero sin valor real (entorno local)
    process.env.NUBEFACT_DEMO_URL   !== "[SENSITIVE]" &&
    process.env.NUBEFACT_DEMO_TOKEN !== "[SENSITIVE]";

  if (credencialesPresentes) {
    if (!boletaRefOk || !facturaRefOk) {
      // SERIE_INICIO no parseable — vars configuradas con placeholder o valor inválido
      const nota = "SERIE_INICIO no es un entero válido (posible placeholder '[SENSITIVE]' en entorno local). " +
        "Verificar que NUBEFACT_DEMO_SERIE_BOLETA_INICIO y FACTURA_INICIO contienen valores numéricos reales en Vercel Production.";
      nubefactConsulta.boleta  = { serie: serieBoleta,  numero_ref: null, ref_existe_en_nubefact: "sin-numero-ref", nota };
      nubefactConsulta.factura = { serie: serieFactura, numero_ref: null, ref_existe_en_nubefact: "sin-numero-ref", nota };
    } else {
      const [b1, b2, f1, f2] = await Promise.all([
        consultarNumero(2, serieBoleta,  boletaRef),
        consultarNumero(2, serieBoleta,  boletaRef + 1),
        consultarNumero(1, serieFactura, facturaRef),
        consultarNumero(1, serieFactura, facturaRef + 1),
      ]);

      // proximo_sugerido: solo si disponibilidad confirmada en Nubefact.
      // Nunca sugerir un número si el siguiente ya existe o su estado es incierto.
      const boletaProximo =
        b1 === "existe" && b2 === "no-existe" ? boletaRef + 1  :  // ref+1 confirmado libre
        b1 === "existe" && b2 === "existe"    ? null            :  // ref+1 ya ocupado
        b1 === "existe"                        ? null            :  // b2 incierto → no sugerir
        b1 === "no-existe"                     ? boletaRef       :  // ref puede ser el próximo
        null;                                                        // error en b1 → no sugerir

      const facturaProximo =
        f1 === "existe" && f2 === "no-existe" ? facturaRef + 1  :
        f1 === "existe" && f2 === "existe"    ? null            :
        f1 === "existe"                        ? null            :
        f1 === "no-existe"                     ? facturaRef      :
        null;

      nubefactConsulta.boleta = {
        serie: serieBoleta, numero_ref: boletaRef,
        ref_existe_en_nubefact: b1, ref_mas_1_existe: b2,
        interpretacion: b1 === "existe"
          ? b2 === "no-existe"
            ? `${serieBoleta}-${boletaRef} ya fue emitido → próximo disponible confirmado: ${boletaRef + 1}`
            : b2 === "existe"
            ? `${serieBoleta}-${boletaRef} y ${serieBoleta}-${boletaRef + 1} ya emitidos → verificar correlativo en panel Nubefact`
            : `${serieBoleta}-${boletaRef} ya fue emitido pero estado de ${serieBoleta}-${boletaRef + 1} incierto (${b2})`
          : b1 === "no-existe"
          ? `${serieBoleta}-${boletaRef} no existe en Nubefact → puede ser el próximo disponible. Verificar en panel Nubefact.`
          : `Error al consultar Nubefact (${b1}) — credenciales pueden ser incorrectas o error de red`,
        proximo_sugerido: boletaProximo,
        nota_proximo: boletaProximo === null
          ? "Sin sugerencia — disponibilidad no confirmada. Verificar directamente en panel Nubefact."
          : undefined,
      };

      nubefactConsulta.factura = {
        serie: serieFactura, numero_ref: facturaRef,
        ref_existe_en_nubefact: f1, ref_mas_1_existe: f2,
        interpretacion: f1 === "existe"
          ? f2 === "no-existe"
            ? `${serieFactura}-${facturaRef} ya fue emitido → próximo disponible confirmado: ${facturaRef + 1}`
            : f2 === "existe"
            ? `${serieFactura}-${facturaRef} y ${serieFactura}-${facturaRef + 1} ya emitidos → verificar correlativo en panel Nubefact`
            : `${serieFactura}-${facturaRef} ya fue emitido pero estado de ${serieFactura}-${facturaRef + 1} incierto (${f2})`
          : f1 === "no-existe"
          ? `${serieFactura}-${facturaRef} no existe en Nubefact → puede ser el próximo disponible. Verificar en panel Nubefact.`
          : `Error al consultar Nubefact (${f1}) — credenciales pueden ser incorrectas o error de red`,
        proximo_sugerido: facturaProximo,
        nota_proximo: facturaProximo === null
          ? "Sin sugerencia — disponibilidad no confirmada. Verificar directamente en panel Nubefact."
          : undefined,
      };
    }
  } else {
    const razon = !process.env.NUBEFACT_DEMO_URL || !process.env.NUBEFACT_DEMO_TOKEN
      ? "Sin credenciales DEMO configuradas en Production"
      : "Credenciales con valor placeholder '[SENSITIVE]' — ejecutar en entorno Production (Vercel) con valores reales";
    nubefactConsulta.boleta  = { error: razon };
    nubefactConsulta.factura = { error: razon };
  }

  // SERIE_INICIO requeridas para que getNextDemoCorrelativo no bloquee
  const serieInicioOk =
    guards.credenciales.NUBEFACT_DEMO_SERIE_BOLETA_INICIO &&
    guards.credenciales.NUBEFACT_DEMO_SERIE_FACTURA_INICIO;

  const allGuardsOk =
    guards.billing_mode.ok && guards.demo_enabled.ok && guards.fecha.ok &&
    guards.credenciales.NUBEFACT_DEMO_URL && guards.credenciales.NUBEFACT_DEMO_TOKEN &&
    serieInicioOk;

  const taxConfig = getCurrentTaxConfig();

  return NextResponse.json({
    timestamp:            new Date().toISOString(),
    fecha_lima:           today,
    emision_habilitada:   allGuardsOk,
    guards,
    serie_inicio: {
      boleta:  {
        configurada: !!boletaInicioEnv,
        valor: boletaRefOk ? boletaRefParsed : null,
        parseable: boletaRefOk,
        nota_local: !boletaRefOk && boletaInicioEnv
          ? "Variable configurada pero valor no es un entero válido (posible placeholder '[SENSITIVE]' en entorno local)"
          : undefined,
      },
      factura: {
        configurada: !!facturaInicioEnv,
        valor: facturaRefOk ? facturaRefParsed : null,
        parseable: facturaRefOk,
        nota_local: !facturaRefOk && facturaInicioEnv
          ? "Variable configurada pero valor no es un entero válido (posible placeholder '[SENSITIVE]' en entorno local)"
          : undefined,
      },
      nota: "Valor = último correlativo emitido en Nubefact DEMO. Primer comprobante emitido = valor + 1.",
    },
    tasa_efectiva: {
      periodo:   `${taxConfig.desde} → ${taxConfig.hasta ?? "vigente"}`,
      regimen:   taxConfig.regimen,
      tasa_igv:  taxConfig.tasaIgv,
      porcentaje: taxConfig.tasaIgv !== null ? +(taxConfig.tasaIgv * 100).toFixed(2) + "%" : null,
      confirmed:  taxConfig.confirmed,
      nota:      taxConfig.confirmed
        ? "Período confirmado — emisión real habilitada (si todos los guards pasan)"
        : "Período NO confirmado con contador — emisión real bloqueada. DEMO puede emitir (sin validez tributaria).",
    },
    correlativos_redis: {
      [`correlativo:DEMO:${serieBoleta}`]:  redisBoletaActual  ?? "(no inicializado)",
      [`correlativo:DEMO:${serieFactura}`]: redisFacturaActual ?? "(no inicializado)",
      nota: "El próximo correlativo que se usará es el valor actual + 1.",
    },
    nubefact_consulta: nubefactConsulta,
    vars_faltantes_en_production: [
      "NUBEFACT_DEMO_URL", "NUBEFACT_DEMO_TOKEN", "NUBEFACT_DEMO_RUC",
      "NUBEFACT_DEMO_RAZON_SOCIAL", "NUBEFACT_DEMO_SERIE_BOLETA", "NUBEFACT_DEMO_SERIE_FACTURA",
      "NUBEFACT_DEMO_ENABLED", "NUBEFACT_DEMO_SERIE_BOLETA_INICIO", "NUBEFACT_DEMO_SERIE_FACTURA_INICIO",
    ].filter((name) => !process.env[name]),
  });
}
