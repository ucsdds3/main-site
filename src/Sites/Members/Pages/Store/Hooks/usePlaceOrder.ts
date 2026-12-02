import { useCallback, useEffect, useRef, useState } from "react";
import { notifyShopOrder, placeOrder as apiPlaceOrder } from "src/Sites/Members/Utils/shop/api";
import type { CartLineInput, PlaceOrderResult } from "src/Sites/Members/Utils/shop/types";

/** Checkout. `placing` is true while an order is going through. */
export function usePlaceOrder() {
  const [placing, setPlacing] = useState(false);
  // A ref (not state) so a fast double click is caught before the page re-renders.
  const inFlight = useRef(false);
  const isMounted = useRef(true);

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const placeOrder = useCallback(async (lines: CartLineInput[]): Promise<PlaceOrderResult> => {
    if (inFlight.current) {
      return { status: "request_failed", message: "Your order is still going through." };
    }
    inFlight.current = true;
    if (isMounted.current) setPlacing(true);
    try {
      const result = await apiPlaceOrder(lines);
      // The order is saved; the receipt email is a bonus, so don't wait for it.
      if (result.status === "ok") void notifyShopOrder(result.order_id, "receipt");
      return result;
    } finally {
      inFlight.current = false;
      if (isMounted.current) setPlacing(false);
    }
  }, []);

  return { placeOrder, placing };
}
