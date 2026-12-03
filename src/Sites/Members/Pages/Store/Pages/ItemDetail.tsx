import { useState } from "react";
import { useParams } from "react-router-dom";
import toast from "react-hot-toast";

import { twMerge } from "src/Utils/cn";

import MerchArt, { FILLS } from "../Components/MerchArt";
import { btnPrimary, PageTitle, Pts, StoreLink, StoreShell } from "../Components/StoreUI";
import {
  categoryLabel,
  formatPts,
  isSoldOut,
  ITEMS,
  itemBySlug,
  LOW_STOCK,
  SAMPLE_BALANCE,
} from "../Data/shop";
import { useAddedFlash } from "../Hooks/useAddedFlash";
import { useCart } from "../Hooks/useCart";

const ItemDetailBody = ({ slug }: { slug?: string }) => {
  const item = itemBySlug(slug);
  const { added, flash } = useAddedFlash();
  const add = useCart(s => s.add);
  const balance = SAMPLE_BALANCE;

  const sizes = item ? Object.entries(item.stock) : [];
  const firstInStock = sizes.find(([s, n]) => n > 0 && s === "M") ?? sizes.find(([, n]) => n > 0);
  const [size, setSize] = useState(firstInStock?.[0] ?? "");
  const [qty, setQty] = useState(1);

  if (!item) {
    return (
      <StoreShell>
        <PageTitle>Item not found</PageTitle>
        <p className="text-white/65">
          It may have sold out or been taken down.{" "}
          <StoreLink to="/store" className="obs-link">
            Back to the store
          </StoreLink>
        </p>
      </StoreShell>
    );
  }

  const variants = ITEMS.filter(i => i.name === item.name || i.art === item.art).slice(0, 3);
  const leftInSize = item.stock[size] ?? 0;
  const soldOutSizes = sizes.filter(([, n]) => n === 0).map(([s]) => s);
  const total = item.points_cost * qty;
  const after = balance - total;
  const oneSize = sizes.length === 1 && sizes[0][0] === "One size";

  const addToCart = () => {
    // Stay on the page; the button and the cart badge show it worked.
    add({ slug: item.slug, size, qty });
    flash();
  };

  return (
    <StoreShell>
      <nav className="mt-2 flex items-center gap-2 text-xs text-white/55">
        <StoreLink to="/store" className="hover:text-white">
          Store
        </StoreLink>
        <span>/</span>
        <StoreLink to={`/store/category/${item.category}`} className="hover:text-white">
          {categoryLabel(item.category)}
        </StoreLink>
        <span>/</span>
        <span className="text-white">{item.name}</span>
      </nav>

      <div className="mt-5 grid gap-10 md:grid-cols-[1.1fr_1fr] md:gap-14">
        <div>
          <div className="grid aspect-square place-items-center bg-[#3a424a]">
            <MerchArt
              kind={item.art}
              color={item.color}
              className="size-[86%]"
              label={`${item.color} ${item.name}`}
            />
          </div>
          <div className="mt-3 flex gap-3">
            {variants.map(v => (
              <StoreLink
                key={v.id}
                to={`/store/item/${v.slug}`}
                className={twMerge(
                  "grid size-20 place-items-center bg-[#3a424a] outline-offset-0",
                  v.slug === item.slug
                    ? "outline-2 outline-[#F58134]"
                    : "opacity-80 hover:opacity-100"
                )}
              >
                <MerchArt kind={v.art} color={v.color} className="size-[85%]" label={v.color} />
              </StoreLink>
            ))}
          </div>
        </div>

        <div className="flex flex-col">
          <PageTitle>{item.name}</PageTitle>
          <Pts n={item.points_cost} className="mt-2 text-2xl text-white" />
          <p className="mt-5 max-w-md text-[0.95rem] leading-relaxed text-white/75">
            {item.description}
          </p>

          <p className="mb-2 mt-6 text-sm font-semibold text-white">Color</p>
          <p className="m-0 flex items-center gap-2 text-sm text-white/75">
            <span
              aria-hidden
              className="size-6 rounded-full border-2 border-[#F58134] ring-2 ring-[#171c20] ring-inset"
              style={{ background: FILLS[item.color] }}
            />
            {item.color}
          </p>

          {!oneSize && (
            <>
              <div className="mb-2 mt-6 flex items-baseline justify-between">
                <p className="m-0 text-sm font-semibold text-white">Size</p>
                <button
                  type="button"
                  onClick={() => toast("Size guide coming soon.")}
                  className="cursor-pointer text-xs text-white/60 underline underline-offset-2"
                >
                  Size guide
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {sizes.map(([s, n]) => (
                  <button
                    key={s}
                    type="button"
                    disabled={n === 0}
                    onClick={() => setSize(s)}
                    aria-pressed={size === s}
                    className={twMerge(
                      "min-w-12 cursor-pointer rounded-sm border px-3 py-2.5 text-sm transition-colors",
                      size === s
                        ? "border-white bg-white font-semibold text-[#1d1d22]"
                        : "border-white/30 text-white/85 hover:border-white/60",
                      n === 0 && "cursor-not-allowed border-white/10 text-white/30 line-through"
                    )}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-white/50">
                {leftInSize <= LOW_STOCK ? `Only ${leftInSize}` : leftInSize} left in {size}
                {soldOutSizes.length > 0 && ` · ${soldOutSizes.join(", ")} sold out`}
              </p>
            </>
          )}

          <p className="mb-2 mt-6 text-sm font-semibold text-white">Quantity</p>
          <div className="flex w-fit items-center rounded-sm border border-white/30">
            <button
              type="button"
              aria-label="One fewer"
              onClick={() => setQty(q => Math.max(1, q - 1))}
              className="cursor-pointer px-4 py-2 text-white/80 hover:text-white"
            >
              −
            </button>
            <span className="w-8 text-center text-sm tabular-nums text-white">{qty}</span>
            <button
              type="button"
              aria-label="One more"
              onClick={() => setQty(q => Math.min(leftInSize || 1, q + 1))}
              className="cursor-pointer px-4 py-2 text-white/80 hover:text-white"
            >
              +
            </button>
          </div>

          <button
            type="button"
            onClick={addToCart}
            disabled={isSoldOut(item) || after < 0 || leftInSize === 0}
            className={twMerge(
              btnPrimary,
              "mt-7 w-full py-3.5 text-base",
              added && "bg-[#19B5CA] hover:brightness-100"
            )}
          >
            {isSoldOut(item) ? (
              "Sold out"
            ) : added ? (
              <>
                <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="none">
                  <path
                    d="M3 8.5l3.2 3L13 4.5"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                Added to cart
              </>
            ) : (
              "Add to cart"
            )}
          </button>
          <p className="mt-2 text-sm text-white/70">
            {after >= 0 ? (
              <>You'll have {formatPts(after)} pts left after this.</>
            ) : (
              <>
                You need {formatPts(-after)} more pts for this.{" "}
                <StoreLink to="/events" className="obs-link">
                  Find events
                </StoreLink>
              </>
            )}
          </p>

          <div className="mt-6 border-t border-white/10 pt-5 text-xs leading-relaxed text-white/50">
            <p className="m-0">Items in your cart are held for 10 minutes.</p>
            <p className="m-0">You'll get an email confirmation when you order.</p>
          </div>
        </div>
      </div>
    </StoreShell>
  );
};

// Keyed by slug so size and quantity reset when switching between colors.
const ItemDetail = () => {
  const { slug } = useParams<{ slug: string }>();
  return <ItemDetailBody key={slug} slug={slug} />;
};

export default ItemDetail;
