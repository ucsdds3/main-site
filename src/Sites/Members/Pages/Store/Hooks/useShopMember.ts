import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "src/Utils/supabase";
import { useAuthStore } from "src/Sites/Members/Hooks/useAuthStore";

export type ShopMember = { id: number; points: number };

// LIKE treats % and _ as wildcards; escape them so the email matches only itself.
const escapeLike = (value: string) => value.replace(/[\\%_]/g, char => `\\${char}`);

/** The signed-in member's id and points balance. `member` is null when signed out. */
export function useShopMember() {
  const email = useAuthStore(state => state.user?.email) ?? null;
  const [member, setMember] = useState<ShopMember | null>(null);
  const [loading, setLoading] = useState(email !== null);
  const [error, setError] = useState<string | null>(null);

  // Each load gets a number; only the newest one may update the page. This stops a slow,
  // older request (e.g. from before signing out) from overwriting newer data.
  const loadId = useRef(0);

  const reload = useCallback(async () => {
    const myLoad = ++loadId.current;
    if (!email) {
      setMember(null);
      setError(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    // Same rules the checkout function uses to find the buyer: email in any letter case, not
    // a deleted member, and the lowest id if an email somehow has two rows.
    const { data, error: queryError } = await supabase
      .from("Members")
      .select("id, points")
      .ilike("email", escapeLike(email))
      .or("deleted.is.null,deleted.eq.false")
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (myLoad !== loadId.current) return;
    if (queryError) {
      setError(queryError.message);
    } else {
      // points can be null in the database; show that as 0.
      setMember(data ? { id: data.id, points: data.points ?? 0 } : null);
      setError(null);
    }
    setLoading(false);
  }, [email]);

  // Bumping the counter makes any request still running "old", so it won't update the page.
  const cancelPending = useCallback(() => {
    loadId.current++;
  }, []);

  // Load now, and again whenever the email changes; leaving the page cancels pending loads.
  useEffect(() => {
    void reload();
    return cancelPending;
  }, [reload, cancelPending]);

  // Lets the page show the balance a purchase returned without another query.
  const setPoints = useCallback((points: number) => {
    setMember(current => (current ? { ...current, points } : current));
  }, []);

  return { member, loading, error, reload, setPoints };
}
