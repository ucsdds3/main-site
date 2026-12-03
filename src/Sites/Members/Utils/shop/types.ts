// Shapes of the points shop's data and of every database function's reply.
// The database side lives in supabase/migrations/20261201120000_shop_tables.sql and
// 20261201120100_shop_functions.sql. If a migration changes a column or a status code,
// change it here too (and in messages.ts).

export type ShopCategory = "hoodies" | "tees" | "hats" | "accessories";
export const SHOP_CATEGORIES: readonly ShopCategory[] = ["hoodies", "tees", "hats", "accessories"];

/** An order moves new -> ready -> picked_up, but admins may move it in any direction. */
export type ShopOrderStatus = "new" | "ready" | "picked_up";
export const SHOP_ORDER_STATUSES: readonly ShopOrderStatus[] = ["new", "ready", "picked_up"];

/** One size of an item (a row of ItemVariants) with its own stock. */
export type ShopSize = {
  variant_id: number;
  size_label: string;
  stock: number;
  sort_order: number;
};

/** An item on sale right now, with its sizes. This is what the store pages show. */
export type ShopCatalogItem = {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  blurb: string | null;
  category: ShopCategory | null;
  color: string | null;
  points_cost: number;
  sort_order: number;
  /** Public "Shop Images" URL made from image_path, else the old `image` URL, else null. */
  image_url: string | null;
  /** Sorted by sort_order, then variant_id. */
  sizes: ShopSize[];
};

/** An item as the admin pages see it (also includes hidden items). */
export type AdminShopItem = ShopCatalogItem & {
  active: boolean;
  deleted: boolean;
  /** Path inside the "Shop Images" bucket; this is what gets saved back to the database. */
  image_path: string | null;
};

/** One line of an order. Name, colour and size are copied at checkout, so old orders stay readable. */
export type ShopOrderLine = {
  id: number;
  order_id: number;
  item_id: number;
  variant_id: number;
  item_name: string;
  item_color: string | null;
  size_label: string;
  quantity: number;
  unit_cost: number;
  line_points: number;
};

export type ShopOrder = {
  id: number;
  created_at: string;
  member_id: number;
  status: ShopOrderStatus;
  total_points: number;
  /** 12 characters, 0-9 and A-F. Shown to the member as a QR code; Board scans it. */
  pickup_code: string;
  status_changed_at: string | null;
  picked_up_at: string | null;
  receipt_emailed_at: string | null;
  ready_emailed_at: string | null;
  lines: ShopOrderLine[];
};

/** An order plus the buyer's name and email (null if that member row can't be read). */
export type AdminShopOrder = ShopOrder & {
  member: { full_name: string | null; email: string } | null;
};

/** One cart line going into placeOrder. unitCost is the price the member saw. */
export type CartLineInput = { variantId: number; quantity: number; unitCost: number };

/** The whole admin edit form for one item. */
export type ItemDraft = {
  name: string;
  slug: string;
  description: string | null;
  blurb: string | null;
  category: ShopCategory;
  color: string | null;
  points_cost: number;
  image_path: string | null;
  sort_order: number;
  active: boolean;
  /** variant_id is missing for sizes that don't exist in the database yet. */
  sizes: { variant_id?: number; size_label: string; stock: number }[];
};

export type NotifyKind = "receipt" | "ready";

// ---------------------------------------------------------------- function results
// Every shop function returns {"status": ...}. "ok" means it worked; anything else means
// nothing was changed. `request_failed` is added by api.ts when the call itself fails
// (network error, function missing on the server, ...).

export type RequestFailed = { status: "request_failed"; message: string };
type NotAuthenticated = { status: "not_authenticated" };
type Forbidden = { status: "forbidden" };
type Invalid<F extends string> = { status: "invalid"; field: F };
type NotFound = { status: "not_found" };
type ItemField = "name" | "slug" | "blurb" | "category" | "color";

type Common = RequestFailed | NotAuthenticated;
type AdminCommon = Common | Forbidden;

export type PlaceOrderResult =
  | { status: "ok"; order_id: number; pickup_code: string; total_points: number; points: number }
  | Common
  | Invalid<"lines">
  | { status: "member_not_found" }
  | { status: "unavailable"; variant_id: number }
  | { status: "price_changed"; variant_id: number; unit_cost: number }
  | { status: "out_of_stock"; variant_id: number; stock: number }
  | { status: "insufficient_points"; points: number | null; total: number };

export type SetOrderStatusResult =
  | { status: "ok"; order_status: ShopOrderStatus }
  | AdminCommon
  | Invalid<"status" | "expected_status">
  | NotFound
  | { status: "status_changed"; order_status: ShopOrderStatus };

export type CreateItemResult =
  | {
      status: "ok";
      item_id: number;
      slug: string;
      variants: { variant_id: number; size_label: string }[];
    }
  | AdminCommon
  | Invalid<ItemField | "points_cost" | "sizes">
  | { status: "slug_taken" };

export type UpdateItemResult =
  | { status: "ok" }
  | AdminCommon
  | Invalid<ItemField>
  | NotFound
  | { status: "slug_taken" };

export type SetItemPriceResult = { status: "ok" } | AdminCommon | Invalid<"points_cost"> | NotFound;

export type SetItemActiveResult =
  | { status: "ok" }
  | AdminCommon
  | Invalid<"active">
  | NotFound
  | { status: "archived" }
  | { status: "no_category" }
  | { status: "no_sizes" };

export type AddItemSizeResult =
  | { status: "ok"; variant_id: number }
  | AdminCommon
  | Invalid<"size_label" | "stock">
  | NotFound
  | { status: "duplicate_size" };

export type SetVariantStockResult =
  | { status: "ok"; stock: number }
  | AdminCommon
  | Invalid<"stock" | "expected_stock">
  | NotFound
  | { status: "stock_changed"; stock: number };

/** Result of an image upload (not a database function, but it fails in the same ways). */
export type ImageUploadResult =
  | { status: "ok"; path: string }
  | { status: "invalid_file"; message: string }
  | RequestFailed;

/** Any reply that shopMessage() can turn into text. */
export type ShopResult =
  | PlaceOrderResult
  | SetOrderStatusResult
  | CreateItemResult
  | UpdateItemResult
  | SetItemPriceResult
  | SetItemActiveResult
  | AddItemSizeResult
  | SetVariantStockResult
  | ImageUploadResult;

/** What saveItem (useShopAdmin) hands back. `failed` says which step stopped and why. */
export type SaveItemResult =
  | { status: "ok"; itemId: number }
  | {
      status: "failed";
      step: "create" | "details" | "price" | "size" | "stock" | "active";
      result: ShopResult;
      /** null only when creating the item itself failed. */
      itemId: number | null;
    };
