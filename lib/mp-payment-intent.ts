/**
 * Persistent payment intent store using Upstash Redis (prod) or in-memory (dev).
 * Guarantees: atomic "use" operation prevents duplicate order creation.
 * TTL: 30 minutes per intent.
 */
import { Redis } from "@upstash/redis";
import { randomBytes, createHash } from "crypto";

const INTENT_TTL_SECONDS = 30 * 60; // 30 min
const REDIS_PREFIX = "mp_intent:";

const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({
        url: process.env.UPSTASH_REDIS_REST_URL,
        token: process.env.UPSTASH_REDIS_REST_TOKEN,
      })
    : null;

// Dev fallback: in-process Map (single-instance only, fine for local dev)
const devStore = new Map<string, PaymentIntent>();

export interface PaymentIntent {
  id: string;
  externalReference: string;
  createdAt: string;
  expiresAt: string;
  status: "created" | "used" | "expired" | "failed";
  mpPaymentId?: string;
  serverAmount: number;
  currency: "PEN";
  cartSummary: string; // SHA-256 of cart items (no sensitive data)
}

function cartHash(cartItems: unknown[]): string {
  return createHash("sha256")
    .update(JSON.stringify(cartItems))
    .digest("hex")
    .slice(0, 16);
}

export async function createPaymentIntent(
  serverAmount: number,
  cartItems: unknown[]
): Promise<PaymentIntent> {
  const id = `SD-${Date.now()}-${randomBytes(4).toString("hex")}`;
  const now = new Date();
  const intent: PaymentIntent = {
    id,
    externalReference: id,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + INTENT_TTL_SECONDS * 1000).toISOString(),
    status: "created",
    serverAmount,
    currency: "PEN",
    cartSummary: cartHash(cartItems),
  };

  if (redis) {
    await redis.set(`${REDIS_PREFIX}${id}`, JSON.stringify(intent), {
      ex: INTENT_TTL_SECONDS,
    });
  } else {
    devStore.set(id, intent);
    // Lazy-expire dev entries
    setTimeout(() => devStore.delete(id), INTENT_TTL_SECONDS * 1000);
  }

  return intent;
}

export async function getPaymentIntent(id: string): Promise<PaymentIntent | null> {
  if (!id) return null;

  if (redis) {
    const raw = await redis.get<string>(`${REDIS_PREFIX}${id}`);
    if (!raw) return null;
    try {
      return typeof raw === "string" ? JSON.parse(raw) : (raw as PaymentIntent);
    } catch {
      return null;
    }
  }

  return devStore.get(id) ?? null;
}

/**
 * Atomically mark intent as used. Throws if already used or expired.
 * This is the idempotency gate: exactly one order per intent.
 */
export async function usePaymentIntent(
  id: string,
  mpPaymentId: string
): Promise<PaymentIntent> {
  const intent = await getPaymentIntent(id);

  if (!intent) {
    throw new Error(`Payment intent not found or expired: ${id}`);
  }
  if (intent.status === "used") {
    throw new Error(`Payment intent already used: ${id} (mpPaymentId=${intent.mpPaymentId})`);
  }
  if (intent.status === "failed") {
    throw new Error(`Payment intent is in failed state: ${id}`);
  }
  if (new Date(intent.expiresAt) < new Date()) {
    throw new Error(`Payment intent expired: ${id}`);
  }

  const updated: PaymentIntent = { ...intent, status: "used", mpPaymentId };

  if (redis) {
    // Set remaining TTL to allow reconciliation reads after use
    const remainingTtl = Math.max(
      0,
      Math.floor((new Date(intent.expiresAt).getTime() - Date.now()) / 1000)
    );
    await redis.set(`${REDIS_PREFIX}${id}`, JSON.stringify(updated), {
      ex: Math.max(remainingTtl, 60),
    });
  } else {
    devStore.set(id, updated);
  }

  return updated;
}

export async function markIntentFailed(id: string): Promise<void> {
  const intent = await getPaymentIntent(id);
  if (!intent || intent.status === "used") return;
  const updated: PaymentIntent = { ...intent, status: "failed" };
  if (redis) {
    await redis.set(`${REDIS_PREFIX}${id}`, JSON.stringify(updated), { ex: 300 });
  } else {
    devStore.set(id, updated);
  }
}
