import { defineConfig } from "vitest/config";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    environment: "node",
    globals: true,
    include: ["__tests__/billing-*.test.ts", "__tests__/simulacion-*.test.ts", "__tests__/mp-*.test.ts", "__tests__/billing-integrity.test.ts", "__tests__/caja-simulation.test.ts", "__tests__/caja-real-integration.test.ts", "__tests__/webhook-*.test.ts", "__tests__/p0-*.test.ts", "__tests__/t2-scenarios.test.ts"]
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
    },
  },
});
