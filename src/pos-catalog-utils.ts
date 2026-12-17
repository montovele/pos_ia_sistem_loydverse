import type { Product } from "./types";

export type PosSearchResult =
  | { status: "match"; product: Product }
  | { status: "ambiguous" }
  | { status: "none" };

function normalizeSearchQuery(query: string) {
  return query.trim().toLocaleLowerCase();
}

export function filterPosProducts(products: readonly Product[], category: string, query: string) {
  const normalizedQuery = normalizeSearchQuery(query);
  return products.filter((product) =>
    (category === "All" || product.category === category) &&
    (!normalizedQuery ||
      product.name.toLocaleLowerCase().includes(normalizedQuery) ||
      (product.sku || "").toLocaleLowerCase().includes(normalizedQuery))
  );
}

export function resolvePosSearchResult(
  products: readonly Product[],
  visibleProducts: readonly Product[],
  query: string
): PosSearchResult {
  const normalizedQuery = normalizeSearchQuery(query);
  if (!normalizedQuery) return { status: "none" };

  const exactSkuMatches = products.filter((product) =>
    product.sku?.trim().toLocaleLowerCase() === normalizedQuery
  );
  if (exactSkuMatches.length === 1) return { status: "match", product: exactSkuMatches[0] };
  if (exactSkuMatches.length > 1 || visibleProducts.length > 1) return { status: "ambiguous" };
  if (visibleProducts.length === 1) return { status: "match", product: visibleProducts[0] };
  return { status: "none" };
}
