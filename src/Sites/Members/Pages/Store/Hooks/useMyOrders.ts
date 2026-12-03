import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "src/Utils/supabase";
import { ORDER_WITH_LINES_SELECT, toOrders } from "src/Sites/Members/Utils/shop/api";
import type { ShopOrder } from "src/Sites/Members/Utils/shop/types";
import { useShopMember } from "./useShopMember";

/** The signed-in member's own recent orders (with their lines), newest first. */
export function useMyOrders() {
  // Board/Exec can read everyone's orders, so we must filter by our own member id.
  const { member, loading: memberLoading, error: memberError } = useShopMember();
  const memberId = member?.id ?? null;

  const [orders, setOrders] = useState<ShopOrder[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Only the newest load may update the page, and nothing updates after unmount.
  const loadId = useRef(0);
  const isMounted = useRef(true);

  const reload = useCallback(async () => {
    const myLoad = ++loadId.current;
    if (memberId === null) {
      setOrders([]);
      setError(null);
      setOrdersLoading(false);
      return;
    }
    setOrdersLoading(true);
    try {
      const { data, error: queryError } = await supabase
        .from("ShopOrders")
        .select(ORDER_WITH_LINES_SELECT)
        .eq("member_id", memberId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(50);
      if (!isMounted.current || myLoad !== loadId.current) return;
      if (queryError) {
        // Keep the orders already on screen; just report the problem.
        setError(queryError.message);
      } else {
        setOrders(toOrders<ShopOrder>(data));
        setError(null);
      }
    } catch (err) {
      if (!isMounted.current || myLoad !== loadId.current) return;
      setError(err instanceof Error ? err.message : String(err));
    }
    setOrdersLoading(false);
  }, [memberId]);

  useEffect(() => {
    isMounted.current = true;
    void reload();
    return () => {
      isMounted.current = false;
      loadId.current++;
    };
  }, [reload]);

  return {
    orders,
    loading: memberLoading || ordersLoading,
    error: memberError ?? error,
    reload,
  };
}
