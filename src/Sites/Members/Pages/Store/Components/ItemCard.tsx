import { formatPts, isSoldOut, LOW_STOCK, totalStock, type ShopItem } from "../Data/shop";
import { useAddedFlash } from "../Hooks/useAddedFlash";
import { useCart } from "../Hooks/useCart";
import MerchArt from "./MerchArt";
import { StoreLink } from "./StoreUI";

// Polaroid product card. Tilt and tape vary by position so a row looks pinned up by hand.

const TILTS = [-1.6, 1.1, -0.7, 1.5, -1.1, 0.8];
const TAPES: (null | { color: string; left: string; rotate: number })[] = [
  { color: "#F58134", left: "34%", rotate: -3 },
  null,
  null,
  { color: "#19B5CA", left: "40%", rotate: 4 },
  null,
  { color: "#F58134", left: "30%", rotate: 2 },
];

type Props = { item: ShopItem; index: number; balance: number };

const ItemCard = ({ item, index, balance }: Props) => {
  const add = useCart(s => s.add);
  const { added, flash } = useAddedFlash();
  const soldOut = isSoldOut(item);
  const left = totalStock(item);
  const short = item.points_cost - balance;
  const tape = TAPES[index % TAPES.length];
  const sizes = Object.entries(item.stock).filter(([, n]) => n > 0);

  const quickAdd = () => {
    const [size] = sizes.find(([s]) => s === "M") ?? sizes[0];
    add({ slug: item.slug, size, qty: 1 });
    flash();
  };

  return (
    <article
      className="group relative bg-[#F7F4EC] p-3 pb-4 text-[#333338] shadow-[0_10px_24px_rgba(0,0,0,0.35)] transition-transform duration-200 hover:-translate-y-1 hover:rotate-0"
      style={{ rotate: `${TILTS[index % TILTS.length]}deg` }}
    >
      {tape && (
        <span
          aria-hidden
          className="absolute -top-2.5 h-5 w-20 opacity-90"
          style={{ background: tape.color, left: tape.left, rotate: `${tape.rotate}deg` }}
        />
      )}

      <StoreLink to={`/store/item/${item.slug}`} className="block">
        <div className="relative grid aspect-[1/0.95] place-items-center bg-[#3a424a]">
          <MerchArt
            kind={item.art}
            color={item.color}
            className={`size-[88%] ${soldOut ? "opacity-45" : ""}`}
            label={item.name}
          />
          {soldOut ? (
            <span className="absolute left-2 top-2 rounded-sm bg-[#1c1e21] px-1.5 py-0.5 text-[0.65rem] font-medium text-white">
              Sold out
            </span>
          ) : (
            left <= LOW_STOCK && (
              <span className="absolute left-2 top-2 rounded-sm bg-[#F58134] px-1.5 py-0.5 text-[0.65rem] font-semibold text-[#1d1d22]">
                {left} left
              </span>
            )
          )}
        </div>
        <h3 className="m-0 mt-3 font-hand text-[1.35rem] font-bold leading-tight tracking-wide text-[#333338]">
          {item.name}
        </h3>
        <p className="m-0 mt-0.5 text-xs text-[#333338]/60">{item.blurb}</p>
      </StoreLink>

      <div className="mt-3 flex items-center justify-between gap-2">
        <span className="text-sm font-semibold tabular-nums">
          {formatPts(item.points_cost)} <span className="text-xs font-normal opacity-55">pts</span>
        </span>
        {soldOut ? (
          <span className="rounded-sm bg-[#333338]/10 px-2 py-1 text-[0.7rem] text-[#333338]/70">
            Out of stock
          </span>
        ) : short > 0 ? (
          <span className="rounded-sm bg-[#333338]/10 px-2 py-1 text-[0.7rem] text-[#333338]/70">
            Need {formatPts(short)} more
          </span>
        ) : (
          <button
            type="button"
            onClick={quickAdd}
            aria-live="polite"
            className={`cursor-pointer rounded-sm ${added ? "bg-[#19B5CA]" : "bg-[#F58134]"} px-2.5 py-1.5 text-xs font-semibold text-[#1d1d22] transition-[filter] hover:brightness-110`}
          >
            {added ? "Added" : "Add to cart"}
          </button>
        )}
      </div>
    </article>
  );
};

export default ItemCard;
