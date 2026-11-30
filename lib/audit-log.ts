/**
 * audit-log.ts — Security event logging for Santo Dilema
 *
 * Events are stored in Upstash Redis as a capped list (max 500 entries).
 * Each entry is a JSON string with timestamp, event type, and metadata.
 * TTL: 30 days.
 *
 * Usage:
 *   await logSecurityEvent("LOGIN_FAILURE", { username, ip });
 *   await logSecurityEvent("PRICE_TAMPER", { phone, ip, discrepancy });
 *   await logSecurityEvent("RATE_LIMIT", { phone, ip, reason });
 */

import { Redis } from "@upstash/redis";

const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({
        url:   process.env.UPSTASH_REDIS_REST_URL,
        token: process.env.UPSTASH_REDIS_REST_TOKEN,
      })
    : null;

export type AuditEventType =
  | "LOGIN_SUCCESS"
  | "LOGIN_FAILURE"
  | "LOGIN_BLOCKED"       // env vars missing → 503
  | "TOKEN_EXPIRED"
  | "UNAUTHORIZED_ACCESS" // 401 on protected route
  | "PRICE_TAMPER"
  | "RATE_LIMIT_PHONE"
  | "RATE_LIMIT_IP"
  | "ORDER_CREATED"
  | "ORDER_DELETED"
  | "ADMIN_PRICE_CHANGE"
  | "ADMIN_DISCOUNT_CHANGE"
  | "ADMIN_STOCK_CHANGE";

export interface AuditEntry {
  ts:    string;           // ISO 8601 Lima time
  event: AuditEventType;
  ip?:   string;
  user?: string;
  meta?: Record<string, unknown>;
}

const AUDIT_KEY     = "audit:security:events";
const MAX_ENTRIES   = 500;
const TTL_SECONDS   = 30 * 24 * 60 * 60; // 30 days

function limaISO(): string {
  return new Date().toLocaleString("sv-SE", { timeZone: "America/Lima" }).replace(" ", "T") + "-05:00";
}

export async function logSecurityEvent(
  event: AuditEventType,
  meta: { ip?: string; user?: string; [key: string]: unknown } = {},
): Promise<void> {
  if (!redis) return; // No-op in dev without Redis

  const { ip, user, ...rest } = meta;
  const entry: AuditEntry = {
    ts:    limaISO(),
    event,
    ...(ip   ? { ip }   : {}),
    ...(user ? { user } : {}),
    ...(Object.keys(rest).length ? { meta: rest } : {}),
  };

  try {
    // Prepend to list (newest first) and trim to MAX_ENTRIES
    await redis.lpush(AUDIT_KEY, JSON.stringify(entry));
    await redis.ltrim(AUDIT_KEY, 0, MAX_ENTRIES - 1);
    await redis.expire(AUDIT_KEY, TTL_SECONDS);
  } catch {
    // Non-fatal — never block the main request
  }
}

/** Retrieve the N most recent audit entries (default 100) */
export async function getAuditLog(limit = 100): Promise<AuditEntry[]> {
  if (!redis) return [];
  try {
    const raw = await redis.lrange(AUDIT_KEY, 0, limit - 1);
    return (raw as string[]).map(r => JSON.parse(r) as AuditEntry);
  } catch {
    return [];
  }
}
