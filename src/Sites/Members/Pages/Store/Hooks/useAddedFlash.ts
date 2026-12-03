import { useEffect, useRef, useState } from "react";

/** Briefly true after `flash()`, for an "Added" state on add-to-cart buttons. */
export function useAddedFlash(ms = 1600) {
  const [added, setAdded] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const flash = () => {
    if (timer.current) clearTimeout(timer.current);
    setAdded(true);
    timer.current = setTimeout(() => setAdded(false), ms);
  };

  return { added, flash };
}
