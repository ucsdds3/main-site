// One function per shop database function. All shop writes go through these; the shop
// tables cannot be written directly from the browser.
//
// Each returns the function's {"status": ...} result. They never throw: a failed request
// comes back as {status: "request_failed", message}. Use shopMessage() (messages.ts) to
// turn any non-"ok" result into text for a toast.

import { supabase } from "src/Utils/supabase";

import { normalizePickupCode } from "./format";
import type {
  AddItemSizeResult,
  AdminShopOrder,
  CartLineInput,
  CreateItemResult,
  ImageUploadResult,
  ItemDraft,
  NotifyKind,
  PlaceOrderResult,
  RequestFailed,
  SetItemActiveResult,
  SetItemPriceResult,
  SetOrderStatusResult,
  SetVariantStockResult,
  ShopOrder,
  ShopOrderStatus,
  UpdateItemResult,
} from "./types";

export const SHOP_IMAGES_BUCKET = "Shop Images";

async function callShopFunction<T extends { status: string }>(
  name: string,
  args: Record<string, unknown>
): Promise<T | RequestFailed> {
  try {
    const { data, error } = await supabase.rpc(name, args);
    // Signed-out visitors aren't allowed to call shop functions at all, so Postgres refuses
    // with "permission denied" (code 42501) before the function can say not_authenticated.
    if (error?.code === "42501") return { status: "not_authenticated" } as T;
    if (error) return { status: "request_failed", message: error.message };
    if (!data || typeof data !== "object" || typeof (data as T).status !== "string") {
      return { status: "request_failed", message: `Unexpected reply from ${name}.` };
    }
    return data as T;
  } catch (err) {
    return {
      status: "request_failed",
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

// ---------------------------------------------------------------- members

/**
 * Buy everything in the cart in one order. Each line's `unitCost` is the price the member
 * saw; if one has changed since, nothing is bought and the result is `price_changed`.
 */
export const placeOrder = (lines: CartLineInput[]) =>
  callShopFunction<PlaceOrderResult>("place_order", {
    p_lines: lines.map(line => ({
      variant_id: line.variantId,
      quantity: line.quantity,
      unit_cost: line.unitCost,
    })),
  });

// ---------------------------------------------------------------- Board + Exec

/**
 * Move an order to `status` (any direction). `expectedStatus` is the status the caller
 * believes the order has now; if someone else moved it meanwhile the result is `status_changed`.
 */
export const setOrderStatus = (
  orderId: number,
  status: ShopOrderStatus,
  expectedStatus: ShopOrderStatus
) =>
  callShopFunction<SetOrderStatusResult>("set_order_status", {
    p_order_id: orderId,
    p_status: status,
    p_expected_status: expectedStatus,
  });

// Order columns we read (named one by one, never "*"). They match ShopOrder in types.ts.
const ORDER_COLUMNS =
  "id, created_at, member_id, status, total_points, pickup_code, status_changed_at, picked_up_at, receipt_emailed_at, ready_emailed_at";

/** Select text for an order with its lines (the member's own orders). */
export const ORDER_WITH_LINES_SELECT = `${ORDER_COLUMNS}, lines:ShopOrderItems(*)`;

/**
 * Select text for Board/Exec: also the buyer's name and email. ShopOrders points at Members
 * twice (member_id and status_changed_by), so we must say which link to follow, otherwise
 * Supabase can't tell which member we mean.
 */
export const ADMIN_ORDER_SELECT = `${ORDER_WITH_LINES_SELECT}, member:Members!ShopOrders_member_id_fkey(full_name, email)`;

/** Orders come back from Supabase as loose JSON; type them and keep each order's lines in id order. */
export function toOrders<T extends ShopOrder>(rows: unknown): T[] {
  return ((rows ?? []) as T[]).map(order => ({
    ...order,
    lines: [...(order.lines ?? [])].sort((a, b) => a.id - b.id),
  }));
}

/** Look an order up by the code on its QR. Board/Exec only (others can't read other people's orders). */
export async function findOrderByPickupCode(
  code: string
): Promise<{ status: "ok"; order: AdminShopOrder } | { status: "not_found" } | RequestFailed> {
  try {
    const { data, error } = await supabase
      .from("ShopOrders")
      .select(ADMIN_ORDER_SELECT)
      .eq("pickup_code", normalizePickupCode(code))
      .limit(1)
      .maybeSingle();
    if (error) return { status: "request_failed", message: error.message };
    if (!data) return { status: "not_found" };
    return { status: "ok", order: toOrders<AdminShopOrder>([data])[0] };
  } catch (err) {
    return { status: "request_failed", message: errorMessage(err) };
  }
}

/**
 * Ask the Edge Function to email the member about an order. Never throws and nobody needs
 * to wait for it: a failed email is only logged (the order is already saved). The function
 * itself makes sure each email is sent only once.
 */
export async function notifyShopOrder(orderId: number, kind: NotifyKind): Promise<void> {
  try {
    const { error } = await supabase.functions.invoke("notify-shop-order", {
      body: { order_id: orderId, kind },
    });
    if (error) console.error(`Shop email (${kind}) for order ${orderId} failed:`, error);
  } catch (err) {
    console.error(`Shop email (${kind}) for order ${orderId} failed:`, err);
  }
}

// ---------------------------------------------------------------- Exec only

// Shared by create_item and update_item: the draft's fields as database parameters.
const detailArgs = (draft: ItemDraft) => ({
  p_name: draft.name,
  p_slug: draft.slug,
  p_description: draft.description,
  p_blurb: draft.blurb,
  p_category: draft.category,
  p_color: draft.color,
  p_image_path: draft.image_path,
  p_sort_order: draft.sort_order,
});

/**
 * Create an item with its sizes. It always starts hidden: draft.active and any
 * variant_id on the sizes are ignored here (use setItemActive afterwards).
 */
export const createItem = (draft: ItemDraft) =>
  callShopFunction<CreateItemResult>("create_item", {
    ...detailArgs(draft),
    p_points_cost: draft.points_cost,
    p_sizes: draft.sizes.map(size => ({ size_label: size.size_label, stock: size.stock })),
  });

/** Replace the item's details (not price, active or stock). Send every field. */
export const updateItem = (itemId: number, draft: ItemDraft) =>
  callShopFunction<UpdateItemResult>("update_item", {
    p_item_id: itemId,
    ...detailArgs(draft),
  });

export const setItemPrice = (itemId: number, pointsCost: number) =>
  callShopFunction<SetItemPriceResult>("set_item_price", {
    p_item_id: itemId,
    p_points_cost: pointsCost,
  });

/** Show (true) or hide (false) an item in the store. */
export const setItemActive = (itemId: number, active: boolean) =>
  callShopFunction<SetItemActiveResult>("set_item_active", { p_item_id: itemId, p_active: active });

export const addItemSize = (itemId: number, label: string, stock: number) =>
  callShopFunction<AddItemSizeResult>("add_item_size", {
    p_item_id: itemId,
    p_size_label: label,
    p_stock: stock,
  });

/**
 * Set a size's stock. `expectedStock` is the stock the admin form was showing; if checkouts
 * used some since, nothing changes and the result is `stock_changed` with the real number.
 */
export const setVariantStock = (variantId: number, stock: number, expectedStock: number) =>
  callShopFunction<SetVariantStockResult>("set_variant_stock", {
    p_variant_id: variantId,
    p_stock: stock,
    p_expected_stock: expectedStock,
  });

// ---------------------------------------------------------------- images

// Same limits as the "Shop Images" bucket; checked here first so the admin gets a clear message.
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_EXTENSIONS: Record<string, string> = {
  "image/webp": "webp",
  "image/png": "png",
  "image/jpeg": "jpg",
};

/**
 * Upload a picture to the "Shop Images" bucket and return its path. The caller saves the
 * path as the item's image_path via createItem / updateItem.
 */
export async function uploadShopImage(file: File): Promise<ImageUploadResult> {
  const ext = IMAGE_EXTENSIONS[file.type];
  if (!ext) return { status: "invalid_file", message: "Use a WebP, PNG or JPEG image." };
  if (file.size > MAX_IMAGE_BYTES) {
    return { status: "invalid_file", message: "The image is too large. The limit is 5 MB." };
  }
  try {
    // A random name means two uploads can never overwrite each other. Because a file at a
    // given path never changes, browsers may keep it for a year (cacheControl, in seconds),
    // which saves Supabase egress: a new photo always gets a new path, so nobody sees an old one.
    const path = `items/${crypto.randomUUID()}.${ext}`;
    const { error } = await supabase.storage
      .from(SHOP_IMAGES_BUCKET)
      .upload(path, file, { contentType: file.type, upsert: false, cacheControl: "31536000" });
    if (error) return { status: "request_failed", message: error.message };
    return { status: "ok", path };
  } catch (err) {
    return { status: "request_failed", message: errorMessage(err) };
  }
}

/**
 * Public URL for an item picture. Prefers the uploaded `image_path`, falls back to the old
 * `image` URL, else null.
 */
export function shopImageUrl(row: {
  image_path: string | null;
  image?: string | null;
}): string | null {
  if (row.image_path) {
    const url = supabase.storage.from(SHOP_IMAGES_BUCKET).getPublicUrl(row.image_path)
      .data?.publicUrl;
    // Not a string when the Supabase env vars are missing (local dev without .env).
    return typeof url === "string" ? url : null;
  }
  return row.image ?? null;
}
