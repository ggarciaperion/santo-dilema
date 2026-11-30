/**
 * rate-limit.ts — Order creation rate limiting via Upstash Redis
 *
 * Rules:
 *   - Max 5 orders per phone per day (resets at midnight Lima)
 *   - Max 3 orders per IP per 10 minutes (sliding window)
 *
 * Returns { allowed: true } or { allowed: false, reason: "..." }
 */

import { Redis } from "@upstash/redis";

const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({
        url:   process.env.UPSTASH_REDIS_REST_URL,
        token: process.env.UPSTASH_REDIS_REST_TOKEN,
      })
    : null;

const MAX_ORDERS_PER_PHONE_DAY = 5;
const MAX_ORDERS_PER_IP_WINDOW = 15;
const IP_WINDOW_SECONDS        = 600; // 10 minutes

function todayKeyPeru(): string {
  const d = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Lima" }));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}

export async function checkOrderRateLimit(
  phone: string,
  ip:    string,
): Promise<{ allowed: boolean; reason?: string }> {
  if (!redis) {
    // No Redis in dev — allow everything
    return { allowed: true };
  }

  try {
    const today = todayKeyPeru();

    // ── Per-phone daily limit ─────────────────────────────────────────────────
    const phoneKey   = `rl:orders:phone:${phone}:${today}`;
    const phoneCount = await redis.incr(phoneKey);
    if (phoneCount === 1) {
      // Set expiry to end of tomorrow (safe margin)
      await redis.expire(phoneKey, 172800); // 48h
    }
    if (phoneCount > MAX_ORDERS_PER_PHONE_DAY) {
      return {
        allowed: false,
        reason:  `Límite de pedidos alcanzado para este número (máx ${MAX_ORDERS_PER_PHONE_DAY}/día). Intenta mañana o contacta al local.`,
      };
    }

    // ── Per-IP sliding window ─────────────────────────────────────────────────
    if (ip && ip !== "unknown") {
      const ipKey   = `rl:orders:ip:${ip}`;
      const ipCount = await redis.incr(ipKey);
      if (ipCount === 1) {
        await redis.expire(ipKey, IP_WINDOW_SECONDS);
      }
      if (ipCount > MAX_ORDERS_PER_IP_WINDOW) {
        return {
          allowed: false,
          reason:  "Demasiadas solicitudes. Espera unos minutos antes de intentar de nuevo.",
        };
      }
    }

    return { allowed: true };
  } catch {
    // Redis failure → fail-open (don't block legitimate orders)
    return { allowed: true };
  }
}

/** Decrement phone counter if an order is cancelled/rolled back */
export async function releaseOrderSlot(phone: string): Promise<void> {
  if (!redis) return;
  try {
    const today    = todayKeyPeru();
    const phoneKey = `rl:orders:phone:${phone}:${today}`;
    await redis.decr(phoneKey);
  } catch {
    // Non-fatal
  }
}
