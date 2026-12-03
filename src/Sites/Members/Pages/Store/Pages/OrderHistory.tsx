import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";

import { twMerge } from "src/Utils/cn";

import PlaceholderQR from "../Components/PlaceholderQR";
import { Note, PageTitle, Pts, StoreShell, Thumb } from "../Components/StoreUI";
import {
  formatPts,
  itemBySlug,
  MY_ORDERS,
  orderSummary,
  orderTotal,
  SAMPLE_BALANCE,
  type MemberOrder,
} from "../Data/shop";
import { useCart } from "../Hooks/useCart";

// The member's own orders, styled like Shop Admin's Products & stock table but read-only.
// Placeholder data; QR codes are placeholders that encode nothing.

type Tab = "all" | "waiting" | "picked_up";

const TABS: [Tab, string][] = [
  ["all", "All orders"],
  ["waiting", "Waiting for pickup"],
  ["picked_up", "Picked up"],
];

const TILTS = [-2.5, 2, -1.5, 2.5];

const statusLabel = (o: MemberOrder) =>
  o.status === "new"
    ? "Placed"
    : o.status === "ready"
      ? "Ready for pickup"
      : `Picked up${o.pickedUp ? ` ${o.pickedUp}` : ""}`;

const statusTone = (o: MemberOrder) =>
  o.status === "ready"
    ? "bg-[#19B5CA]/15 text-[#19B5CA]"
    : o.status === "picked_up"
      ? "bg-[#5ccf8a]/12 text-[#5ccf8a]"
      : "bg-white/8 text-white/75";

const lineLabel = (slug: string, size: string) => {
  const item = itemBySlug(slug);
  if (!item) return slug;
  return [item.name, item.color === "Mixed" ? null : item.color, size === "One size" ? null : size]
    .filter(Boolean)
    .join(" · ");
};

/** Paper-framed product thumbnail, tilted like the admin table. */
const PaperThumb = ({ slug, tilt }: { slug: string; tilt: number }) => {
  const item = itemBySlug(slug);
  if (!item) return null;
  return (
    <div
      className="bg-[#F7F4EC] p-1 pb-2 shadow-[0_4px_10px_rgba(0,0,0,0.35)]"
      style={{ rotate: `${tilt}deg` }}
    >
      <Thumb item={item} className="size-12 rounded-none" />
    </div>
  );
};

const QrCard = ({ order, onClose }: { order: MemberOrder; onClose: () => void }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Portal out of the page's scroll container so it sits above the fixed navbar.
  return createPortal(
    <div
      className="fixed inset-0 z-[1000] flex flex-col items-center justify-center gap-6 bg-black/60 px-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Pickup QR for order ${order.id}`}
    >
      <div
        className="relative w-full max-w-[26rem] bg-[#F7F4EC] px-8 pb-6 pt-8 text-[#333338] shadow-[0_18px_40px_rgba(0,0,0,0.45)]"
        onClick={e => e.stopPropagation()}
      >
        <span
          aria-hidden
          className="absolute -top-3 left-1/2 h-6 w-24 -translate-x-1/2 -rotate-3 bg-[#19B5CA]/85"
        />
        <div className="flex items-start justify-between gap-4">
          <h2 className="m-0 font-hand text-2xl font-bold tracking-wide text-[#333338]">
            Order #{order.id}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="cursor-pointer rounded-sm p-1 text-[#333338]/70 hover:text-[#333338]"
          >
            <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="none">
              <path d="M2 2l12 12M14 2L2 14" stroke="currentColor" strokeWidth="1.8" />
            </svg>
          </button>
        </div>
        <span
          className={twMerge(
            "mt-2 inline-block rounded-sm px-2 py-1 text-xs font-semibold",
            order.status === "ready"
              ? "bg-[#19B5CA]/18 text-[#0d7886]"
              : "bg-[#333338]/8 text-[#333338]/75"
          )}
        >
          {statusLabel(order)}
        </span>

        <PlaceholderQR seed={order.id} className="mx-auto mt-5 block size-64 max-w-full" />

        <p className="m-0 mt-6 font-semibold">Show this at the pickup table.</p>
        <ul className="m-0 mt-2 list-none p-0 text-sm text-[#333338]/75">
          {order.items.map(l => (
            <li key={`${l.slug}-${l.size}`}>{lineLabel(l.slug, l.size)}</li>
          ))}
        </ul>
        <div className="mt-4 border-t border-[#333338]/15 pt-3 text-xs text-[#333338]/65">
          {formatPts(orderTotal(order))} pts · Placed {order.placed}
          <p className="m-0 mt-1 text-[0.7rem] text-[#333338]/50">Placeholder, not a real code</p>
        </div>
      </div>
      <p className="m-0 -rotate-3 font-hand text-2xl font-bold text-[#F58134]">
        tap anywhere to close
      </p>
    </div>,
    document.body
  );
};

const OrderHistory = () => {
  const lastOrder = useCart(s => s.lastOrder);
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const [range, setRange] = useState("year");
  const [openId, setOpenId] = useState<string | null>(null);

  // An order placed this session shows up first, as "Placed".
  const orders = useMemo<MemberOrder[]>(() => {
    const fresh: MemberOrder[] = lastOrder
      ? [{ id: lastOrder.id, placed: lastOrder.placedAt, status: "new", items: lastOrder.lines }]
      : [];
    return [...fresh, ...MY_ORDERS.filter(o => o.id !== lastOrder?.id)];
  }, [lastOrder]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders
      .filter(o =>
        tab === "all" ? true : tab === "waiting" ? o.status !== "picked_up" : o.status === tab
      )
      .filter(
        o => !q || o.id.toLowerCase().includes(q) || orderSummary(o).toLowerCase().includes(q)
      );
  }, [orders, tab, query]);

  const ready = orders.filter(o => o.status === "ready").length;
  const spent = orders.reduce((sum, o) => sum + orderTotal(o), 0);
  const open = orders.find(o => o.id === openId) ?? null;

  return (
    <StoreShell showBar={false}>
      <header className="mt-6">
        <div className="flex flex-wrap items-center gap-x-12 gap-y-2">
          <PageTitle>Order history</PageTitle>
          {ready > 0 && <Note className="-rotate-2">{ready} ready for pickup</Note>}
        </div>
        <div
          role="tablist"
          aria-label="Filter orders"
          className="mt-4 flex gap-7 border-b border-white/10"
        >
          {TABS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={twMerge(
                "-mb-px cursor-pointer border-b-2 pb-2 text-[0.95rem] transition-colors",
                tab === key
                  ? "border-[#F58134] text-white"
                  : "border-transparent text-white/55 hover:text-white/85"
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <label className="flex w-full max-w-xs items-center gap-2 rounded-md border border-white/20 px-3 py-2 focus-within:border-white/50">
            <svg aria-hidden viewBox="0 0 16 16" className="size-4 text-white/60" fill="none">
              <circle cx="7" cy="7" r="4.6" stroke="currentColor" strokeWidth="1.5" />
              <path
                d="M10.5 10.5 14 14"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
            <span className="sr-only">Search by order number or item</span>
            <input
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search by order # or item"
              className="w-full bg-transparent text-sm text-white outline-none placeholder:text-white/45"
            />
          </label>
          <select
            value={range}
            onChange={e => setRange(e.target.value)}
            aria-label="Date range"
            className="cursor-pointer rounded-md border border-white/20 bg-[#1f252a] px-3 py-2 text-sm text-white/85"
          >
            <option value="year">This year</option>
            <option value="all">All time</option>
          </select>
          <p className="m-0 ml-auto text-sm text-white/70">
            Balance {formatPts(SAMPLE_BALANCE)} pts · {formatPts(spent)} pts spent
          </p>
        </div>
      </header>

      {/* Phones: one card per order so the QR is always on screen. */}
      <ul className="m-0 mt-6 flex list-none flex-col gap-4 p-0 md:hidden">
        {visible.map((order, i) => {
          const used = order.status === "picked_up";
          return (
            <li key={order.id} className="rounded-md border border-white/10 bg-[#1f252a]/80 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="m-0 font-semibold text-white">#{order.id}</p>
                  <p className="m-0 text-xs text-white/50">{order.placed}</p>
                </div>
                <span
                  className={twMerge(
                    "whitespace-nowrap rounded-sm px-2 py-1 text-xs",
                    statusTone(order)
                  )}
                >
                  {statusLabel(order)}
                </span>
              </div>
              <div className="mt-4 flex items-center gap-3">
                <div className="flex shrink-0 gap-2">
                  {order.items.map((l, k) => (
                    <PaperThumb
                      key={`${l.slug}-${l.size}`}
                      slug={l.slug}
                      tilt={TILTS[(i + k) % TILTS.length]}
                    />
                  ))}
                </div>
                <span className="text-sm text-white/80">
                  {order.items.map(l => lineLabel(l.slug, l.size)).join(", ")}
                </span>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-white/8 pt-3">
                <Pts n={orderTotal(order)} className="text-white" />
                {used ? (
                  <span className="text-sm text-white/50">QR used</span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setOpenId(order.id)}
                    className="flex cursor-pointer items-center gap-3 text-sm text-white"
                  >
                    <PlaceholderQR seed={order.id} className="size-11 shrink-0" />
                    <span className="underline underline-offset-2">Show QR</span>
                  </button>
                )}
              </div>
            </li>
          );
        })}
        {visible.length === 0 && (
          <li className="py-12 text-center text-sm text-white/55">No orders here yet.</li>
        )}
      </ul>

      <div className="mt-6 hidden overflow-x-auto md:block">
        <table className="w-full min-w-[52rem] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-white/10 text-xs text-white/55">
              <th className="py-3 font-medium">Order</th>
              <th className="py-3 font-medium">Items</th>
              <th className="py-3 font-medium">Points</th>
              <th className="py-3 font-medium">Status</th>
              <th className="py-3 font-medium">Pickup QR</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((order, i) => {
              const used = order.status === "picked_up";
              return (
                <tr key={order.id} className="border-b border-white/8">
                  <td className="py-6">
                    <p className="m-0 font-semibold text-white">#{order.id}</p>
                    <p className="m-0 text-xs text-white/50">{order.placed}</p>
                  </td>
                  <td className="py-6">
                    <div className="flex items-center gap-4">
                      <div className="flex gap-2">
                        {order.items.map((l, k) => (
                          <PaperThumb
                            key={`${l.slug}-${l.size}`}
                            slug={l.slug}
                            tilt={TILTS[(i + k) % TILTS.length]}
                          />
                        ))}
                      </div>
                      <span className="text-white/80">
                        {order.items.map(l => lineLabel(l.slug, l.size)).join(", ")}
                      </span>
                    </div>
                  </td>
                  <td className="py-6">
                    <span className="rounded-md border border-white/20 px-2.5 py-1.5 text-white">
                      <Pts n={orderTotal(order)} />
                    </span>
                  </td>
                  <td className="py-6">
                    <span
                      className={twMerge(
                        "whitespace-nowrap rounded-sm px-2 py-1 text-xs",
                        statusTone(order)
                      )}
                    >
                      {statusLabel(order)}
                    </span>
                  </td>
                  <td className="py-6">
                    <div className="flex items-center gap-5">
                      {used ? (
                        <>
                          <PlaceholderQR
                            seed={order.id}
                            className="size-[4.5rem] shrink-0 opacity-25"
                          />
                          <span className="text-white/50">Used</span>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setOpenId(order.id)}
                          className="group flex cursor-pointer items-center gap-5 text-white"
                        >
                          <PlaceholderQR
                            seed={order.id}
                            className="size-[4.5rem] shrink-0 transition-transform group-hover:-rotate-2 group-hover:scale-105"
                          />
                          <span className="underline underline-offset-2">Show QR</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {visible.length === 0 && (
          <p className="py-12 text-center text-sm text-white/55">No orders here yet.</p>
        )}
      </div>

      <p className="mt-6 text-xs text-white/50">
        Show your QR at the pickup table. Orders can't be cancelled. QR codes here are placeholders,
        not real codes.
      </p>

      {open && <QrCard order={open} onClose={() => setOpenId(null)} />}
    </StoreShell>
  );
};

export default OrderHistory;
