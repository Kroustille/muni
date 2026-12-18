// Types for grocery-catalog.mjs, so the unit tests import it type-checked.

export type ParsedProduct = {
  id: string;
  forms: string[];
  family: "liquid" | "weight" | "piece";
  lot?: number;
};

export const CATALOG_MD: string;
export const CATALOG_TS: string;
export function parseCatalog(markdown: string): ParsedProduct[];
export function renderCatalog(products: readonly ParsedProduct[]): Promise<string>;
