// Plain-English text for every shop function result, for toasts and inline errors.

import type { ShopResult } from "./types";

// Names for the `field` in an "invalid" reply.
const FIELD_LABELS: Record<string, string> = {
  lines: "cart",
  name: "name",
  slug: "web address (slug)",
  blurb: "short description (140 characters at most)",
  category: "category",
  color: "colour",
  points_cost: "points price",
  sizes: "sizes",
  size_label: "size name",
  stock: "stock",
  expected_stock: "stock",
  active: "visible setting",
  status: "status",
  expected_status: "status",
};

const STATUS_LABELS: Record<string, string> = {
  new: "new",
  ready: "ready",
  picked_up: "picked up",
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Message for a shop function result. "ok" gets a generic success line.
 * The `never` line at the end makes TypeScript complain if a status is added to a result
 * type in types.ts but not handled here.
 */
export function shopMessage(result: ShopResult): string {
  switch (result.status) {
    case "ok":
      return "Done.";
    case "request_failed":
      return `Couldn't reach the shop: ${result.message}`;
    case "invalid_file":
      return result.message;
    case "not_authenticated":
      return "Please sign in first.";
    case "forbidden":
      return "You don't have permission to do that.";
    case "invalid":
      return `Please check the ${FIELD_LABELS[result.field] ?? result.field}.`;
    case "not_found":
      return "That no longer exists. Refresh and try again.";
    case "member_not_found":
      return "We couldn't find your member profile.";
    case "unavailable":
      return "An item in your cart isn't available any more.";
    case "price_changed":
      return `An item's price just changed to ${plural(result.unit_cost, "point")}. Please check your cart and try again.`;
    case "out_of_stock":
      return result.stock > 0
        ? `Only ${result.stock} left of an item in your cart.`
        : "An item in your cart just sold out.";
    case "insufficient_points":
      return `Not enough points: this order costs ${plural(result.total, "point")} and you have ${plural(result.points ?? 0, "point")}.`;
    case "status_changed":
      return `Someone else already moved this order to ${STATUS_LABELS[result.order_status] ?? result.order_status}. The list has been refreshed.`;
    case "slug_taken":
      return "Another item already uses that web address (slug).";
    case "archived":
      return "Archived items can't be shown in the store.";
    case "no_category":
      return "Choose a category before showing this item.";
    case "no_sizes":
      return "Add at least one size before showing this item.";
    case "duplicate_size":
      return "This item already has a size with that name.";
    case "stock_changed":
      return `The stock changed while you were editing (now ${result.stock}). Refresh and try again.`;
    default: {
      const unhandled: never = result;
      return `Unexpected reply: ${JSON.stringify(unhandled)}`;
    }
  }
}
