// notify-shop-order: emails a member about their points-shop order.
//
//   kind "receipt" - right after checkout (caller: the buyer, or Board/Exec)
//   kind "ready"   - after Board marks the order ready for pickup (caller: Board/Exec)
//
// An order can have several lines (items and sizes). The email lists every line, the
// total points and the order's pickup code, and links to the member's orders page where
// they can show the pickup QR code.
//
// The app calls this after the matching database function returned "ok" (see
// notifyShopOrder in src/Sites/Members/Utils/shop/api.ts). Each email is sent at most once:
// the order's *_emailed_at column is claimed before sending and released again if sending
// fails. Nothing retries automatically: a released email goes out only if this function is
// called again for that order (by hand). If the function dies between claiming and sending,
// the email stays marked as sent without being sent; clear the column to allow a resend.
// A failed email never changes the order itself.
//
// Replies (JSON): {status: "sent"}, {status: "already_sent"},
// {status: "skipped", reason: "not_ready" | "no_email"}, or {error: "..."} with 400/401/
// 403/404/500/502.
//
// Deploy from main-site/ (merging does NOT deploy Edge Functions):
//   supabase functions deploy notify-shop-order
//
// Secrets (same as notify-sprint-task):
//   RESEND_API_KEY
//   RESEND_FROM_EMAIL
// Optional:
//   MEMBERS_PORTAL_URL  (default https://members.ds3atucsd.com)
//   SHOP_PICKUP_INFO    (one sentence on where/when to pick up orders; used in the ready email)

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type Kind = "receipt" | "ready";

// Which "already emailed" column each kind uses (columns on ShopOrders).
const SENT_COLUMN: Record<Kind, "receipt_emailed_at" | "ready_emailed_at"> = {
  receipt: "receipt_emailed_at",
  ready: "ready_emailed_at",
};

type OrderRow = {
  id: number;
  member_id: number;
  status: "new" | "ready" | "picked_up";
  total_points: number;
  pickup_code: string;
  member: { full_name: string | null; email: string | null } | null;
};

type LineRow = {
  item_name: string;
  item_color: string | null;
  size_label: string;
  quantity: number;
  line_points: number;
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function readSecret(name: string): string {
  const raw = Deno.env.get(name) ?? "";
  return raw.trim().replace(/^['"]|['"]$/g, "");
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function sendResendEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Same key = Resend sends it only once, even if we resend after a dropped connection. */
  idempotencyKey: string;
}): Promise<void> {
  const apiKey = readSecret("RESEND_API_KEY");
  if (!apiKey) {
    throw new Error(
      "RESEND_API_KEY is not configured on the Edge Function (Supabase → Edge Functions → Secrets)"
    );
  }
  const from = readSecret("RESEND_FROM_EMAIL") || "DS3 Shop <onboarding@resend.dev>";

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": params.idempotencyKey,
    },
    // Give up after 10 seconds so a hung request can't keep the email claimed forever.
    signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({
      from,
      to: [params.to],
      subject: params.subject,
      html: params.html,
      text: params.text,
    }),
  });
  if (!res.ok) {
    throw new Error(`Resend failed (${res.status}): ${await res.text()}`);
  }
}

function points(n: number): string {
  return `${n} point${n === 1 ? "" : "s"}`;
}

/** "DS3-0007": the id padded to 4 digits (longer ids stay as they are). */
function orderNumber(id: number): string {
  return `DS3-${String(id).padStart(4, "0")}`;
}

/** "2 × DS3 Hoodie (Black / M) - 2400 points" */
function lineText(line: LineRow): string {
  const color = line.item_color?.trim();
  const label = color ? `${color} / ${line.size_label}` : line.size_label;
  return `${line.quantity} × ${line.item_name} (${label}) - ${points(line.line_points)}`;
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      return json({ error: "Server misconfigured" }, 500);
    }

    // 1. Who is calling? (Their login token comes in the Authorization header.)
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing Authorization header" }, 401);

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: userError,
    } = await userClient.auth.getUser();
    if (userError || !user?.email) return json({ error: "Unauthorized" }, 401);

    // 2. Validate the request body.
    const body = await req.json().catch(() => null);
    const orderId = Number(body?.order_id);
    const kind = body?.kind as Kind;
    // Object.hasOwn, not `in`: `in` would also accept built-in names like "constructor".
    if (
      !Number.isInteger(orderId) ||
      orderId <= 0 ||
      typeof kind !== "string" ||
      !Object.hasOwn(SENT_COLUMN, kind)
    ) {
      return json({ error: "Invalid order_id or kind" }, 400);
    }

    // The service-role client skips row-level security, so every permission check below
    // is done by hand.
    const admin = createClient(supabaseUrl, serviceRoleKey);

    const { data: callerRows, error: callerError } = await admin
      .from("Members")
      .select("id, admin_level, deleted")
      .ilike(
        "email",
        user.email.replace(/[\\%_]/g, c => `\\${c}`)
      )
      // Same rule as the shop database functions: skip deleted members, then take the
      // lowest id if an email somehow has two rows.
      .or("deleted.is.null,deleted.eq.false")
      .order("id", { ascending: true })
      .limit(1);
    if (callerError) {
      console.error(callerError);
      return json({ error: "Failed to verify membership" }, 500);
    }
    const caller = callerRows?.[0];
    if (!caller || caller.deleted === true) return json({ error: "Not a member" }, 403);
    const isBoard = caller.admin_level === "Board" || caller.admin_level === "Executive";

    const { data: order, error: orderError } = await admin
      .from("ShopOrders")
      .select(
        "id, member_id, status, total_points, pickup_code, member:Members!ShopOrders_member_id_fkey(full_name, email)"
      )
      .eq("id", orderId)
      .maybeSingle<OrderRow>();
    if (orderError) {
      console.error(orderError);
      return json({ error: "Failed to load order" }, 500);
    }
    if (!order) return json({ error: "Order not found" }, 404);

    // 3. Is this caller allowed to trigger this email?
    const isBuyer = order.member_id === caller.id;
    if (kind === "receipt" ? !(isBuyer || isBoard) : !isBoard) {
      return json({ error: "Not allowed" }, 403);
    }

    // 4. Does the order's state match the email? (Stops a "ready" email for an order that
    // is not ready, e.g. one already picked up.)
    if (kind === "ready" && order.status !== "ready") {
      return json({ status: "skipped", reason: "not_ready" });
    }

    const to = order.member?.email?.trim().toLowerCase();
    if (!to || !to.includes("@")) {
      return json({ status: "skipped", reason: "no_email" });
    }

    const { data: lines, error: linesError } = await admin
      .from("ShopOrderItems")
      .select("item_name, item_color, size_label, quantity, line_points")
      .eq("order_id", orderId)
      .order("id", { ascending: true })
      .returns<LineRow[]>();
    if (linesError) {
      console.error(linesError);
      return json({ error: "Failed to load order lines" }, 500);
    }

    // 5. Claim the email: set the timestamp only if it is still empty (and, for "ready",
    // the order is still ready). If two requests race, only one gets the row back, so the
    // member never gets the same email twice.
    const column = SENT_COLUMN[kind];
    let claim = admin
      .from("ShopOrders")
      .update({ [column]: new Date().toISOString() })
      .eq("id", orderId)
      .is(column, null);
    if (kind === "ready") claim = claim.eq("status", "ready");
    const { data: claimed, error: claimError } = await claim.select("id");
    if (claimError) {
      console.error(claimError);
      return json({ error: "Failed to record email" }, 500);
    }
    if (!claimed || claimed.length === 0) {
      // Either someone already sent it, or (ready) the status moved on since we looked.
      if (kind === "ready") {
        const { data: now } = await admin
          .from("ShopOrders")
          .select("status")
          .eq("id", orderId)
          .maybeSingle<{ status: string }>();
        if (now && now.status !== "ready") {
          return json({ status: "skipped", reason: "not_ready" });
        }
      }
      return json({ status: "already_sent" });
    }

    // 6. Build and send. On failure, release the claim so calling this again can send it.
    const portal = readSecret("MEMBERS_PORTAL_URL") || "https://members.ds3atucsd.com";
    const ordersUrl = `${portal.replace(/\/$/, "")}/store/orders`;
    const name = order.member?.full_name?.trim() || "there";
    const number = orderNumber(order.id);
    const pickupInfo = readSecret("SHOP_PICKUP_INFO");

    const intro =
      kind === "receipt"
        ? "Thanks for your order! Here is your receipt."
        : "Good news: your order is ready for pickup.";
    const subject =
      kind === "receipt"
        ? `[DS3 Shop] Order received: ${number}`
        : `[DS3 Shop] Ready for pickup: ${number}`;
    const lineTexts = (lines ?? []).map(lineText);
    const totalText = `Total: ${points(order.total_points)}`;
    const extra = kind === "ready" && pickupInfo ? pickupInfo : "";

    const text = [
      `Hi ${name},`,
      "",
      intro,
      "",
      `Order ${number}`,
      ...lineTexts.map(l => `- ${l}`),
      totalText,
      "",
      `Pickup code: ${order.pickup_code}`,
      ...(extra ? ["", extra] : []),
      "",
      `Show your pickup QR code here: ${ordersUrl}`,
      "",
      "— DS3 Members Portal",
    ].join("\n");

    const html = `<p>Hi ${escapeHtml(name)},</p>
<p>${escapeHtml(intro)}</p>
<p><strong>Order ${escapeHtml(number)}</strong></p>
<ul>${lineTexts.map(l => `<li>${escapeHtml(l)}</li>`).join("")}</ul>
<p><strong>${escapeHtml(totalText)}</strong></p>
<p>Pickup code:</p>
<p style="font-family: 'Courier New', Courier, monospace; font-size: 28px; font-weight: bold; letter-spacing: 3px;">${escapeHtml(order.pickup_code)}</p>
${extra ? `<p>${escapeHtml(extra)}</p>` : ""}<p><a href="${escapeHtml(ordersUrl)}">Show your pickup QR code</a></p>
<p>— DS3 Members Portal</p>`;

    try {
      await sendResendEmail({
        to,
        subject,
        text,
        html,
        idempotencyKey: `shop-order-${order.id}-${kind}`,
      });
    } catch (err) {
      console.error(err);
      const { error: releaseError } = await admin
        .from("ShopOrders")
        .update({ [column]: null })
        .eq("id", orderId);
      if (releaseError) {
        console.error(`Could not release ${column} for order ${orderId}:`, releaseError);
      }
      return json({ error: "Could not send the email" }, 502);
    }

    return json({ status: "sent" });
  } catch (err) {
    console.error(err);
    return json({ error: err instanceof Error ? err.message : "Unknown error" }, 500);
  }
});
