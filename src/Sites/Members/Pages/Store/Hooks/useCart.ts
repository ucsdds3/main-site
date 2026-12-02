import { create } from "zustand";

import type { OrderLine } from "../Data/shop";

// In-memory cart for the UI mockup. Clears on reload; no points are taken.

type PlacedOrder = { id: string; lines: OrderLine[]; total: number; placedAt: string };

type CartStore = {
  lines: OrderLine[];
  lastOrder: PlacedOrder | null;
  add: (line: OrderLine) => void;
  setQty: (slug: string, size: string, qty: number) => void;
  remove: (slug: string, size: string) => void;
  placeOrder: (total: number) => void;
};

const same = (a: OrderLine, slug: string, size: string) => a.slug === slug && a.size === size;

export const useCart = create<CartStore>(set => ({
  lines: [],
  lastOrder: null,
  add: line =>
    set(state => {
      const existing = state.lines.find(l => same(l, line.slug, line.size));
      if (!existing) return { lines: [...state.lines, line] };
      return {
        lines: state.lines.map(l =>
          same(l, line.slug, line.size) ? { ...l, qty: l.qty + line.qty } : l
        ),
      };
    }),
  setQty: (slug, size, qty) =>
    set(state => ({
      lines: state.lines.map(l => (same(l, slug, size) ? { ...l, qty: Math.max(1, qty) } : l)),
    })),
  remove: (slug, size) => set(state => ({ lines: state.lines.filter(l => !same(l, slug, size)) })),
  placeOrder: total =>
    set(state => ({
      lines: [],
      lastOrder: {
        id: `DS3-0${145 + Math.floor(Math.random() * 50)}`,
        lines: state.lines,
        total,
        placedAt: new Date().toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
        }),
      },
    })),
}));

export const cartCount = (lines: OrderLine[]) => lines.reduce((n, l) => n + l.qty, 0);
