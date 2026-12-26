// ============================================================
// billing-demo.ts — Utilidades compartidas para pruebas Nubefact DEMO
//
// Importado por:
//   - app/api/ventas/[id]/comprobante-demo/route.ts
//   - app/api/orders/[id]/comprobante-demo/route.ts
//   - app/api/admin/nubefact-demo-estado/route.ts
//
// CAPAS DE PROTECCIÓN (todas deben pasar para emitir):
//   1. BILLING_MODE ≠ production
//   2. NUBEFACT_DEMO_ENABLED = "true" (habilitación explícita, default=false)
//   3. Fecha Lima ≤ 2026-12-31 (expiración de período de pruebas)
//   4. NUBEFACT_DEMO_URL y NUBEFACT_DEMO_TOKEN configurados
//
// NOTA SOBRE AMBIENTE NUBEFACT:
//   Nubefact no expone endpoint para verificar si la cuenta está en modo
//   prueba o producción. TODA la seguridad depende de las capas anteriores.
//   NO activar NUBEFACT_DEMO_ENABLED=true sin confirmar con Nubefact que
//   la cuenta permanece en modo prueba.
// ============================================================

import { getBillingMode } from "./billing-service";
import { Redis } from "@upstash/redis";
import type { EmitComprobanteRequest } from "./sales-types";

export const DEMO_STORAGE_KEY = "venta-comprobantes-demo";

const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({ url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN })
    : null;

// ── Safety guards ──────────────────────────────────────────────────────────────

function limaDateISO(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
}

export function checkDemoGuards(): { ok: boolean; error?: string; status?: number } {
  if (getBillingMode() === "production") {
    return { ok: false, status: 409,
      error: "DEMO bloqueado: BILLING_MODE=production. Mantener en mock mientras Nubefact permanezca en pruebas." };
  }
  if (process.env.NUBEFACT_DEMO_ENABLED !== "true") {
    return { ok: false, status: 503,
      error: "DEMO deshabilitado. Configurar NUBEFACT_DEMO_ENABLED=true en Vercel (Production) solo después de confirmar con Nubefact que la cuenta permanece en modo prueba." };
  }
  const today = limaDateISO();
  if (today > "2026-12-31") {
    return { ok: false, status: 403,
      error: `Período de pruebas DEMO vencido (expiró 31/12/2026, hoy es ${today}). Contactar a Nubefact para activar producción formal.` };
  }
  if (!process.env.NUBEFACT_DEMO_URL || !process.env.NUBEFACT_DEMO_TOKEN) {
    return { ok: false, status: 503,
      error: "Credenciales Nubefact DEMO no configuradas en Production. Verificar NUBEFACT_DEMO_URL y NUBEFACT_DEMO_TOKEN en Vercel." };
  }
  return { ok: true };
}

// ── Fake client data — never sends real PII to Nubefact ───────────────────────

export const FAKE_CLIENT: Record<string, Partial<EmitComprobanteRequest>> = {
  "boleta-simple": { receptorTipoDoc: 0, receptorDoc: "-",           receptorNombre: "-" },
  "boleta-dni":    { receptorTipoDoc: 1, receptorDoc: "00000001",    receptorNombre: "CLIENTE DEMO" },
  "factura":       { receptorTipoDoc: 6, receptorDoc: "20000000001", receptorNombre: "EMPRESA DEMO SAC",
                     receptorDireccion: "AV. DEMO 123, LIMA" },
};

// ── Correlativo management ────────────────────────────────────────────────────

export async function getNextDemoCorrelativo(serie: string): Promise<number> {
  if (!redis) return Date.now() % 10000;
  const redisKey = `correlativo:DEMO:${serie}`;
  const existing = await redis.get<number>(redisKey);
  if (existing === null) {
    // Initialize from env-configured base so INCR returns BASE+1.
    // NUBEFACT_DEMO_SERIE_BOLETA_INICIO=16 → primer correlativo = 17.
    const isBoleta = !serie.toUpperCase().startsWith("F");
    const baseEnv = isBoleta
      ? process.env.NUBEFACT_DEMO_SERIE_BOLETA_INICIO
      : process.env.NUBEFACT_DEMO_SERIE_FACTURA_INICIO;
    const base = parseInt(baseEnv ?? "0", 10);
    await redis.set(redisKey, base);
  }
  return await redis.incr(redisKey);
}

// ── Demo storage ──────────────────────────────────────────────────────────────

export async function getDemoComprobantes(saleOrOrderKey?: string): Promise<any[]> {
  if (!redis) return [];
  const all = (await redis.get<any[]>(DEMO_STORAGE_KEY)) || [];
  return saleOrOrderKey ? all.filter((c: any) => c.saleId === saleOrOrderKey) : all;
}

export async function saveDemoComprobante(comp: any): Promise<void> {
  if (!redis) return;
  const list = (await redis.get<any[]>(DEMO_STORAGE_KEY)) || [];
  list.unshift(comp);
  await redis.set(DEMO_STORAGE_KEY, list);
}
