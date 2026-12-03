import { useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";

import { twMerge } from "src/Utils/cn";

import PlaceholderQR from "../Components/PlaceholderQR";
import { btnPrimary, Pts, StoreShell, Thumb } from "../Components/StoreUI";
import {
  itemBySlug,
  ORDER_COLUMNS,
  orderSummary,
  orderTotal,
  SAMPLE_ORDERS,
  type OrderStatus,
  type ShopOrder,
} from "../Data/shop";
import AdminHeader, { Drawer, SearchBox } from "./AdminHeader";

// Sample orders, moved around in local state only. Orders can't be cancelled, so there is
// no cancel column or action.

const TILTS = [-0.6, 0.5, -0.3, 0.7, -0.5, 0.3];

const QrGlyph = () => (
  <svg aria-hidden viewBox="0 0 16 16" className="size-4 text-[#333338]/60" fill="currentColor">
    <path d="M2 2h5v5H2zM3.3 3.3v2.4h2.4V3.3zM9 2h5v5H9zm1.3 1.3v2.4h2.4V3.3zM2 9h5v5H2zm1.3 1.3v2.4h2.4v-2.4zM9 9h2v2H9zm3 0h2v2h-2zm-3 3h2v2H9zm3 0h2v2h-2z" />
  </svg>
);

const ScanIcon = () => (
  <svg
    aria-hidden
    viewBox="0 0 20 20"
    className="size-5"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
  >
    <path d="M3 7V4a1 1 0 0 1 1-1h3M13 3h3a1 1 0 0 1 1 1v3M17 13v3a1 1 0 0 1-1 1h-3M7 17H4a1 1 0 0 1-1-1v-3M3 10h14" />
  </svg>
);

const Ticket = ({
  order,
  index,
  dragging,
  onDragStart,
  onDragEnd,
  onOpen,
}: {
  order: ShopOrder;
  index: number;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onOpen: () => void;
}) => (
  <article
    draggable
    onDragStart={e => {
      e.dataTransfer.effectAllowed = "move";
      onDragStart();
    }}
    onDragEnd={onDragEnd}
    onClick={onOpen}
    onKeyDown={e => e.key === "Enter" && onOpen()}
    tabIndex={0}
    aria-label={`Order ${order.id} for ${order.member}`}
    className={twMerge(
      "cursor-grab bg-[#F7F4EC] px-4 py-3 text-[#333338] shadow-[0_6px_16px_rgba(0,0,0,0.3)] transition-opacity active:cursor-grabbing",
      dragging && "opacity-30"
    )}
    style={{ rotate: `${TILTS[index % TILTS.length]}deg` }}
  >
    <div className="flex items-center justify-between border-b border-dashed border-[#333338]/30 pb-2">
      <span className="flex items-center gap-2 text-[0.95rem] font-semibold">
        <span aria-hidden className="text-[#333338]/40">
          ⠿
        </span>
        #{order.id}
      </span>
      <QrGlyph />
    </div>
    <p className="m-0 mt-2.5 flex items-center gap-2 text-[0.95rem]">
      <span aria-hidden className="size-5 rounded-full bg-[#b6e4ea]" />
      {order.member}
    </p>
    <p className="m-0 mt-1.5 text-sm text-[#333338]/70">{orderSummary(order)}</p>
    <div className="mt-1.5 flex items-baseline justify-between">
      <Pts n={orderTotal(order)} className="text-[#d76a1f]" />
      <span className="text-xs text-[#333338]/60">{order.placed}</span>
    </div>
  </article>
);

const OrdersBoard = () => {
  const [orders, setOrders] = useState<ShopOrder[]>(SAMPLE_ORDERS);
  const [query, setQuery] = useState("");
  const [range, setRange] = useState("quarter");
  const [overColumn, setOverColumn] = useState<OrderStatus | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const dragRef = useRef<string | null>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(o => o.id.toLowerCase().includes(q) || o.member.toLowerCase().includes(q));
  }, [orders, query]);

  const waiting = orders.filter(o => o.status === "ready").length;
  const open = orders.find(o => o.id === openId) ?? null;

  const move = (id: string, status: OrderStatus) => {
    const order = orders.find(o => o.id === id);
    if (!order || order.status === status) return;
    setOrders(list => list.map(o => (o.id === id ? { ...o, status } : o)));
    const label = ORDER_COLUMNS.find(c => c.key === status)?.label;
    toast.success(`#${id} moved to ${label}`);
  };

  return (
    <StoreShell showBar={false}>
      <AdminHeader
        tab="orders"
        note={`${waiting} waiting for pickup`}
        actions={
          <>
            <SearchBox value={query} onChange={setQuery} placeholder="Search by name or order #" />
            <select
              value={range}
              onChange={e => setRange(e.target.value)}
              aria-label="Date range"
              className="cursor-pointer rounded-md border border-white/20 bg-[#1f252a] px-3 py-2 text-sm text-white/85"
            >
              <option value="quarter">This quarter</option>
              <option value="week">This week</option>
              <option value="all">All time</option>
            </select>
            <button
              type="button"
              onClick={() =>
                toast("Scanning comes with the backend. Codes are placeholders for now.")
              }
              className={twMerge(btnPrimary, "ml-auto")}
            >
              <ScanIcon /> Scan order QR
            </button>
          </>
        }
      />

      <div className="mt-8 grid gap-6 md:grid-cols-3">
        {ORDER_COLUMNS.map(col => {
          const cards = visible.filter(o => o.status === col.key);
          return (
            <section
              key={col.key}
              aria-label={col.label}
              onDragOver={e => {
                e.preventDefault();
                setOverColumn(col.key);
              }}
              onDragLeave={() => setOverColumn(c => (c === col.key ? null : c))}
              onDrop={e => {
                e.preventDefault();
                setOverColumn(null);
                if (dragRef.current) move(dragRef.current, col.key);
                dragRef.current = null;
                setDraggingId(null);
              }}
              className="flex min-h-64 flex-col"
            >
              <h2 className="m-0 flex items-center gap-2 border-b border-white/20 pb-3 font-body text-[0.95rem] font-semibold text-white">
                <span className="size-2 rounded-full" style={{ background: col.dot }} />
                {col.label}
                <span className="font-normal text-white/45">{cards.length}</span>
              </h2>
              <div
                className={twMerge(
                  "mt-3 flex flex-1 flex-col gap-4 rounded-md border border-dashed border-transparent p-1 transition-colors",
                  overColumn === col.key && "border-[#5ccf8a]/70 bg-[#5ccf8a]/5"
                )}
              >
                {cards.map((order, i) => (
                  <Ticket
                    key={order.id}
                    order={order}
                    index={i + ORDER_COLUMNS.indexOf(col)}
                    dragging={draggingId === order.id}
                    onDragStart={() => {
                      dragRef.current = order.id;
                      setDraggingId(order.id);
                    }}
                    onDragEnd={() => {
                      setDraggingId(null);
                      setOverColumn(null);
                    }}
                    onOpen={() => setOpenId(order.id)}
                  />
                ))}
                {cards.length === 0 && (
                  <p className="m-0 py-8 text-center text-sm text-white/40">Drop an order here</p>
                )}
              </div>
            </section>
          );
        })}
      </div>

      <p className="mt-12 text-sm text-white/55">
        Drag a card to change its status. Moving it to Picked up marks the order complete. Orders
        can't be cancelled.
      </p>

      {open && (
        <Drawer
          title={`Order #${open.id}`}
          onClose={() => setOpenId(null)}
          footer={
            open.status !== "picked_up" ? (
              <button
                type="button"
                className={twMerge(btnPrimary, "w-full")}
                onClick={() => {
                  move(open.id, open.status === "new" ? "ready" : "picked_up");
                  setOpenId(null);
                }}
              >
                {open.status === "new" ? "Mark ready for pickup" : "Mark picked up"}
              </button>
            ) : (
              <p className="m-0 text-center text-sm text-white/55">
                Picked up. Nothing left to do.
              </p>
            )
          }
        >
          <div className="flex items-center gap-3">
            <span aria-hidden className="size-9 rounded-full bg-[#b6e4ea]" />
            <div>
              <p className="m-0 font-semibold text-white">{open.member}</p>
              <p className="m-0 text-xs text-white/55">{open.email}</p>
            </div>
          </div>
          <p className="mt-4 text-xs text-white/55">
            Placed {open.placed} · {ORDER_COLUMNS.find(c => c.key === open.status)?.label}
          </p>

          <ul className="m-0 mt-5 flex list-none flex-col gap-3 border-t border-white/10 p-0 pt-5">
            {open.items.map(line => {
              const item = itemBySlug(line.slug);
              if (!item) return null;
              return (
                <li key={`${line.slug}-${line.size}`} className="flex items-center gap-3">
                  <Thumb item={item} className="size-12" />
                  <div className="flex-1">
                    <p className="m-0 text-sm font-semibold text-white">{item.name}</p>
                    <p className="m-0 text-xs text-white/55">
                      {item.color} · {line.size} · Qty {line.qty}
                    </p>
                  </div>
                  <Pts n={item.points_cost * line.qty} className="text-sm text-white" />
                </li>
              );
            })}
          </ul>
          <div className="mt-4 flex justify-between border-t border-white/10 pt-4 text-sm text-white">
            <span>Total</span>
            <Pts n={orderTotal(open)} />
          </div>

          <div className="mt-6 flex items-center gap-4 rounded-md bg-white/5 p-4">
            <PlaceholderQR seed={open.id} className="size-24 shrink-0" />
            <p className="m-0 text-xs leading-relaxed text-white/65">
              Scan the member's code at pickup to find this order.
              <br />
              <span className="text-white/40">Placeholder, not a real code</span>
            </p>
          </div>
        </Drawer>
      )}
    </StoreShell>
  );
};

export default OrdersBoard;
