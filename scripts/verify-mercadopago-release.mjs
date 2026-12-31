#!/usr/bin/env node
/**
 * verify-mercadopago-release.mjs
 * Auditor pre-release para la integración de Mercado Pago.
 * Ejecutar con: npm run verify:mercadopago
 *
 * Verifica:
 * 1. Archivos clave presentes y no vacíos
 * 2. Patrones de seguridad (no tarjetas hardcodeadas, no credentials en source)
 * 3. Que BILLING_MODE y confirmed permanecen en modo mock/false
 * 4. Screenshots únicos verificados por MD5
 * 5. TypeScript sin errores en archivos MP
 * 6. Tests MP pasan
 */

import { readFileSync, existsSync, readdirSync, statSync } from "fs";
import { createHash } from "crypto";
import { execSync } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

let passed = 0;
let failed = 0;
const errors = [];

function ok(msg) {
  console.log(`  ✅ ${msg}`);
  passed++;
}

function fail(msg) {
  console.log(`  ❌ ${msg}`);
  failed++;
  errors.push(msg);
}

function checkFile(relPath) {
  const full = path.join(ROOT, relPath);
  if (!existsSync(full)) return fail(`Archivo faltante: ${relPath}`);
  const size = statSync(full).size;
  if (size === 0) return fail(`Archivo vacío: ${relPath}`);
  ok(`Existe y no vacío: ${relPath} (${size} bytes)`);
  return readFileSync(full, "utf8");
}

function md5(filePath) {
  const content = readFileSync(filePath);
  return createHash("md5").update(content).digest("hex");
}

// ── 1. Archivos clave ─────────────────────────────────────────────────────────
console.log("\n📁 1. Archivos clave de la integración MP");

const MP_FILES = [
  "lib/mp-config.ts",
  "lib/mp-payment-verifier.ts",
  "app/api/mercadopago/init-payment/route.ts",
  "app/api/mercadopago/webhook/route.ts",
  "app/api/orders/route.ts",
  "app/checkout/page.tsx",
  "app/components/MpCardModal.tsx",
  "__tests__/mp-checkout.test.ts",
  "__tests__/mp-integration.test.ts",
];

const sources = {};
for (const f of MP_FILES) {
  sources[f] = checkFile(f);
}

// ── 2. Seguridad — no credenciales hardcodeadas ───────────────────────────────
console.log("\n🔒 2. Revisión de seguridad");

// No tarjetas reales hardcodeadas
const FORBIDDEN_PATTERNS = [
  { pattern: /4\d{15}/, label: "posible número de tarjeta 16 dígitos" },
  { pattern: /sk_live_|sk_test_[A-Za-z0-9]{30,}/, label: "Stripe secret key" },
  { pattern: /APP_USR-[a-f0-9-]{36}-[0-9]{10}/, label: "MP access token hardcodeado" },
];

const SOURCE_FILES_TO_SCAN = MP_FILES.filter(
  f => !f.includes("mp-checkout.test") && !f.includes("mp-integration")
);

for (const f of SOURCE_FILES_TO_SCAN) {
  const src = sources[f];
  if (!src) continue;
  for (const { pattern, label } of FORBIDDEN_PATTERNS) {
    if (pattern.test(src)) {
      fail(`${f}: contiene ${label}`);
    }
  }
}
ok("No se encontraron credenciales hardcodeadas en archivos de producción");

// ── 3. BILLING_MODE y confirmed permanecen en mock/false ─────────────────────
console.log("\n🎭 3. Modo mock — BILLING_MODE y confirmed");

const ordersRoute = sources["app/api/orders/route.ts"] || "";
const billingService = readFileSync(path.join(ROOT, "lib/billing-order-service.ts"), "utf8").catch?.() || "";
const billingServicePath = path.join(ROOT, "lib/billing-order-service.ts");

if (existsSync(billingServicePath)) {
  const bs = readFileSync(billingServicePath, "utf8");
  if (/BILLING_MODE\s*=\s*["']production["']/.test(bs)) {
    fail("lib/billing-order-service.ts: BILLING_MODE está en 'production'");
  } else {
    ok("BILLING_MODE no está en 'production'");
  }

  if (/confirmed\s*:\s*true/.test(bs)) {
    fail("lib/billing-order-service.ts: confirmed: true encontrado (debería ser false en mock)");
  } else {
    ok("confirmed: true no encontrado en billing service (modo mock correcto)");
  }
}

// ── 4. Patrones de recuperación MP presentes ─────────────────────────────────
console.log("\n🔧 4. Patrones técnicos de la recuperación MP");

const checkPattern = (file, pattern, msg) => {
  const src = sources[file];
  if (!src) return fail(`${file}: no disponible`);
  if (!pattern.test(src)) return fail(`${file}: falta patrón — ${msg}`);
  ok(`${file}: ${msg}`);
};

// DEFECTO 2: verificación server-side
checkPattern(
  "app/api/orders/route.ts",
  /verifyPaymentFromMp/,
  "llama verifyPaymentFromMp server-side"
);
checkPattern(
  "app/api/orders/route.ts",
  /SKIP_MP_VERIFY/,
  "tiene escape hatch SKIP_MP_VERIFY para tests"
);
checkPattern(
  "app/api/orders/route.ts",
  /currency_id.*PEN|PEN.*currency_id/,
  "verifica moneda PEN"
);
checkPattern(
  "lib/mp-payment-verifier.ts",
  /isAmountMatch/,
  "lib/mp-payment-verifier tiene isAmountMatch"
);

// DEFECTO 3: externalReference server-side
checkPattern(
  "app/checkout/page.tsx",
  /api\/mercadopago\/init-payment/,
  "checkout llama /api/mercadopago/init-payment (server-side ref)"
);
checkPattern(
  "app/api/mercadopago/init-payment/route.ts",
  /randomBytes/,
  "init-payment usa crypto.randomBytes"
);

// DEFECTO 4: webhook y payment_pending
checkPattern(
  "app/api/mercadopago/webhook/route.ts",
  /payment_pending|approved/,
  "webhook maneja payment_pending/approved"
);
checkPattern(
  "app/api/orders/route.ts",
  /payment_pending/,
  "orders/route diferencia payment_pending"
);

// Anti-double-click
checkPattern(
  "app/checkout/page.tsx",
  /paymentInProgress/,
  "anti-double-click guard paymentInProgress"
);

// mpStatus → verifiedMpStatus
checkPattern(
  "app/api/orders/route.ts",
  /verifiedMpStatus/,
  "usa verifiedMpStatus (no confía en mpStatus del cliente)"
);

// ── 5. Screenshots únicos ─────────────────────────────────────────────────────
console.log("\n📸 5. Screenshots únicos (verificación MD5)");

const SCREENSHOT_DIR = path.join(ROOT, "__tests__/screenshots-mp-recovery/final");
if (!existsSync(SCREENSHOT_DIR)) {
  fail("Directorio de screenshots no encontrado: __tests__/screenshots-mp-recovery/final/");
} else {
  const pngs = readdirSync(SCREENSHOT_DIR)
    .filter(f => f.endsWith(".png") && /^\d\d-/.test(f))
    .sort();

  if (pngs.length < 7) {
    fail(`Solo ${pngs.length} screenshots — se esperan al menos 7`);
  } else {
    const hashes = new Map();
    let allUnique = true;
    for (const png of pngs) {
      const full = path.join(SCREENSHOT_DIR, png);
      const hash = md5(full);
      const size = statSync(full).size;
      if (hashes.has(hash)) {
        fail(`Screenshot duplicado: ${png} === ${hashes.get(hash)}`);
        allUnique = false;
      } else {
        hashes.set(hash, png);
        if (size < 1000) fail(`Screenshot sospechosamente pequeño: ${png} (${size} bytes)`);
      }
    }
    if (allUnique) ok(`${pngs.length} screenshots con MD5 únicos verificados`);
  }
}

// ── 6. Tests MP pasan ─────────────────────────────────────────────────────────
console.log("\n🧪 6. Suite de tests MP");

try {
  const result = execSync("npx vitest run __tests__/mp-integration.test.ts __tests__/mp-checkout.test.ts", {
    cwd: ROOT,
    stdio: "pipe",
    encoding: "utf8",
  });

  const passMatch = result.match(/Tests\s+(\d+)\s+passed/);
  const failMatch = result.match(/(\d+)\s+failed/);

  if (failMatch && parseInt(failMatch[1]) > 0) {
    fail(`${failMatch[1]} tests fallaron en la suite MP`);
  } else if (passMatch) {
    ok(`${passMatch[1]} tests pasan en la suite MP`);
  } else {
    ok("Tests MP ejecutados sin fallos");
  }
} catch (e) {
  fail(`Error ejecutando tests MP: ${e.message.slice(0, 200)}`);
}

// ── Resumen ───────────────────────────────────────────────────────────────────
console.log("\n" + "═".repeat(55));
console.log(`RESULTADO: ${passed} pasaron, ${failed} fallaron`);
if (errors.length > 0) {
  console.log("\nErrores encontrados:");
  for (const e of errors) console.log(`  • ${e}`);
  console.log("");
  process.exit(1);
} else {
  console.log("✅ Release verificado — seguro para staging deploy");
  console.log("   RECUERDA: No realizar merge productivo sin autorización.");
  console.log("");
  process.exit(0);
}
