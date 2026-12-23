/**
 * Fase 3 — Date Handling Unit Tests
 * Verifies limaDateFromISO behavior: no shift for YYYY-MM-DD, correct shift for ISO timestamps.
 *
 * Run: node __tests__/fase3-fechas.test.mjs
 * No server needed — imports lib/caja-types.ts directly via dynamic import.
 */

import { createRequire } from "module";

let pass = 0, fail = 0;

function ok(label, cond, extra = "") {
  if (cond) { console.log(`  ✓ ${label}`); pass++; }
  else { console.error(`  ✗ ${label}${extra ? " — " + extra : ""}`); fail++; }
}

function header(t) { console.log(`\n${"═".repeat(60)}\n${t}\n${"═".repeat(60)}`); }

// ── Import limaDateFromISO ───────────────────────────────────────────────────
const { limaDateFromISO, limaDateNow } = await import(
  `file:///Users/gianpierre/Desktop/Santo%20Dilema/santo-dilema/lib/caja-types.ts`
);

header("limaDateFromISO — YYYY-MM-DD passthrough (no UTC shift)");

// Critical dates that would shift backward one day without the fix
// Lima = UTC-5. new Date("YYYY-MM-DD") parses at UTC midnight = Lima previous day.
ok("2026-12-23 no shift", limaDateFromISO("2026-12-23") === "2026-12-23",
  `got ${limaDateFromISO("2026-12-23")}`);

ok("2026-01-01 no shift", limaDateFromISO("2026-01-01") === "2026-01-01",
  `got ${limaDateFromISO("2026-01-01")}`);

ok("1900-01-15 no shift (test date)", limaDateFromISO("1900-01-15") === "1900-01-15",
  `got ${limaDateFromISO("1900-01-15")}`);

ok("2000-02-29 no shift (leap year)", limaDateFromISO("2000-02-29") === "2000-02-29",
  `got ${limaDateFromISO("2000-02-29")}`);

ok("1970-01-01 no shift (epoch)", limaDateFromISO("1970-01-01") === "1970-01-01",
  `got ${limaDateFromISO("1970-01-01")}`);

header("limaDateFromISO — ISO timestamps with time component");

// Lima = UTC-5. 2026-12-23T05:00:00Z = 2026-12-23T00:00:00-05:00 (Lima) = "2026-12-23"
ok("T05:00Z → Lima 2026-12-23",
  limaDateFromISO("2026-12-23T05:00:00.000Z") === "2026-12-23",
  `got ${limaDateFromISO("2026-12-23T05:00:00.000Z")}`);

// 2026-12-23T04:59:59Z = 2026-12-22T23:59:59-05:00 (Lima) = "2026-12-22"
ok("T04:59Z → Lima 2026-12-22 (day before at midnight Lima)",
  limaDateFromISO("2026-12-23T04:59:59.000Z") === "2026-12-22",
  `got ${limaDateFromISO("2026-12-23T04:59:59.000Z")}`);

// Midday UTC
ok("T12:00Z → Lima same date",
  limaDateFromISO("2026-06-15T12:00:00.000Z") === "2026-06-15",
  `got ${limaDateFromISO("2026-06-15T12:00:00.000Z")}`);

// Late night UTC — still same day in Lima (UTC-5 means -5h lag)
ok("T23:00Z → Lima same date",
  limaDateFromISO("2026-06-15T23:00:00.000Z") === "2026-06-15",
  `got ${limaDateFromISO("2026-06-15T23:00:00.000Z")}`);

header("limaDateFromISO — edge: midnight UTC = Lima previous day");

// 2026-12-24T00:00:00Z = 2026-12-23T19:00:00-05:00 → "2026-12-23"
ok("T00:00Z midnight → Lima day before",
  limaDateFromISO("2026-12-24T00:00:00.000Z") === "2026-12-23",
  `got ${limaDateFromISO("2026-12-24T00:00:00.000Z")}`);

header("limaDateNow — returns valid date string");

const today = limaDateNow();
ok("limaDateNow returns YYYY-MM-DD format",
  /^\d{4}-\d{2}-\d{2}$/.test(today), `got ${today}`);

ok("limaDateNow month is 1-12",
  parseInt(today.slice(5, 7)) >= 1 && parseInt(today.slice(5, 7)) <= 12,
  `month: ${today.slice(5, 7)}`);

ok("limaDateNow day is 1-31",
  parseInt(today.slice(8, 10)) >= 1 && parseInt(today.slice(8, 10)) <= 31,
  `day: ${today.slice(8, 10)}`);

// ── Summary ──────────────────────────────────────────────────────────────────
console.log(`\n${"═".repeat(60)}`);
console.log(`FECHA TESTS — ${pass} passed | ${fail} failed`);
console.log(`${"═".repeat(60)}`);
if (fail > 0) { console.error(`\n⚠️  ${fail} failure(s)`); process.exitCode = 1; }
else console.log(`\n✅ All fecha tests passed`);
