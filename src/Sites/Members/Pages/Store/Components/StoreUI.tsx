import { useEffect } from "react";
import { motion } from "framer-motion";

import Page from "src/Shared/Page/Page";
import { useSiteHandler } from "src/Hooks/useSiteHandler";
import { twMerge } from "src/Utils/cn";

import { formatPts, SAMPLE_BALANCE, type ShopItem } from "../Data/shop";
import { cartCount, useCart } from "../Hooks/useCart";
import MerchArt from "./MerchArt";
import Sky from "./Sky";

export const ORANGE = "#F58134";
export const PAPER = "#F7F4EC";

export const btnPrimary =
  "inline-flex items-center justify-center gap-2 rounded-md bg-[#F58134] px-5 py-2.5 text-sm font-semibold text-[#1d1d22] transition-[filter,transform] hover:brightness-110 active:scale-[0.98] cursor-pointer disabled:cursor-not-allowed disabled:bg-white/8 disabled:text-white/35 disabled:hover:brightness-100";
export const btnGhost =
  "inline-flex items-center justify-center gap-2 rounded-md border border-white/25 px-5 py-2.5 text-sm font-medium text-white/90 transition-colors hover:border-white/50 hover:bg-white/5 cursor-pointer";
export const panel = "rounded-md border border-white/8 bg-[#1f252a]/90";

/** In-app link that keeps ?subdomain=members on localhost and previews. */
export const StoreLink = ({
  to,
  className,
  children,
}: {
  to: string;
  className?: string;
  children: React.ReactNode;
}) => {
  const { navigate } = useSiteHandler();
  return (
    <a
      href={to + window.location.search}
      className={className}
      onClick={e => {
        if (e.metaKey || e.ctrlKey) return;
        e.preventDefault();
        navigate({ pathname: to });
      }}
    >
      {children}
    </a>
  );
};

export const Chevron = ({ className = "" }: { className?: string }) => (
  <svg aria-hidden viewBox="0 0 16 16" className={twMerge("inline size-3.5", className)}>
    <path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" />
  </svg>
);

const CartIcon = () => (
  <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor">
    <path d="M3 4h2l2.2 10.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6.2" strokeWidth="1.6" />
    <circle cx="9" cy="19" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="17" cy="19" r="1.4" fill="currentColor" stroke="none" />
  </svg>
);

/** Balance pill + cart, shown above every shopper-facing store page. */
const StoreBar = ({ balance }: { balance: number }) => {
  const lines = useCart(s => s.lines);
  const count = cartCount(lines);
  return (
    <div className="relative z-10 flex w-full items-center justify-end gap-3 pb-2">
      <span className="rounded-md border border-white/25 px-3 py-1.5 text-sm font-semibold text-[#F58134]">
        {formatPts(balance)} <span className="text-xs font-normal text-white/50">pts</span>
      </span>
      <StoreLink
        to="/store/cart"
        className="relative rounded-md p-2 text-white/85 transition-colors hover:bg-white/5"
      >
        <CartIcon />
        <span className="sr-only">Cart, {count} items</span>
        {count > 0 && (
          // Re-keyed on count so it pops each time something is added.
          <motion.span
            key={count}
            initial={{ scale: 1.7 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 520, damping: 16 }}
            className="absolute -right-0.5 -top-0.5 grid size-4 place-items-center rounded-full bg-[#F58134] text-[0.6rem] font-bold text-[#1d1d22]"
          >
            {count}
          </motion.span>
        )}
      </StoreLink>
    </div>
  );
};

type ShellProps = {
  children: React.ReactNode;
  /** Show the balance + cart bar (shopper pages). */
  showBar?: boolean;
  balance?: number;
  className?: string;
};

export const StoreShell = ({
  children,
  showBar = true,
  balance = SAMPLE_BALANCE,
  className,
}: ShellProps) => {
  // Page scrolls inside SimpleBar, so route changes don't reset it on their own.
  useEffect(() => {
    document.querySelector(".simplebar-content-wrapper")?.scrollTo({ top: 0 });
  }, []);

  return (
    <Page>
      <div className="relative isolate w-full">
        <Sky />
        <div
          className={twMerge(
            "relative z-10 mx-auto w-full max-w-6xl px-4 pb-24 md:px-8",
            className
          )}
        >
          {showBar && <StoreBar balance={balance} />}
          {children}
        </div>
      </div>
    </Page>
  );
};

export const Pts = ({ n, className = "" }: { n: number; className?: string }) => (
  <span className={twMerge("font-semibold tabular-nums", className)}>
    {formatPts(n)} <span className="text-[0.8em] font-normal opacity-55">pts</span>
  </span>
);

/** Small product image tile used in cart, checkout, confirmation and admin rows. */
export const Thumb = ({ item, className = "" }: { item: ShopItem; className?: string }) => (
  <div
    className={twMerge(
      "grid size-20 shrink-0 place-items-center rounded-sm bg-[#3a424a]",
      className
    )}
  >
    <MerchArt kind={item.art} color={item.color} className="size-[85%]" label={item.name} />
  </div>
);

export const Steps = ({ current }: { current: 1 | 2 | 3 }) => (
  <ol className="flex items-center gap-3 text-xs text-white/50">
    {["Cart", "Review", "Done"].map((label, i) => (
      <li key={label} className="flex items-center gap-3">
        <span className={i + 1 === current ? "font-semibold text-white" : ""}>
          {i + 1} {label}
        </span>
        {i < 2 && <Chevron className="size-3 text-white/60" />}
      </li>
    ))}
  </ol>
);

export const SummaryRow = ({
  label,
  value,
  strong,
}: {
  label: string;
  value: number;
  strong?: boolean;
}) => (
  <div className="flex items-baseline justify-between gap-4">
    <span className={strong ? "text-sm font-semibold text-white" : "text-sm text-white/65"}>
      {label}
    </span>
    {strong ? (
      <span className="text-2xl font-bold text-white tabular-nums">{formatPts(value)} pts</span>
    ) : (
      <span className="text-sm text-white/85 tabular-nums">{formatPts(value)} pts</span>
    )}
  </div>
);

export const PageTitle = ({ children }: { children: React.ReactNode }) => (
  <h1 className="m-0 font-body text-[clamp(2.2rem,5vw,3.25rem)] font-semibold leading-tight tracking-tight text-white">
    {children}
  </h1>
);

/** Handwritten aside, used sparingly next to titles. */
export const Note = ({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) => (
  <span className={twMerge("font-hand text-xl font-bold text-[#F58134]", className)}>
    {children}
  </span>
);

export const Toggle = ({
  label,
  on,
  onChange,
}: {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    onClick={() => onChange(!on)}
    className="flex cursor-pointer items-center gap-2 text-xs text-white/75"
  >
    <span
      className={twMerge(
        "relative h-4 w-7 rounded-full border transition-colors",
        on ? "border-[#19B5CA] bg-[#19B5CA]" : "border-white/40 bg-transparent"
      )}
    >
      <span
        className={twMerge(
          "absolute top-1/2 size-2.5 -translate-y-1/2 rounded-full transition-[left]",
          on ? "left-[0.85rem] bg-white" : "left-0.5 bg-white/80"
        )}
      />
    </span>
    {label}
  </button>
);
