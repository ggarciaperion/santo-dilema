// Stub types for the finance summary API (unfinished feature — pending implementation)

export interface CatalogProduct {
  id: string;
  name: string;
  price: number;
  active?: boolean;
}

export interface ProductCostRecord {
  productId: string;
  cost: number;
  date?: string;
}

export interface PeriodParams {
  from: string;
  to: string;
  cajaId?: string;
}
