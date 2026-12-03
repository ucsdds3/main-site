import { useCallback, useEffect, useRef, useState } from "react";

import { supabase } from "src/Utils/supabase";
import {
  ADMIN_ORDER_SELECT,
  findOrderByPickupCode,
  notifyShopOrder,
  setOrderStatus,
  toOrders,
} from "src/Sites/Members/Utils/shop/api";
import type {
  AdminShopOrder,
  SetOrderStatusResult,
  ShopOrderStatus,
} from "src/Sites/Members/Utils/shop/types";

// Orders still waiting ("new" / "ready") are always all loaded, so none can fall off the board.
// Only the "picked_up" history is capped to the most recent ones.
const PICKED_UP_LIMIT = 300;

// Newest first; the id breaks ties between orders placed in the same instant.
const newestFirst = (a: AdminShopOrder, b: AdminShopOrder) =>
  b.created_at.localeCompare(a.created_at) || b.id - a.id;

/** Orders (newest first) for the Board/Exec order board, plus moving an order and QR lookup. */
export function useShopOrders() {
  const [orders, setOrders] = useState<AdminShopOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Stops us from setting state after the component is gone, or when a newer load started.
  const isMounted = useRef(true);
  const loadId = useRef(0);

  const reload = useCallback(async () => {
    const myLoad = ++loadId.current;
    setLoading(true);
    try {
      // Two queries that don't depend on each other, so run them together.
      const [open, done] = await Promise.all([
        supabase
          .from("ShopOrders")
          .select(ADMIN_ORDER_SELECT)
          .in("status", ["new", "ready"])
          .order("created_at", { ascending: false })
          .order("id", { ascending: false }),
        supabase
          .from("ShopOrders")
          .select(ADMIN_ORDER_SELECT)
          .eq("status", "picked_up")
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(PICKED_UP_LIMIT),
      ]);

      if (!isMounted.current || myLoad !== loadId.current) return;
      const queryError = open.error ?? done.error;
      if (queryError) {
        setError(queryError.message);
      } else {
        setOrders(
          [...toOrders<AdminShopOrder>(open.data), ...toOrders<AdminShopOrder>(done.data)].sort(
            newestFirst
          )
        );
        setError(null);
      }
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

  // Always points at the latest orders, so moveOrder can read an order's current status
  // without being recreated on every change.
  const ordersRef = useRef(orders);
  ordersRef.current = orders;

  /**
   * Move an order to `to`. The database is told what status we think the order has, so
   * if another admin moved it first we get "status_changed" and refresh instead of
   * overwriting their change.
   */
  const moveOrder = useCallback(
    async (orderId: number, to: ShopOrderStatus): Promise<SetOrderStatusResult> => {
      const current = ordersRef.current.find(order => order.id === orderId);
      if (!current) {
        // We don't have this order (e.g. the list is out of date): refresh and say so.
        void reload();
        return { status: "not_found" };
      }
      const result = await setOrderStatus(orderId, to, current.status);
      if (result.status === "ok") {
        const now = new Date().toISOString();
        if (isMounted.current) {
          setOrders(list =>
            list.map(order =>
              order.id === orderId
                ? {
                    ...order,
                    status: to,
                    status_changed_at: now,
                    picked_up_at: to === "picked_up" ? now : null,
                  }
                : order
            )
          );
        }
        // Tell the member their order is ready; the Edge Function sends it only once.
        if (to === "ready") void notifyShopOrder(orderId, "ready");
      } else if (result.status === "status_changed" || result.status === "not_found") {
        await reload();
      }
      return result;
    },
    [reload]
  );

  /**
   * Find an order from its scanned or typed pickup code. The found order is also put into
   * `orders` (replacing an older copy), so it can be moved right away even if it was placed
   * after the board loaded.
   */
  const findByPickupCode = useCallback(async (code: string) => {
    const result = await findOrderByPickupCode(code);
    if (result.status === "ok" && isMounted.current) {
      const found = result.order;
      setOrders(list => [...list.filter(order => order.id !== found.id), found].sort(newestFirst));
    }
    return result;
  }, []);

  return { orders, loading, error, reload, moveOrder, findByPickupCode };
}
