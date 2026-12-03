import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "src/Utils/supabase";
import { shopImageUrl } from "src/Sites/Members/Utils/shop/api";
import type { ShopCatalogItem, ShopCategory, ShopSize } from "src/Sites/Members/Utils/shop/types";

// Explicit column lists (never "*").
const ITEM_COLUMNS =
  "id, slug, name, description, blurb, category, color, image, image_path, points_cost, sort_order";
const VARIANT_COLUMNS = "id, item_id, size_label, stock, sort_order";

type ItemRow = Omit<ShopCatalogItem, "image_url" | "sizes" | "category"> & {
  category: ShopCategory | null;
  image: string | null;
  image_path: string | null;
};
type VariantRow = {
  id: number;
  item_id: number;
  size_label: string;
  stock: number;
  sort_order: number;
};

/**
 * Loads the items on sale with their sizes. Works signed out too: it only reads the
 * `ShopItems` view (never the `Items` table) and `ItemVariants`, which anyone can read.
 */
export function useShopCatalog() {
  const [items, setItems] = useState<ShopCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Each load gets a number; only the newest one may update the page, so a slow older
  // request can't overwrite fresher stock numbers.
  const loadId = useRef(0);
  // Stops us from setting state after the component is gone.
  const isMounted = useRef(true);

  const reload = useCallback(async () => {
    const myLoad = ++loadId.current;
    setLoading(true);
    try {
      const itemsRes = await supabase
        .from("ShopItems")
        .select(ITEM_COLUMNS)
        .order("sort_order", { ascending: true })
        .order("name", { ascending: true });
      if (itemsRes.error) throw itemsRes.error;
      const rows = (itemsRes.data ?? []) as unknown as ItemRow[];

      // Skip the follow-up query when there is nothing to look up.
      let variants: VariantRow[] = [];
      if (rows.length > 0) {
        const variantsRes = await supabase
          .from("ItemVariants")
          .select(VARIANT_COLUMNS)
          .in(
            "item_id",
            rows.map(row => row.id)
          );
        if (variantsRes.error) throw variantsRes.error;
        variants = (variantsRes.data ?? []) as unknown as VariantRow[];
      }

      const catalog: ShopCatalogItem[] = rows.map(row => {
        const sizes: ShopSize[] = variants
          .filter(v => v.item_id === row.id)
          .map(v => ({
            variant_id: v.id,
            size_label: v.size_label,
            stock: v.stock,
            sort_order: v.sort_order,
          }))
          .sort((a, b) => a.sort_order - b.sort_order || a.variant_id - b.variant_id);
        const { image, image_path, ...rest } = row;
        return { ...rest, image_url: shopImageUrl({ image, image_path }), sizes };
      });

      if (!isMounted.current || myLoad !== loadId.current) return;
      setItems(catalog);
      setError(null);
    } catch (err) {
      if (!isMounted.current || myLoad !== loadId.current) return;
      console.error("Error loading shop catalog:", err);
      // Keep what's already on screen (a brief network hiccup shouldn't blank the store).
      setError(
        err instanceof Error ? err.message : ((err as { message?: string })?.message ?? String(err))
      );
    }
    setLoading(false);
  }, []);

  // Load once when the page opens; leaving the page makes any load still running "old".
  useEffect(() => {
    isMounted.current = true;
    void reload();
    return () => {
      isMounted.current = false;
      loadId.current++;
    };
  }, [reload]);

  return { items, loading, error, reload };
}
