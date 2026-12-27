// Stub implementation for the finance summary (unfinished feature — pending implementation)
import type { CatalogProduct, ProductCostRecord, PeriodParams } from "@/lib/finance-types";

export function calcularResumen(
  _orders: any[],
  _docs: any[],
  _productCosts: ProductCostRecord[],
  _catalog: CatalogProduct[],
  _cajaData: any,
  _params: PeriodParams
): Record<string, unknown> {
  return { error: "Finance formulas not yet implemented" };
}
