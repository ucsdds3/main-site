import { useState } from "react";

import { useSiteHandler } from "src/Hooks/useSiteHandler";
import { useAuthStore } from "src/Sites/Members/Hooks/useAuthStore";
import { twMerge } from "src/Utils/cn";

import {
  btnPrimary,
  PageTitle,
  panel,
  Pts,
  Steps,
  StoreLink,
  StoreShell,
  SummaryRow,
  Thumb,
} from "../Components/StoreUI";
import { formatPts, itemBySlug } from "../Data/shop";
import { useCart } from "../Hooks/useCart";
import { ClockIcon, useCartTotals } from "./Cart";

const Checkout = () => {
  const { lines, total, count, balance } = useCartTotals();
  const placeOrder = useCart(s => s.placeOrder);
  const email = useAuthStore(s => s.user?.email) ?? "you@ucsd.edu";
  const { navigate } = useSiteHandler();
  const [placing, setPlacing] = useState(false);
  const after = balance - total;

  // Mockup only: no points are taken and no order is saved.
  const submit = () => {
    setPlacing(true);
    setTimeout(() => {
      placeOrder(total);
      navigate({ pathname: "/store/confirmation" });
    }, 900);
  };

  if (lines.length === 0) {
    return (
      <StoreShell>
        <Steps current={2} />
        <div className="mt-3">
          <PageTitle>Review and place order</PageTitle>
        </div>
        <p className="mt-6 text-white/70">
          Your cart is empty.{" "}
          <StoreLink to="/store" className="obs-link">
            Back to the store
          </StoreLink>
        </p>
      </StoreShell>
    );
  }

  return (
    <StoreShell>
      <Steps current={2} />
      <div className="mt-3">
        <PageTitle>Review and place order</PageTitle>
      </div>

      <div className="mt-8 grid items-start gap-10 lg:grid-cols-[1fr_20rem] lg:gap-16">
        <div className="max-w-xl">
          <h2 className="m-0 font-body text-lg font-semibold text-white">Items</h2>
          <ul className="m-0 mt-4 flex list-none flex-col gap-4 p-0">
            {lines.map(line => {
              const item = itemBySlug(line.slug);
              if (!item) return null;
              return (
                <li key={`${line.slug}-${line.size}`} className="flex gap-4">
                  <Thumb item={item} className="size-16" />
                  <div className="flex flex-1 items-start justify-between gap-4">
                    <div>
                      <p className="m-0 font-semibold text-white">{item.name}</p>
                      <p className="m-0 text-xs text-white/55">
                        {item.color} · {line.size} · Qty {line.qty}
                      </p>
                    </div>
                    <Pts n={item.points_cost * line.qty} className="text-white" />
                  </div>
                </li>
              );
            })}
          </ul>
          <StoreLink
            to="/store/cart"
            className="mt-3 inline-block text-xs text-white/70 underline underline-offset-2 hover:text-white"
          >
            Edit cart
          </StoreLink>

          <div className="mt-6 border-t border-white/10 pt-6">
            <h2 className="m-0 font-body text-lg font-semibold text-white">Confirmation email</h2>
            <p className="mt-1 text-sm text-white/75">{email}</p>
            <h2 className="m-0 mt-6 font-body text-lg font-semibold text-white">Pickup</h2>
            <p className="mt-1 text-sm text-white/75">
              Pickup details are in your confirmation email.
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <p className="m-0 flex items-center gap-2 text-xs font-semibold text-[#F58134]">
            <ClockIcon /> Held for 8:15
          </p>
          <aside className={twMerge(panel, "flex flex-col gap-3 p-5")}>
            <h2 className="m-0 font-body text-lg font-semibold text-white">Summary</h2>
            <SummaryRow label={`Items (${count})`} value={total} />
            <SummaryRow label="Your balance" value={balance} />
            <div className="border-t border-white/10 pt-3">
              <SummaryRow label="Left after order" value={after} strong />
            </div>
            <button
              type="button"
              onClick={submit}
              disabled={placing || after < 0}
              className={twMerge(
                btnPrimary,
                "w-full py-3",
                placing && "disabled:bg-[#c96a2a] disabled:text-white"
              )}
            >
              {placing ? (
                <>
                  <span className="size-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                  Placing order…
                </>
              ) : (
                <>Place order · {formatPts(total)} pts</>
              )}
            </button>
            <p className="m-0 text-xs text-white/45">
              We check your points and stock again before anything is charged.
            </p>
          </aside>
        </div>
      </div>
    </StoreShell>
  );
};

export default Checkout;
