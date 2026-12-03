import { twMerge } from "src/Utils/cn";

import {
  btnPrimary,
  Chevron,
  PageTitle,
  panel,
  Pts,
  Steps,
  StoreLink,
  StoreShell,
  SummaryRow,
  Thumb,
} from "../Components/StoreUI";
import { itemBySlug, SAMPLE_BALANCE } from "../Data/shop";
import { cartCount, useCart } from "../Hooks/useCart";

export const ClockIcon = ({ className = "" }: { className?: string }) => (
  <svg aria-hidden viewBox="0 0 16 16" className={twMerge("size-4", className)} fill="none">
    <circle cx="8" cy="8" r="6.2" stroke="currentColor" strokeWidth="1.4" />
    <path d="M8 4.6V8l2.2 1.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

export const useCartTotals = () => {
  const lines = useCart(s => s.lines);
  const total = lines.reduce((sum, l) => sum + (itemBySlug(l.slug)?.points_cost ?? 0) * l.qty, 0);
  return { lines, total, count: cartCount(lines), balance: SAMPLE_BALANCE };
};

const Cart = () => {
  const { lines, total, count, balance } = useCartTotals();
  const { setQty, remove } = useCart();
  const after = balance - total;

  return (
    <StoreShell>
      <Steps current={1} />
      <div className="mt-3">
        <PageTitle>Your cart</PageTitle>
      </div>

      {lines.length === 0 ? (
        <div className="mt-10 flex flex-col items-start gap-5">
          <p className="m-0 text-white/70">Nothing in here yet.</p>
          <StoreLink to="/store" className={btnPrimary}>
            Browse the store
          </StoreLink>
        </div>
      ) : (
        <div className="mt-6 grid items-start gap-10 lg:grid-cols-[1fr_20rem] lg:gap-16">
          <div>
            <p className="m-0 flex w-fit flex-wrap items-center gap-2 rounded-md border border-[#F58134]/45 bg-[#F58134]/10 px-4 py-2.5 text-xs text-white/75">
              <ClockIcon className="text-[#F58134]" />
              <span className="font-semibold text-[#F58134]">Held for you for 9:42</span>
              After that the items go back into stock.
            </p>

            <ul className="m-0 mt-6 list-none border-t border-white/10 p-0">
              {lines.map(line => {
                const item = itemBySlug(line.slug);
                if (!item) return null;
                return (
                  <li
                    key={`${line.slug}-${line.size}`}
                    className="flex gap-5 border-b border-white/10 py-5"
                  >
                    <Thumb item={item} />
                    <div className="flex flex-1 flex-col gap-1">
                      <div className="flex items-baseline justify-between gap-4">
                        <h2 className="m-0 font-body text-lg font-semibold text-white">
                          {item.name}
                        </h2>
                        <Pts n={item.points_cost * line.qty} className="text-white" />
                      </div>
                      <p className="m-0 text-xs text-white/55">
                        {item.color} · {line.size}
                      </p>
                      <div className="mt-2 flex items-center gap-4">
                        <div className="flex items-center rounded-sm border border-white/30">
                          <button
                            type="button"
                            aria-label="One fewer"
                            onClick={() => setQty(line.slug, line.size, line.qty - 1)}
                            className="cursor-pointer px-3 py-1 text-white/80 hover:text-white"
                          >
                            −
                          </button>
                          <span className="w-6 text-center text-sm tabular-nums text-white">
                            {line.qty}
                          </span>
                          <button
                            type="button"
                            aria-label="One more"
                            onClick={() => setQty(line.slug, line.size, line.qty + 1)}
                            className="cursor-pointer px-3 py-1 text-white/80 hover:text-white"
                          >
                            +
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => remove(line.slug, line.size)}
                          className="cursor-pointer text-xs text-white/60 underline underline-offset-2 hover:text-white"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            <StoreLink
              to="/store"
              className="mt-6 inline-flex items-center gap-1 text-sm text-white/80 hover:text-white"
            >
              Keep shopping <Chevron />
            </StoreLink>
          </div>

          <aside className={twMerge(panel, "flex flex-col gap-3 p-5")}>
            <h2 className="m-0 font-body text-lg font-semibold text-white">Summary</h2>
            <SummaryRow label={`Items (${count})`} value={total} />
            <SummaryRow label="Your balance" value={balance} />
            <div className="border-t border-white/10 pt-3">
              <SummaryRow label="Left after order" value={after} strong />
            </div>
            {after < 0 ? (
              <p className="m-0 text-xs text-[#ff8a7a]">
                You're {Math.abs(after).toLocaleString()} pts short. Remove something to continue.
              </p>
            ) : (
              <StoreLink to="/store/checkout" className={twMerge(btnPrimary, "w-full py-3")}>
                Continue to checkout
              </StoreLink>
            )}
            <p className="m-0 text-xs text-white/45">
              Points are only taken when you place the order.
            </p>
          </aside>
        </div>
      )}
    </StoreShell>
  );
};

export default Cart;
