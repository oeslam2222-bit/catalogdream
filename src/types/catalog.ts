export interface Product {
  code: string;
  name: string;
  displayName: string;
  model: string | null;
  family: string;
  group: string;
  price: number;
  imageId: string | null;
}

export interface NoImageMatch {
  code: string;
  name: string;
  displayName: string;
  model: string | null;
  price: number;
}

export interface CatalogResponse {
  companyName: string;
  lastUpdated: string;
  products: Product[];
  stale?: boolean;
  unconfigured?: boolean;
}

export interface PublicConfigResponse {
  companyName: string;
  requiresAccessCode: boolean;
  authenticated: boolean;
  hasLogo: boolean;
  sheetConfigured: boolean;
  adminConfigured: boolean;
  adminAuthenticated: boolean;
}

export interface AdminSheetTestResponse {
  ok: boolean;
  sheetId: string;
  sheetGid: string;
  totalRows: number;
  withImageCount: number;
  withoutImageCount: number;
  groupCount: number;
  sampleNames: string[];
  error?: string;
}

export type SortOption = 'default' | 'price-asc' | 'price-desc' | 'name-asc';

export type SearchScope = 'all' | 'name' | 'code';

export interface ParsedSearchQuery {
  raw: string;
  normalizedFull: string;
  words: string[];
  minPrice: number | null;
  maxPrice: number | null;
  minInclusive: boolean;
  maxInclusive: boolean;
  priceLabel: string | null;
  exactNumeric: number | null;
}

export interface RankedProduct {
  product: Product;
  rank: number;
  fuzzy: boolean;
}

export interface GroupedCatalogSection {
  group: string;
  families: {
    family: string;
    items: Product[];
  }[];
  totalCount: number;
}
