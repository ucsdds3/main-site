// Small display helpers shared by the shop pages.

import type { ShopCatalogItem } from "./types";

/** Order id as shown to people: 7 -> "DS3-0007", 14420 -> "DS3-14420". */
export const formatOrderNumber = (id: number) => `DS3-${String(id).padStart(4, "0")}`;

/** Stock per size label, in the item's size order, e.g. { S: 3, M: 0 }. */
export function stockBySize(item: Pick<ShopCatalogItem, "sizes">): Record<string, number> {
  const result: Record<string, number> = {};
  for (const size of item.sizes) result[size.size_label] = size.stock;
  return result;
}

/** Units left across all sizes. */
export const totalStock = (item: Pick<ShopCatalogItem, "sizes">) =>
  item.sizes.reduce((sum, size) => sum + size.stock, 0);

export const isSoldOut = (item: Pick<ShopCatalogItem, "sizes">) => totalStock(item) <= 0;

/** Tidies a typed or scanned pickup code so it matches the database: trimmed, upper case. */
export const normalizePickupCode = (raw: string) => raw.trim().toUpperCase();
