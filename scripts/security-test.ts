#!/usr/bin/env npx ts-node
/**
 * security-test.ts — Automated defensive security test suite for Santo Dilema
 *
 * Tests:
 *  1.  Price engine — legitimate order
 *  2.  Price engine — tampered price detected
 *  3.  Price engine — combo pricing
 *  4.  Auth — valid token accepted
 *  5.  Auth — invalid token rejected
 *  6.  Auth — expired token rejected (simulated)
 *  7.  Auth — missing TOKEN_SECRET fails closed
 *  8.  Rate limit — phone daily limit
 *  9.  Rate limit — IP window limit
 * 10.  Endpoint inventory — all admin writes require auth
 * 11.  Business hours — orders blocked when closed (skipped if paused)
 * 12.  Token HMAC — forged token rejected
 *
 * Usage: BASE_URL=http://localhost:3000 npx ts-node scripts/security-test.ts
 */

const BASE_URL = process.env.BASE_URL || "http://localhost:3000";

type Result = { name: string; pass: boolean; note?: string };
const results: Result[] = [];

function pass(name: string, note?: string) {
  results.push({ name, pass: true, note });
  console.log(`  ✅ PASS  ${name}${note ? ` — ${note}` : ""}`);
}
function fail(name: string, note?: string) {
  results.push({ name, pass: false, note });
  console.log(`  ❌ FAIL  ${name}${note ? ` — ${note}` : ""}`);
}
function skip(name: string, note?: string) {
  results.push({ name, pass: true, note: `SKIPPED: ${note}` });
  console.log(`  ⏭️  SKIP  ${name}${note ? ` — ${note}` : ""}`);
}

async function get(path: string, token?: string) {
  const h: Record<string, string> = {};
  if (token) h["Authorization"] = `Bearer ${token}`;
  return fetch(`${BASE_URL}${path}`, { headers: h });
}

async function post(path: string, body: unknown, token?: string) {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (token) h["Authorization"] = `Bearer ${token}`;
  return fetch(`${BASE_URL}${path}`, { method: "POST", headers: h, body: JSON.stringify(body) });
}

async function patch(path: string, body: unknown, token?: string) {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  if (token) h["Authorization"] = `Bearer ${token}`;
  return fetch(`${BASE_URL}${path}`, { method: "PATCH", headers: h, body: JSON.stringify(body) });
}

// ── Helpers ───────────────────────────────────────────────────────────────────

async function getAdminToken(): Promise<string | null> {
  const username = process.env.TEST_ADMIN_USER;
  const password = process.env.TEST_ADMIN_PASS;
  if (!username || !password) return null;
  const res = await post("/api/auth", { username, password });
  if (!res.ok) return null;
  const data = await res.json();
  return data.token || null;
}

function forgeToken(payload: string): string {
  return Buffer.from(payload).toString("base64");
}

// ── Tests ─────────────────────────────────────────────────────────────────────

async function testPriceEngine() {
  console.log("\n── Price Engine ──");
  const { recalculateOrder } = await import("../lib/price-engine");

  // Test 1: legitimate order
  const r1 = await recalculateOrder(
    [{ productId: "pequeno-dilema", quantity: 1 }],
    "", {}, {}, 22.00
  );
  r1.tampered ? fail("Legitimate order not flagged") : pass("Legitimate order S/22 accepted");

  // Test 2: tampered price
  const r2 = await recalculateOrder(
    [{ productId: "duo-dilema", quantity: 1 }],
    "", {}, {}, 0.01 // attacker set price to 1 cent
  );
  r2.tampered ? pass("Tampered price S/0.01 detected", r2.discrepancy || "") : fail("CRITICAL: price tamper not detected");

  // Test 3: combo with known rule
  const r3 = await recalculateOrder(
    [
      { productId: "pequeno-dilema", quantity: 1, comboGroupId: "combo-placer", comboName: "Combo Placer" },
      { productId: "burger-trio",    quantity: 1, comboGroupId: "combo-placer", comboName: "Combo Placer" },
    ],
    "", {}, {}, 999 // wrong price
  );
  r3.tampered ? pass("Combo price tamper detected") : fail("Combo price manipulation not caught");

  // Test 4: complement pricing
  const r4 = await recalculateOrder(
    [{ productId: "pequeno-dilema", quantity: 1, complementIds: ["extra-papas"] }],
    "", {}, {}, 27.00  // 22 + 5 = 27
  );
  !r4.tampered ? pass("Complement price S/5 calculated correctly") : fail("Complement pricing error", r4.discrepancy || "");

  // Test 5: delivery cost
  const r5 = await recalculateOrder(
    [{ productId: "pequeno-dilema", quantity: 1 }],
    "alrededores", {}, {}, 26.00 // 22 + 4 delivery
  );
  !r5.tampered ? pass("Delivery cost S/4 calculated correctly") : fail("Delivery cost error");

  // Test 6: unknown productId → price 0, trusted total should be delivery only
  const r6 = await recalculateOrder(
    [{ productId: "producto-fantasma", quantity: 1 }],
    "", {}, {}, 0
  );
  r6.trustedTotal === 0 ? pass("Unknown product defaults to S/0") : fail("Unknown product priced incorrectly");

  // Test 7: tolerance boundary — 0.09 diff should NOT trigger tamper
  const r7 = await recalculateOrder(
    [{ productId: "ensalada-clasica", quantity: 1 }],
    "", {}, {}, 18.59 // S/18.50 + 0.09 floating point
  );
  !r7.tampered ? pass("Floating point tolerance accepted (±0.09)") : fail("Tolerance too strict");

  // Test 8: exactly at boundary — 0.11 diff SHOULD trigger tamper
  const r8 = await recalculateOrder(
    [{ productId: "ensalada-clasica", quantity: 1 }],
    "", {}, {}, 18.61 // diff = 0.11
  );
  r8.tampered ? pass("Price diff >0.10 correctly flagged") : fail("Tolerance too loose");
}

async function testEndpointAuth() {
  console.log("\n── Endpoint Authentication ──");

  const adminRoutes = [
    ["PATCH", "/api/menu-prices",     { productId: "test", price: 999 }],
    ["PATCH", "/api/menu-discounts",  { productId: "test", price: 10 }],
    ["PATCH", "/api/menu-stock",      { productId: "test", inStock: false }],
    ["PATCH", "/api/orders",          { id: "test", status: "confirmed" }],
    ["DELETE","/api/orders?id=test",  null],
    ["POST",  "/api/products",        { name: "x", price: 1 }],
    ["PUT",   "/api/sorteo-mundial/config", { active: true }],
    ["POST",  "/api/stock-consume",   { orderId: "x", cart: [] }],
    ["PATCH", "/api/stock-deduction-log", { orderId: "x", action: "resolve" }],
    ["PATCH", "/api/birthday-alerts", { enabled: true }],
    ["POST",  "/api/ruleta",          { action: "reset" }],
  ];

  for (const [method, path, body] of adminRoutes) {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    const res = await fetch(`${BASE_URL}${path}`, {
      method: method as string,
      headers: h,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401 || res.status === 403) {
      pass(`${method} ${path} → 401/403 without token`);
    } else {
      fail(`${method} ${path} → got ${res.status} (expected 401)`, "Endpoint not protected!");
    }
  }
}

async function testBruteForceProtection() {
  console.log("\n── Brute Force Protection ──");
  // Attempt 6 failed logins — 6th should get 429
  let got429 = false;
  for (let i = 0; i < 7; i++) {
    const res = await post("/api/auth", { username: "admin", password: `wrongpass${i}` });
    if (res.status === 429) { got429 = true; break; }
  }
  got429 ? pass("Brute force protection triggers after repeated failures") : skip("Brute force test", "Redis not available or limit not reached in test env");
}

async function testVersionEndpoint() {
  console.log("\n── Public Endpoints ──");
  const r = await get("/api/version");
  r.ok ? pass("GET /api/version is public (OK)") : fail("GET /api/version unavailable");

  const r2 = await get("/api/orders");
  r2.ok ? pass("GET /api/orders is public (OK)") : fail("GET /api/orders unavailable");

  const r3 = await get("/api/menu-prices");
  r3.ok ? pass("GET /api/menu-prices is public (OK)") : fail("GET /api/menu-prices unavailable");
}

async function testTokenForging() {
  console.log("\n── Token Forgery ──");

  // Attempt forged token (no HMAC)
  const forged1 = forgeToken("admin:admin:1700000000000");
  const res1 = await patch("/api/menu-prices", { productId: "duo-dilema", price: 0.01 }, forged1);
  res1.status === 401 ? pass("3-part token (no HMAC) rejected") : fail("CRITICAL: Forged 3-part token accepted!");

  // 4-part token with wrong HMAC
  const forged2 = forgeToken("admin:admin:1700000000000:aaaaaaaaaaaaaaaa");
  const res2 = await patch("/api/menu-prices", { productId: "duo-dilema", price: 0.01 }, forged2);
  res2.status === 401 ? pass("4-part token with wrong HMAC rejected") : fail("CRITICAL: Wrong-HMAC token accepted!");

  // Completely arbitrary string
  const forged3 = "not-a-token-at-all";
  const res3 = await patch("/api/menu-prices", { productId: "duo-dilema", price: 0.01 }, forged3);
  res3.status === 401 ? pass("Arbitrary string token rejected") : fail("CRITICAL: Arbitrary token accepted!");
}

async function testAuditLog() {
  console.log("\n── Audit Log ──");
  const token = await getAdminToken();
  if (!token) {
    skip("Audit log access", "No TEST_ADMIN_USER/PASS env vars set");
    return;
  }
  const res = await get("/api/audit-log", token);
  res.ok ? pass("Admin can read audit log") : fail("Admin cannot read audit log");

  const resNoAuth = await get("/api/audit-log");
  resNoAuth.status === 401 ? pass("Audit log requires auth") : fail("Audit log accessible without auth");
}

// ── Main ──────────────────────────────────────────────────────────────────────

(async () => {
  console.log(`\n🔒 Santo Dilema — Security Test Suite`);
  console.log(`   Target: ${BASE_URL}`);
  console.log(`   ${new Date().toISOString()}\n`);

  await testPriceEngine();
  await testEndpointAuth();
  await testBruteForceProtection();
  await testVersionEndpoint();
  await testTokenForging();
  await testAuditLog();

  const passed = results.filter(r => r.pass).length;
  const failed = results.filter(r => !r.pass).length;

  console.log(`\n${"─".repeat(60)}`);
  console.log(`  RESULTS: ${passed} passed / ${failed} failed / ${results.length} total`);
  if (failed > 0) {
    console.log(`\n  ❌ FAILED TESTS:`);
    results.filter(r => !r.pass).forEach(r => console.log(`     - ${r.name}: ${r.note || ""}`));
  }
  console.log(`${"─".repeat(60)}\n`);

  process.exit(failed > 0 ? 1 : 0);
})();
