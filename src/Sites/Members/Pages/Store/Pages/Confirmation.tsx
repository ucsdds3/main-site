import { useAuthStore } from "src/Sites/Members/Hooks/useAuthStore";
import { twMerge } from "src/Utils/cn";

import PlaceholderQR from "../Components/PlaceholderQR";
import { HandStar } from "../Components/Sky";
import {
  btnGhost,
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
import { itemBySlug, SAMPLE_BALANCE } from "../Data/shop";
import { useCart } from "../Hooks/useCart";

// If someone lands here without placing an order (reload, direct link), show a sample one.
const SAMPLE = {
  id: "DS3-0142",
  lines: [
    { slug: "ds3-logo-tee-black", size: "M", qty: 1 },
    { slug: "ds3-cap", size: "One size", qty: 1 },
  ],
  total: 1100,
  placedAt: "Nov 14, 2026",
};

const Confirmation = () => {
  const order = useCart(s => s.lastOrder) ?? SAMPLE;
  const email = useAuthStore(s => s.user?.email) ?? "you@ucsd.edu";
  const before = SAMPLE_BALANCE;
  const now = before - order.total;

  return (
    <StoreShell balance={now}>
      <Steps current={3} />
      <div className="mt-4 flex items-center gap-3">
        <HandStar color="#F58134" size={40} />
        <PageTitle>Order placed</PageTitle>
      </div>
      <p className="m-0 mt-3 text-white/70">
        Order #{order.id} · {order.placedAt}
      </p>
      <p className="m-0 mt-1 text-white/70">
        We sent a confirmation to {email} with pickup details.
      </p>

      <div className="mt-6 grid items-start gap-10 border-t border-white/10 pt-6 lg:grid-cols-[1fr_20rem] lg:gap-16">
        <div className="max-w-xl">
          <ul className="m-0 flex list-none flex-col gap-4 p-0">
            {order.lines.map(line => {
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
          <span className="mt-5 inline-block rounded-sm bg-[#19B5CA]/15 px-2 py-1 text-xs font-medium text-[#19B5CA]">
            Waiting for pickup
          </span>
          <div className="mt-8 flex flex-wrap gap-3">
            <StoreLink to="/store" className={btnPrimary}>
              Back to store
            </StoreLink>
            <StoreLink to="/store/orders" className={btnGhost}>
              View order history
            </StoreLink>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <aside className={twMerge(panel, "flex flex-col gap-3 p-5")}>
            <h2 className="m-0 font-body text-lg font-semibold text-white">Summary</h2>
            <SummaryRow label="Points spent" value={order.total} />
            <SummaryRow label="Balance before" value={before} />
            <div className="border-t border-white/10 pt-3">
              <SummaryRow label="Balance now" value={now} strong />
            </div>
            <p className="m-0 text-xs text-white/45">This order is saved in your order history.</p>
          </aside>
          <aside className={twMerge(panel, "flex gap-4 p-4")}>
            <PlaceholderQR seed={order.id} className="size-28 shrink-0" />
            <div>
              <p className="m-0 font-semibold text-white">Your pickup QR</p>
              <p className="m-0 mt-1 text-xs leading-relaxed text-white/65">
                Show this at pickup. It's also in your email and on your member home.
              </p>
              <p className="m-0 mt-1 text-[0.65rem] text-white/40">Placeholder, not a real code</p>
            </div>
          </aside>
        </div>
      </div>
    </StoreShell>
  );
};

export default Confirmation;
