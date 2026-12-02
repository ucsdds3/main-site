import itemsJson from "./items.json";
import ordersJson from "./orders.json";
import myOrdersJson from "./myOrders.json";

// Placeholder data only. Nothing here reads or writes Supabase yet. Field names follow the Items
// shop columns (slug, points_cost, active) so wiring it to the ShopItems view later is a swap.

export type CategoryKey = "hoodies" | "tees" | "hats" | "accessories";
export type ArtKind = "hoodie" | "crewneck" | "tee" | "cap" | "beanie" | "tote" | "stickers";

export type ShopItem = {
  id: number;
  slug: string;
  name: string;
  description: string;
  blurb: string;
  points_cost: number;
  category: CategoryKey;
  art: ArtKind;
  color: string;
  stock: Record<string, number>;
  active: boolean;
};

export type OrderStatus = "new" | "ready" | "picked_up";

export type OrderLine = { slug: string; size: string; qty: number };

export type ShopOrder = {
  id: string;
  member: string;
  email: string;
  items: OrderLine[];
  status: OrderStatus;
  placed: string;
};

export const ITEMS = itemsJson as unknown as ShopItem[];
export const SAMPLE_ORDERS = ordersJson as ShopOrder[];

/** The signed-in member's own orders (order history page). */
export type MemberOrder = {
  id: string;
  placed: string;
  status: OrderStatus;
  /** Set once the order is picked up, e.g. "Oct 31". */
  pickedUp?: string;
  items: OrderLine[];
};

export const MY_ORDERS = myOrdersJson as MemberOrder[];

/** Stand-in for Members.points until the store is wired up. */
export const SAMPLE_BALANCE = 1240;

export const LOW_STOCK = 3;

export const CATEGORIES: { key: CategoryKey; label: string }[] = [
  { key: "hoodies", label: "Hoodies & Crewnecks" },
  { key: "tees", label: "Tees" },
  { key: "hats", label: "Hats" },
  { key: "accessories", label: "Accessories" },
];

/** Landing page groups hats and accessories into one row. */
export const LANDING_SECTIONS: { title: string; categories: CategoryKey[] }[] = [
  { title: "Hoodies & Crewnecks", categories: ["hoodies"] },
  { title: "Tees", categories: ["tees"] },
  { title: "Hats & Accessories", categories: ["hats", "accessories"] },
];

export const ORDER_COLUMNS: { key: OrderStatus; label: string; dot: string }[] = [
  { key: "new", label: "New", dot: "#9aa3ad" },
  { key: "ready", label: "Ready for pickup", dot: "#19B5CA" },
  { key: "picked_up", label: "Picked up", dot: "#5ccf8a" },
];

export const categoryLabel = (key: string) =>
  CATEGORIES.find(c => c.key === key)?.label ?? "All merch";

export const itemBySlug = (slug: string | undefined) => ITEMS.find(i => i.slug === slug);

export const totalStock = (item: ShopItem) =>
  Object.values(item.stock).reduce((sum, n) => sum + n, 0);

export const isSoldOut = (item: ShopItem) => totalStock(item) === 0;

export const formatPts = (n: number) => n.toLocaleString("en-US");

export const orderTotal = (order: { items: OrderLine[] }) =>
  order.items.reduce((sum, line) => sum + (itemBySlug(line.slug)?.points_cost ?? 0) * line.qty, 0);

export const orderSummary = (order: { items: OrderLine[] }) =>
  order.items
    .map(line => {
      const item = itemBySlug(line.slug);
      const size = line.size === "One size" ? "" : ` (${line.size})`;
      return `${item?.name ?? line.slug}${size}`;
    })
    .join(", ");
