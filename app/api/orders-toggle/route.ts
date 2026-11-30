/**
 * /api/orders-toggle — Emergency kill switch for web orders
 *
 * GET  → current state (public: clients use this to show status)
 * POST {paused: bool, message?: string} → toggle (admin only, logged)
 *
 * State stored in Redis: business:orders_paused
 * { paused: boolean, message: string, changedBy: string, changedAt: string }
 */

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { logSecurityEvent } from "@/lib/audit-log";
import { Redis } from "@upstash/redis";

const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({ url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN })
    : null;

const KEY = "business:orders_paused";

export interface OrdersToggleState {
  paused:    boolean;
  message:   string;
  changedBy: string;
  changedAt: string;
}

// Default: PAUSED until explicitly activated from admin security panel
const DEFAULT_STATE: OrdersToggleState = {
  paused:    true,
  message:   "Pedidos en línea no disponibles en este momento. Volvemos pronto.",
  changedBy: "system",
  changedAt: new Date().toISOString(),
};

export async function getOrdersToggleState(): Promise<OrdersToggleState> {
  if (!redis) return DEFAULT_STATE;
  try {
    const v = await redis.get<OrdersToggleState>(KEY);
    return v || DEFAULT_STATE;
  } catch {
    return DEFAULT_STATE;
  }
}

// GET — public: returns paused state and message
export async function GET() {
  const state = await getOrdersToggleState();
  return NextResponse.json({ paused: state.paused, message: state.message });
}

// POST — admin only: set paused/unpaused
export async function POST(request: NextRequest) {
  const authError = await requireAdmin(request);
  if (authError) return authError;

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const { paused, message } = await request.json();

  if (typeof paused !== "boolean") {
    return NextResponse.json({ error: "paused (boolean) requerido" }, { status: 400 });
  }

  // Extract username from token for audit
  const authHeader = request.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
  let changedBy = "admin";
  try {
    const decoded = Buffer.from(token, "base64").toString();
    changedBy = decoded.split(":")[0] || "admin";
  } catch { /* ignore */ }

  const state: OrdersToggleState = {
    paused,
    message: message || DEFAULT_STATE.message,
    changedBy,
    changedAt: new Date().toLocaleString("sv-SE", { timeZone: "America/Lima" }) + "-05:00",
  };

  if (redis) {
    await redis.set(KEY, JSON.stringify(state));
  }

  await logSecurityEvent(
    paused ? "ADMIN_STOCK_CHANGE" : "ADMIN_STOCK_CHANGE",
    { ip, user: changedBy, meta: { action: paused ? "orders_paused" : "orders_resumed", message: state.message } }
  );

  return NextResponse.json({ success: true, state });
}
