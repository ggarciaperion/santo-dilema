// ============================================================
// POST /api/ventas/[id]/comprobante-demo — Nubefact DEMO test
// GET  /api/ventas/[id]/comprobante-demo — List demo comprobantes for sale
//
// ISOLACIÓN TOTAL:
//   - Almacena en Redis key "venta-comprobantes-demo" (nunca toca "venta-comprobantes")
//   - No actualiza billingStatus ni auditTrail de la venta
//   - Usa correlativo:DEMO:${serie} (nunca toca correlativo:${serie})
//   - Usa createDemoProvider() directamente, ignorando BILLING_MODE
//   - Bloqueado si BILLING_MODE=production (double-safety)
//   - No tiene efectos fiscales, contables ni financieros
//
// DATOS DEL CLIENTE:
//   - Siempre usa datos ficticios (nunca envía PII real a Nubefact)
//   - Items y totalPrice son reales (para validar el flujo completo)
//
// CORRELATIVOS:
//   - Env vars NUBEFACT_DEMO_SERIE_BOLETA_INICIO y _FACTURA_INICIO
//     indican el valor base desde el cual se inicia si la clave no existe en Redis.
//   - Una vez creada la clave en Redis, se auto-incrementa de allí en adelante.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";
import { getBillingMode } from "@/lib/billing-service";
import { createDemoProvider } from "@/lib/billing-nubefact";
import { Redis } from "@upstash/redis";
import type { EmitComprobanteRequest } from "@/lib/sales-types";

const DEMO_KEY = "venta-comprobantes-demo";

const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({ url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN })
    : null;

// Fake client data — never sends real PII to Nubefact
const FAKE_BOLETA_SIMPLE = {
  receptorTipoDoc: 0 as 0,
  receptorDoc: "-",
  receptorNombre: "-",
};
const FAKE_BOLETA_DNI = {
  receptorTipoDoc: 1 as 1,
  receptorDoc: "00000001",
  receptorNombre: "CLIENTE DEMO",
};
const FAKE_FACTURA = {
  receptorTipoDoc: 6 as 6,
  receptorDoc: "20000000001",
  receptorNombre: "EMPRESA DEMO SAC",
  receptorDireccion: "AV. DEMO 123, LIMA",
};

// Get next correlativo for DEMO series, initializing from env-configured base if not set
async function getNextDemoCorrelativo(serie: string): Promise<number> {
  if (redis) {
    const redisKey = `correlativo:DEMO:${serie}`;
    const existing = await redis.get<number>(redisKey);
    if (existing === null) {
      // Initialize from env var base (e.g. NUBEFACT_DEMO_SERIE_BOLETA_INICIO=16 → next=17)
      const isBoleta = serie.startsWith("B") || serie.toUpperCase().includes("BBB");
      const baseEnv = isBoleta
        ? process.env.NUBEFACT_DEMO_SERIE_BOLETA_INICIO
        : process.env.NUBEFACT_DEMO_SERIE_FACTURA_INICIO;
      const base = parseInt(baseEnv ?? "0", 10);
      await redis.set(redisKey, base);
    }
    return await redis.incr(redisKey);
  }
  // Dev fallback: simple in-memory counter (restarts on each cold start)
  return Date.now() % 10000;
}

// Storage helpers for demo comprobantes
async function getDemoComprobantes(saleId?: string): Promise<any[]> {
  if (redis) {
    const all = (await redis.get<any[]>(DEMO_KEY)) || [];
    return saleId ? all.filter((c: any) => c.saleId === saleId) : all;
  }
  return [];
}

async function saveDemoComprobante(comp: any): Promise<void> {
  if (!redis) return;
  const list = (await redis.get<any[]>(DEMO_KEY)) || [];
  list.unshift(comp);
  await redis.set(DEMO_KEY, list);
}

// ── POST — Emit demo comprobante ──────────────────────────────────────────────

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  // Block if BILLING_MODE=production (double safety)
  if (getBillingMode() === "production") {
    return NextResponse.json(
      { error: "Pruebas DEMO no disponibles en modo producción. Cambiar BILLING_MODE a mock o demo." },
      { status: 409 }
    );
  }

  // Verify DEMO credentials are configured
  if (!process.env.NUBEFACT_DEMO_URL || !process.env.NUBEFACT_DEMO_TOKEN) {
    return NextResponse.json(
      { error: "Credenciales Nubefact DEMO no configuradas. Verificar NUBEFACT_DEMO_URL y NUBEFACT_DEMO_TOKEN en Vercel." },
      { status: 503 }
    );
  }

  const { id } = await params;
  const ventas = await storage.getVentas();
  const sale = ventas.find((v: any) => v.id === id);
  if (!sale) return NextResponse.json({ error: "Venta no encontrada" }, { status: 404 });
  if (sale.status === "cancelada") return NextResponse.json({ error: "Venta cancelada" }, { status: 409 });

  let body: { tipo?: "boleta" | "factura"; modalidad?: string } = {};
  try { body = await req.json(); } catch { /* defaults apply */ }

  const tipo = body.tipo ?? "boleta";
  const modalidad = body.modalidad ?? (tipo === "factura" ? "empresarial" : "simple");

  // Build request with fake client data only
  let clientData: Partial<EmitComprobanteRequest>;
  if (tipo === "factura") {
    clientData = FAKE_FACTURA;
  } else if (modalidad === "dni") {
    clientData = FAKE_BOLETA_DNI;
  } else {
    clientData = FAKE_BOLETA_SIMPLE;
  }

  const demoProvider = createDemoProvider();
  const cfg = demoProvider as any;
  const serieBoleta  = process.env.NUBEFACT_DEMO_SERIE_BOLETA  ?? "B001";
  const serieFactura = process.env.NUBEFACT_DEMO_SERIE_FACTURA ?? "F001";
  const serie = tipo === "factura" ? serieFactura : serieBoleta;

  const correlativo = await getNextDemoCorrelativo(serie);

  const request: EmitComprobanteRequest = {
    tipo,
    modalidad: modalidad as any,
    importe: sale.totalPrice,
    idempotencyKey: `demo-${id}-${tipo}-${correlativo}`,
    ...clientData,
  };

  const result = await demoProvider.emitirComprobante(sale, request, correlativo);

  if (!result.success || !result.comprobante) {
    return NextResponse.json(
      { error: result.error ?? "Error al emitir comprobante DEMO" },
      { status: 500 }
    );
  }

  // Tag as demo and store in isolated key (zero fiscal effect)
  const demoComp = {
    ...result.comprobante,
    _isDemoTest: true,
    _saleClienteName: sale.clienteName, // for display only
    _saleTotalPrice: sale.totalPrice,
  };

  await saveDemoComprobante(demoComp);

  return NextResponse.json({ comprobante: demoComp, created: true }, { status: 201 });
}

// ── GET — List demo comprobantes for sale ──────────────────────────────────────

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const comprobantes = await getDemoComprobantes(id);
  return NextResponse.json({ comprobantes });
}
