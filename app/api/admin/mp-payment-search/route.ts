/**
 * GET /api/admin/mp-payment-search?paymentId=ID
 *
 * Server-side query to Mercado Pago API for a specific payment.
 * Requires admin auth. Never exposes the access token to the client.
 * Production-safe: access token stays on the server.
 */
import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getMpAccessToken } from "@/lib/mp-config";
import { redis } from "@/lib/redis-config";

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { searchParams } = new URL(req.url);
  const paymentId = searchParams.get("paymentId")?.trim();
  const externalRef = searchParams.get("externalRef")?.trim();

  if (!paymentId && !externalRef) {
    return NextResponse.json(
      { error: "Se requiere paymentId o externalRef" },
      { status: 400 }
    );
  }

  const accessToken = getMpAccessToken();
  const results: Record<string, unknown>[] = [];

  // Query by paymentId
  if (paymentId) {
    const mpRes = await fetch(
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
      }
    );
    const data = await mpRes.json() as Record<string, unknown>;
    results.push({ source: "mp_api_by_id", status: mpRes.status, data });
  }

  // Query by external_reference (search API)
  if (externalRef) {
    const mpRes = await fetch(
      `https://api.mercadopago.com/v1/payments/search?external_reference=${encodeURIComponent(externalRef)}&limit=5`,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
      }
    );
    const data = await mpRes.json() as Record<string, unknown>;
    results.push({ source: "mp_api_by_extref", status: mpRes.status, data });
  }

  // Also check Redis incidencia if exists
  let incidencia: unknown = null;
  if (paymentId && redis) {
    const raw = await redis.get(`sd:incidencia:${paymentId}`);
    if (raw) {
      incidencia = typeof raw === "string" ? JSON.parse(raw) : raw;
    }
  }

  // Check Redis intent if externalRef provided
  let intent: unknown = null;
  if (externalRef && redis) {
    const raw = await redis.get(`sd:pi:${externalRef}`);
    if (raw) {
      intent = typeof raw === "string" ? JSON.parse(raw) : raw;
    }
  }

  return NextResponse.json({
    queriedAt: new Date().toISOString(),
    paymentId: paymentId ?? null,
    externalRef: externalRef ?? null,
    mpResults: results,
    incidencia,
    intent,
  });
}
