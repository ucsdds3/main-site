import { useCallback, useEffect, useRef, useState } from "react";

import { supabase } from "src/Utils/supabase";
import {
  addItemSize,
  createItem,
  setItemActive,
  setItemPrice,
  setVariantStock,
  shopImageUrl,
  updateItem,
} from "src/Sites/Members/Utils/shop/api";
import type {
  AdminShopItem,
  ItemDraft,
  SaveItemResult,
  ShopCategory,
  ShopResult,
  ShopSize,
} from "src/Sites/Members/Utils/shop/types";

// Explicit column lists (never "*").
const ITEM_COLUMNS =
  "id, slug, name, description, blurb, category, color, image, image_path, points_cost, sort_order, active, deleted";
const VARIANT_COLUMNS = "id, item_id, size_label, stock, sort_order";

type ItemRow = {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  blurb: string | null;
  category: ShopCategory | null;
  color: string | null;
  image: string | null;
  image_path: string | null;
  points_cost: number;
  sort_order: number;
  active: boolean;
  deleted: boolean | null;
};
type VariantRow = {
  id: number;
  item_id: number;
  size_label: string;
  stock: number;
  sort_order: number;
};

// Treat "", spaces only, null and undefined as the same "empty" when checking whether a text
// field changed (the database stores blank text as null).
const same = (a: string | null | undefined, b: string | null | undefined) =>
  (a?.trim() || null) === (b?.trim() || null);

/** Everything the /admin shop page needs: all items (not archived) with their sizes, and saveItem. */
export function useShopAdmin() {
  const [items, setItems] = useState<AdminShopItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Stops us from setting state after the component is gone, or when a newer load started.
  const isMounted = useRef(true);
  const loadId = useRef(0);

  const reload = useCallback(async () => {
    const myLoad = ++loadId.current;
    setLoading(true);
    try {
      // These don't depend on each other, so run them together. Only Board/Exec can read
      // the Items table (members use the ShopItems view instead).
      const [itemsRes, variantsRes] = await Promise.all([
        supabase
          .from("Items")
          .select(ITEM_COLUMNS)
          .or("deleted.is.null,deleted.eq.false")
          .order("sort_order", { ascending: true })
          .order("name", { ascending: true }),
        supabase
          .from("ItemVariants")
          .select(VARIANT_COLUMNS)
          .order("item_id", { ascending: true })
          .order("sort_order", { ascending: true })
          .order("id", { ascending: true }),
      ]);

      if (!isMounted.current || myLoad !== loadId.current) return;

      const failure = itemsRes.error ?? variantsRes.error;
      if (failure) {
        // Keep whatever we had before; just show the error.
        setError(failure.message);
        setLoading(false);
        return;
      }

      const rows = (itemsRes.data ?? []) as unknown as ItemRow[];
      const variants = (variantsRes.data ?? []) as unknown as VariantRow[];
      setItems(
        rows.map(({ image, image_path, deleted, ...rest }) => {
          const sizes: ShopSize[] = variants
            .filter(v => v.item_id === rest.id)
            .map(v => ({
              variant_id: v.id,
              size_label: v.size_label,
              stock: v.stock,
              sort_order: v.sort_order,
            }))
            .sort((a, b) => a.sort_order - b.sort_order || a.variant_id - b.variant_id);
          return {
            ...rest,
            deleted: deleted ?? false,
            image_path,
            image_url: shopImageUrl({ image, image_path }),
            sizes,
          };
        })
      );
      setError(null);
    } catch (err) {
      if (!isMounted.current || myLoad !== loadId.current) return;
      setError(err instanceof Error ? err.message : String(err));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    isMounted.current = true;
    void reload();
    return () => {
      isMounted.current = false;
      loadId.current++;
    };
  }, [reload]);

  /**
   * Save the admin form. `original` is the item as loaded (null for a new item).
   * It makes one database call per kind of change, in this order, and stops at the first
   * one that fails (anything before it is already saved):
   * details -> price -> new sizes -> changed stock -> visible/hidden.
   * Afterwards it reloads, so the page shows what really got saved.
   */
  const saveItem = useCallback(
    async (original: AdminShopItem | null, draft: ItemDraft): Promise<SaveItemResult> => {
      let wrote = false;
      const finish = async <T extends SaveItemResult>(outcome: T): Promise<T> => {
        if (wrote) await reload();
        return outcome;
      };

      // ---- new item: create it (always hidden), then show it if the form says so.
      if (!original) {
        const created = await createItem(draft);
        if (created.status !== "ok") {
          return { status: "failed", step: "create", result: created, itemId: null };
        }
        wrote = true;
        if (draft.active) {
          const shown = await setItemActive(created.item_id, true);
          if (shown.status !== "ok") {
            return finish({
              status: "failed",
              step: "active",
              result: shown,
              itemId: created.item_id,
            });
          }
        }
        return finish({ status: "ok", itemId: created.item_id });
      }

      // ---- existing item: only send what changed.
      const itemId = original.id;
      const fail = (step: "details" | "price" | "size" | "stock" | "active", result: ShopResult) =>
        finish({ status: "failed" as const, step, result, itemId });

      const detailsChanged =
        draft.name !== original.name ||
        draft.slug !== original.slug ||
        !same(draft.description, original.description) ||
        !same(draft.blurb, original.blurb) ||
        draft.category !== original.category ||
        !same(draft.color, original.color) ||
        !same(draft.image_path, original.image_path) ||
        draft.sort_order !== original.sort_order;
      if (detailsChanged) {
        const result = await updateItem(itemId, draft);
        if (result.status !== "ok") return fail("details", result);
        wrote = true;
      }

      if (draft.points_cost !== original.points_cost) {
        const result = await setItemPrice(itemId, draft.points_cost);
        if (result.status !== "ok") return fail("price", result);
        wrote = true;
      }

      // Sizes without a variant_id are new.
      for (const size of draft.sizes) {
        if (size.variant_id !== undefined) continue;
        const result = await addItemSize(itemId, size.size_label, size.stock);
        if (result.status !== "ok") return fail("size", result);
        wrote = true;
      }

      // For stock we also send the number the form started from, so a checkout that used
      // some stock in the meantime isn't silently overwritten.
      for (const size of draft.sizes) {
        if (size.variant_id === undefined) continue;
        const before = original.sizes.find(s => s.variant_id === size.variant_id);
        if (!before || before.stock === size.stock) continue;
        const result = await setVariantStock(size.variant_id, size.stock, before.stock);
        if (result.status !== "ok") return fail("stock", result);
        wrote = true;
      }

      if (draft.active !== original.active) {
        const result = await setItemActive(itemId, draft.active);
        if (result.status !== "ok") return fail("active", result);
        wrote = true;
      }

      return finish({ status: "ok", itemId });
    },
    [reload]
  );

  return { items, loading, error, reload, saveItem };
}
