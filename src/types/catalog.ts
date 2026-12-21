export interface Product {
  code: string;
  name: string;
  family: string;
  group: string;
  price: number;
  imageId: string | null;
}

export interface NoImageMatch {
  code: string;
  name: string;
  price: number;
}

export interface CatalogResponse {
  companyName: string;
  lastUpdated: string;
  products: Product[];
  stale?: boolean;
}

export interface PublicConfigResponse {
  companyName: string;
  requiresAccessCode: boolean;
  authenticated: boolean;
  hasLogo: boolean;
}

export type SortOption = 'default' | 'price-asc' | 'price-desc' | 'name-asc';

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
