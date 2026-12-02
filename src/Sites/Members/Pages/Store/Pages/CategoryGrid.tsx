import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";

import { useSiteHandler } from "src/Hooks/useSiteHandler";
import { twMerge } from "src/Utils/cn";

import ItemCard from "../Components/ItemCard";
import { PageTitle, StoreLink, StoreShell, Toggle } from "../Components/StoreUI";
import {
  CATEGORIES,
  categoryLabel,
  formatPts,
  isSoldOut,
  ITEMS,
  SAMPLE_BALANCE,
  type CategoryKey,
  type ShopItem,
} from "../Data/shop";

// Filtered category view: sidebar filters + 3-column polaroid grid.
// Reached from the landing chips, "Shop all merch" and "See all".

type Sort = "low" | "high" | "name";
type CategoryParam = CategoryKey | "all";

const SIZES = ["XS", "S", "M", "L", "XL"];
const LIVE = ITEMS.filter(i => i.active);
const MAX_POINTS = Math.max(...LIVE.map(i => i.points_cost));

const heading = "m-0 mb-2.5 text-sm font-semibold text-white";

const Radio = ({
  label,
  count,
  checked,
  onSelect,
}: {
  label: string;
  count: number;
  checked: boolean;
  onSelect: () => void;
}) => (
  <label className="flex cursor-pointer items-center gap-2.5 py-1 text-[0.8rem] text-white/80 hover:text-white">
    <input
      type="radio"
      name="store-category"
      checked={checked}
      onChange={onSelect}
      className="peer sr-only"
    />
    <span
      aria-hidden
      className={twMerge(
        "grid size-3.5 place-items-center rounded-full border peer-focus-visible:ring-2 peer-focus-visible:ring-[#19B5CA]",
        checked ? "border-[#F58134]" : "border-white/45"
      )}
    >
      {checked && <span className="size-1.5 rounded-full bg-[#F58134]" />}
    </span>
    <span className={checked ? "text-white" : ""}>{label}</span>
    <span className="text-[0.7rem] text-white/40">{count}</span>
  </label>
);

/** Two thumbs on one track. Native range inputs keep it keyboard accessible. */
const PointsRange = ({
  value,
  onChange,
}: {
  value: [number, number];
  onChange: (v: [number, number]) => void;
}) => {
  const [lo, hi] = value;
  const pct = (n: number) => (n / MAX_POINTS) * 100;
  const thumb =
    "pointer-events-none absolute inset-x-0 top-1/2 h-0 w-full -translate-y-1/2 appearance-none bg-transparent [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:size-3.5 [&::-moz-range-thumb]:cursor-pointer [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:bg-white";
  const box =
    "w-16 rounded-sm border border-white/25 bg-transparent px-2 py-1.5 text-center text-xs tabular-nums text-white outline-none focus:border-white/60";

  return (
    <div>
      <div className="relative h-5">
        <div className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 rounded bg-white/15" />
        <div
          className="absolute top-1/2 h-0.5 -translate-y-1/2 rounded bg-[#19B5CA]"
          style={{ left: `${pct(lo)}%`, right: `${100 - pct(hi)}%` }}
        />
        <input
          type="range"
          aria-label="Minimum points"
          min={0}
          max={MAX_POINTS}
          step={50}
          value={lo}
          onChange={e => onChange([Math.min(Number(e.target.value), hi), hi])}
          className={thumb}
        />
        <input
          type="range"
          aria-label="Maximum points"
          min={0}
          max={MAX_POINTS}
          step={50}
          value={hi}
          onChange={e => onChange([lo, Math.max(Number(e.target.value), lo)])}
          className={thumb}
        />
      </div>
      <div className="mt-3 flex items-center gap-2">
        <input
          aria-label="Minimum points"
          type="number"
          min={0}
          value={lo}
          onChange={e => onChange([Math.max(0, Math.min(Number(e.target.value), hi)), hi])}
          className={box}
        />
        <input
          aria-label="Maximum points"
          type="number"
          min={0}
          value={hi}
          onChange={e => onChange([lo, Math.max(lo, Number(e.target.value))])}
          className={box}
        />
        <span className="text-xs text-white/45">pts</span>
      </div>
    </div>
  );
};

const CategoryGrid = () => {
  const { category = "all" } = useParams<{ category?: CategoryParam }>();
  const { navigate } = useSiteHandler();
  const balance = SAMPLE_BALANCE;

  const [range, setRange] = useState<[number, number]>([0, MAX_POINTS]);
  const [sizes, setSizes] = useState<string[]>([]);
  const [affordable, setAffordable] = useState(false);
  const [inStock, setInStock] = useState(false);
  const [sort, setSort] = useState<Sort>("low");

  const inCategory = useMemo(
    () => LIVE.filter(i => category === "all" || i.category === category),
    [category]
  );

  // Every filter except "only what I can afford", so we can say what that one hides.
  const beforeAfford = useMemo(
    () =>
      inCategory
        .filter(i => i.points_cost >= range[0] && i.points_cost <= range[1])
        .filter(i => sizes.length === 0 || sizes.some(s => (i.stock[s] ?? 0) > 0))
        .filter(i => !inStock || !isSoldOut(i)),
    [inCategory, range, sizes, inStock]
  );

  const visible = useMemo(() => {
    const list = beforeAfford.filter(i => !affordable || i.points_cost <= balance);
    return [...list].sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : sort === "high"
          ? b.points_cost - a.points_cost
          : a.points_cost - b.points_cost
    );
  }, [beforeAfford, affordable, balance, sort]);

  const hiddenByAfford: ShopItem[] = affordable
    ? beforeAfford.filter(i => i.points_cost > balance)
    : [];

  const filtered =
    range[0] !== 0 || range[1] !== MAX_POINTS || sizes.length > 0 || affordable || inStock;

  const clear = () => {
    setRange([0, MAX_POINTS]);
    setSizes([]);
    setAffordable(false);
    setInStock(false);
  };

  const title = category === "all" ? "All merch" : categoryLabel(category);
  const count = (key: CategoryParam) =>
    key === "all" ? LIVE.length : LIVE.filter(i => i.category === key).length;

  return (
    <StoreShell>
      <nav className="mt-2 flex items-center gap-2 text-xs text-white/55">
        <StoreLink to="/store" className="hover:text-white">
          Store
        </StoreLink>
        <span>/</span>
        <span className="text-white">{title}</span>
      </nav>

      <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
        <div>
          <PageTitle>{title}</PageTitle>
          <p className="m-0 mt-1 text-sm text-white/50">
            {visible.length} {visible.length === 1 ? "item" : "items"}
          </p>
        </div>
        <div>
          <label className="sr-only" htmlFor="category-sort">
            Sort
          </label>
          <select
            id="category-sort"
            value={sort}
            onChange={e => setSort(e.target.value as Sort)}
            className="cursor-pointer rounded-sm border border-white/25 bg-[#1f252a] px-3 py-2 text-xs text-white/85"
          >
            <option value="low">Fewest points first</option>
            <option value="high">Most points first</option>
            <option value="name">Name</option>
          </select>
        </div>
      </div>

      <div className="mt-8 grid gap-10 md:grid-cols-[13rem_1fr] md:gap-12">
        <aside aria-label="Filters" className="flex flex-col gap-7">
          <fieldset className="m-0 border-0 p-0">
            <legend className={heading}>Category</legend>
            <Radio
              label="All"
              count={count("all")}
              checked={category === "all"}
              onSelect={() => navigate({ pathname: "/store/category/all" })}
            />
            {CATEGORIES.map(c => (
              <Radio
                key={c.key}
                label={c.label}
                count={count(c.key)}
                checked={category === c.key}
                onSelect={() => navigate({ pathname: `/store/category/${c.key}` })}
              />
            ))}
          </fieldset>

          <div>
            <p className={heading}>Points</p>
            <PointsRange value={range} onChange={setRange} />
          </div>

          <fieldset className="m-0 border-0 p-0">
            <legend className={heading}>Size</legend>
            <div className="flex flex-wrap gap-1.5">
              {SIZES.map(s => {
                const on = sizes.includes(s);
                return (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setSizes(v => (on ? v.filter(x => x !== s) : [...v, s]))}
                    className={twMerge(
                      "min-w-9 cursor-pointer rounded-sm border px-2 py-1.5 text-xs transition-colors",
                      on
                        ? "border-white bg-white font-semibold text-[#1d1d22]"
                        : "border-white/30 text-white/80 hover:border-white/60"
                    )}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div>
            <p className={heading}>Availability</p>
            <div className="flex flex-col gap-3">
              <Toggle label="Only what I can afford" on={affordable} onChange={setAffordable} />
              <Toggle label="In stock" on={inStock} onChange={setInStock} />
            </div>
          </div>

          {filtered && (
            <button
              type="button"
              onClick={clear}
              className="w-fit cursor-pointer text-xs text-white/70 underline underline-offset-2 hover:text-white"
            >
              Clear filters
            </button>
          )}
        </aside>

        <div>
          {visible.length === 0 ? (
            <p className="m-0 pt-10 text-sm text-white/60">
              Nothing matches those filters.{" "}
              <button type="button" className="obs-link" onClick={clear}>
                Clear filters
              </button>
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-x-7 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map((item, i) => (
                <ItemCard key={item.id} item={item} index={i} balance={balance} />
              ))}
            </div>
          )}

          {hiddenByAfford.length > 0 && (
            <p className="mt-12 text-xs text-white/50">
              Filtered to what you can afford:{" "}
              {hiddenByAfford.map(i => `${i.name} (${formatPts(i.points_cost)} pts)`).join(", ")}{" "}
              {hiddenByAfford.length === 1 ? "is" : "are"} hidden.
            </p>
          )}
        </div>
      </div>
    </StoreShell>
  );
};

export default CategoryGrid;
