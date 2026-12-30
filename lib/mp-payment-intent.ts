/**
 * Persistent payment intent store using Upstash Redis (prod) or in-memory (dev/test only).
 *
 * Atomicity: usePaymentIntent() uses SET NX lock (atomic Redis primitive) to prevent
 * TOCTOU races. @upstash/redis v1.36 does not expose EVAL, so we use the lock pattern:
 *   1. SET lock NX EX 30 → acquire exclusive lock
 *   2. Read intent, validate, update
 *   3. DEL lock (finally)
 * This guarantees exactly-one-order-per-intent under concurrent requests.
 *
 * TTLs:
 *   - paymentWindow: 30 min (Brick must complete within this window)
 *   - reconciliation: 7 days after use (webhook can arrive late and still match)
 *   - If intent expires before use: cannot initiate payment
 *   - If intent expires after use (used): TTL extended to 7 days for reconciliation
 */
import { randomBytes, createHash } from "crypto";
import { redis, isProductionEnv } from "./redis-config";

const PAYMENT_WINDOW_SECONDS = 30 * 60;       // 30 min — Brick payment window
const RECONCILIATION_TTL_SECONDS = 7 * 24 * 3600; // 7 days — post-use reconciliation
const REDIS_PREFIX = "mp_intent:";
const LOCK_PREFIX  = "mp_intent_lock:";
const LOCK_TTL_SECONDS = 30; // lock held for at most 30s

/** Dev/test fallback: in-process Map (single-instance only, NOT for concurrent tests) */
const devStore = new Map<string, PaymentIntent>();
/** Dev lock map — simulates atomic lock for single-process tests only */
const devLocks = new Map<string, string>();

export interface PaymentIntent {
  id: string;
  externalReference: string;
  createdAt: string;
  /** Hard deadline for initiating payment via Brick */
  paymentExpiresAt: string;
  /** Extended deadline for webhook reconciliation after use */
  reconciliationExpiresAt?: string;
  status: "created" | "used" | "expired" | "failed";
  mpPaymentId?: string;
  usedAt?: string;
  serverAmount: number;
  currency: "PEN";
  cartSummary: string;
  /** Full cart snapshot for webhook-based order recovery (no card data) */
  cartSnapshot?: string;
  /** Customer data snapshot for recovery (no card data) */
  customerSnapshot?: string;
  deliveryOption?: string;
  deliveryCost?: number;
  scheduledDate?: string;
  scheduledTime?: string;
  paymentMethod?: string;
}

export type UseIntentResult =
  | "acquired"
  | "already_used_same"
  | "already_used_other"
  | "not_found"
  | "payment_expired";

function cartHash(cartItems: unknown[]): string {
  return createHash("sha256")
    .update(JSON.stringify(cartItems))
    .digest("hex")
    .slice(0, 16);
}

// ─── CREATE ─────────────────────────────────────────────────────────────────

export interface PaymentIntentMeta {
  cartItems?: unknown[];
  customerData?: Record<string, unknown>;
  deliveryOption?: string;
  deliveryCost?: number;
  scheduledDate?: string;
  scheduledTime?: string;
  paymentMethod?: string;
}

export async function createPaymentIntent(
  serverAmount: number,
  cartItems: unknown[],
  meta?: PaymentIntentMeta
): Promise<PaymentIntent> {
  if (!redis && isProductionEnv()) {
    throw new Error(
      "REDIS_REQUIRED: No se puede iniciar un cobro sin persistencia segura en este entorno."
    );
  }

  const id  = `SD-${Date.now()}-${randomBytes(4).toString("hex")}`;
  const now = new Date();

  // Strip any card data from customerSnapshot before persisting
  const safeCustomer = meta?.customerData
    ? Object.fromEntries(
        Object.entries(meta.customerData).filter(([k]) =>
          !["cardNumber", "cvv", "cvc", "token", "card_token"].includes(k)
        )
      )
    : undefined;

  const intent: PaymentIntent = {
    id,
    externalReference: id,
    createdAt:           now.toISOString(),
    paymentExpiresAt:    new Date(now.getTime() + PAYMENT_WINDOW_SECONDS * 1000).toISOString(),
    status:              "created",
    serverAmount,
    currency:            "PEN",
    cartSummary:         cartHash(cartItems),
    // Full snapshots for webhook-based recovery (reconciliationTTL = 7 days)
    cartSnapshot:        cartItems.length > 0 ? JSON.stringify(cartItems) : undefined,
    customerSnapshot:    safeCustomer ? JSON.stringify(safeCustomer) : undefined,
    deliveryOption:      meta?.deliveryOption,
    deliveryCost:        meta?.deliveryCost,
    scheduledDate:       meta?.scheduledDate,
    scheduledTime:       meta?.scheduledTime,
    paymentMethod:       meta?.paymentMethod,
  };

  if (redis) {
    await redis.set(`${REDIS_PREFIX}${id}`, JSON.stringify(intent), {
      ex: RECONCILIATION_TTL_SECONDS,
    });
  } else {
    devStore.set(id, intent);
    setTimeout(() => devStore.delete(id), RECONCILIATION_TTL_SECONDS * 1000);
  }

  return intent;
}

// ─── GET ─────────────────────────────────────────────────────────────────────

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

// ─── USE (atomic via SET NX lock) ────────────────────────────────────────────

/**
 * Atomically mark intent as used for a specific mpPaymentId.
 *
 * Returns:
 *   "acquired"           — successfully claimed
 *   "already_used_same"  — same mpPaymentId used before (idempotent retry OK)
 *   "already_used_other" — different mpPaymentId already claimed (conflict)
 *   "not_found"          — intent does not exist (expired or never created)
 *   "payment_expired"    — payment window closed before use
 */
export async function usePaymentIntent(
  id: string,
  mpPaymentId: string
): Promise<UseIntentResult> {
  if (redis) {
    return _useIntentRedis(id, mpPaymentId);
  }
  return _useIntentDev(id, mpPaymentId);
}

async function _useIntentRedis(id: string, mpPaymentId: string): Promise<UseIntentResult> {
  const lockKey  = `${LOCK_PREFIX}${id}`;
  const intentKey = `${REDIS_PREFIX}${id}`;

  // Acquire lock atomically (NX = only if not exists)
  const lockAcquired = await redis!.set(lockKey, mpPaymentId, {
    nx:  true,
    ex:  LOCK_TTL_SECONDS,
  });

  if (!lockAcquired) {
    // Someone else holds the lock — brief wait then read result
    await new Promise(r => setTimeout(r, 150));
    const current = await getPaymentIntent(id);
    if (!current) return "not_found";
    if (current.status === "used" && current.mpPaymentId === mpPaymentId) return "already_used_same";
    if (current.status === "used") return "already_used_other";
    // Lock expired without commit — treat as transient error
    return "not_found";
  }

  try {
    const raw = await redis!.get<string>(intentKey);
    if (!raw) return "not_found";

    const intent: PaymentIntent = typeof raw === "string" ? JSON.parse(raw) : raw;

    // Idempotent: same mpPaymentId already used → OK
    if (intent.status === "used" && intent.mpPaymentId === mpPaymentId) {
      return "already_used_same";
    }
    // Conflict: used by a different payment
    if (intent.status === "used") {
      return "already_used_other";
    }
    // Payment window expired (but NOT if already used — that uses reconciliation TTL)
    if (new Date(intent.paymentExpiresAt) < new Date()) {
      return "payment_expired";
    }

    const now = new Date();
    const updated: PaymentIntent = {
      ...intent,
      status:    "used",
      mpPaymentId,
      usedAt:    now.toISOString(),
      reconciliationExpiresAt: new Date(
        now.getTime() + RECONCILIATION_TTL_SECONDS * 1000
      ).toISOString(),
    };

    // Store with extended reconciliation TTL
    await redis!.set(intentKey, JSON.stringify(updated), {
      ex: RECONCILIATION_TTL_SECONDS,
    });

    return "acquired";
  } finally {
    // Always release lock
    await redis!.del(lockKey);
  }
}

function _useIntentDev(id: string, mpPaymentId: string): UseIntentResult {
  // Single-process simulation of lock — not safe for real concurrency
  if (devLocks.has(id)) {
    const existing = devStore.get(id);
    if (existing?.mpPaymentId === mpPaymentId) return "already_used_same";
    return "already_used_other";
  }

  const intent = devStore.get(id);
  if (!intent) return "not_found";
  if (intent.status === "used" && intent.mpPaymentId === mpPaymentId) return "already_used_same";
  if (intent.status === "used") return "already_used_other";
  if (new Date(intent.paymentExpiresAt) < new Date()) return "payment_expired";

  devLocks.set(id, mpPaymentId);
  devStore.set(id, { ...intent, status: "used", mpPaymentId, usedAt: new Date().toISOString() });

  return "acquired";
}

// ─── MARK FAILED ─────────────────────────────────────────────────────────────

export async function markIntentFailed(id: string): Promise<void> {
  const intent = await getPaymentIntent(id);
  if (!intent || intent.status === "used") return;
  const updated: PaymentIntent = { ...intent, status: "failed" };
  if (redis) {
    await redis.set(`${REDIS_PREFIX}${id}`, JSON.stringify(updated), { ex: 300 });
  } else {
    devStore.delete(id);
    devLocks.delete(id);
  }
}

/** Clear dev store between tests */
export function _clearDevStoreForTests(): void {
  devStore.clear();
  devLocks.clear();
}
