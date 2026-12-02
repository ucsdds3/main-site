import { useMemo, useState } from "react";

import { useSiteHandler } from "src/Hooks/useSiteHandler";
import { twMerge } from "src/Utils/cn";

import ItemCard from "./Components/ItemCard";
import MerchArt from "./Components/MerchArt";
import {
  btnPrimary,
  Chevron,
  PageTitle,
  StoreLink,
  StoreShell,
  Toggle,
} from "./Components/StoreUI";
import {
  CATEGORIES,
  formatPts,
  isSoldOut,
  ITEMS,
  LANDING_SECTIONS,
  SAMPLE_BALANCE,
  type CategoryKey,
  type ShopItem,
} from "./Data/shop";

type Sort = "low" | "high" | "name";

const Hero = () => (
  <section className="relative mt-2 grid overflow-hidden rounded-md border border-white/8 bg-[#1f252a]/80 md:grid-cols-[1.1fr_1fr]">
    <div className="relative z-10 flex flex-col justify-center gap-5 p-8 md:p-12">
      <PageTitle>DS3 Store</PageTitle>
      <p className="m-0 max-w-sm text-base text-white/70">
        Trade the points you earn at events for DS3 merch.
      </p>
      <div className="flex flex-wrap items-center gap-6">
        <button
          type="button"
          className={btnPrimary}
          onClick={() =>
            document.getElementById("shop-merch")?.scrollIntoView({ behavior: "smooth" })
          }
        >
          Shop all merch
        </button>
        <StoreLink
          to="/store/orders"
          className="inline-flex items-center gap-1 text-sm text-white/80 hover:text-white"
        >
          Order history <Chevron />
        </StoreLink>
      </div>
    </div>
    <div aria-hidden className="relative hidden h-80 md:block">
      <MerchArt kind="hoodie" color="Charcoal" className="absolute left-[2%] top-[8%] w-[58%]" />
      <MerchArt kind="tote" color="Natural" className="absolute right-[4%] top-[22%] w-[36%]" />
      <MerchArt kind="tee" color="White" className="absolute left-[34%] top-[36%] w-[44%]" />
      <MerchArt kind="cap" color="Black" className="absolute left-[14%] top-[64%] w-[30%]" />
      <MerchArt kind="stickers" color="Mixed" className="absolute right-[6%] top-[0%] w-[26%]" />
    </div>
  </section>
);

const Grid = ({ items, balance }: { items: ShopItem[]; balance: number }) => (
  <div className="grid grid-cols-1 gap-x-6 gap-y-10 pt-3 sm:grid-cols-2 lg:grid-cols-4">
    {items.map((item, i) => (
      <ItemCard key={item.id} item={item} index={i} balance={balance} />
    ))}
  </div>
);

const Store = () => {
  const { navigate } = useSiteHandler();
  const balance = SAMPLE_BALANCE;
  const [affordable, setAffordable] = useState(false);
  const [inStock, setInStock] = useState(false);
  const [sort, setSort] = useState<Sort>("low");

  const visible = useMemo(() => {
    const list = ITEMS.filter(i => i.active)
      .filter(i => !affordable || i.points_cost <= balance)
      .filter(i => !inStock || !isSoldOut(i));
    return [...list].sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : sort === "high"
          ? b.points_cost - a.points_cost
          : a.points_cost - b.points_cost
    );
  }, [affordable, inStock, sort, balance]);

  const chip = (key: CategoryKey | null, label: string) => {
    const active = key === null;
    return (
      <button
        key={label}
        type="button"
        onClick={() => navigate({ pathname: key ? `/store/category/${key}` : "/store" })}
        aria-pressed={active}
        className={twMerge(
          "cursor-pointer rounded-sm border px-2.5 py-1.5 text-xs transition-colors",
          active
            ? "border-white bg-white font-semibold text-[#1d1d22]"
            : "border-white/25 text-white/80 hover:border-white/50"
        )}
      >
        {label}
      </button>
    );
  };

  return (
    <StoreShell>
      <>
        <Hero />
        <div className="mt-8 flex flex-wrap items-end justify-between gap-4 border-b border-white/8 pb-6">
          <div className="flex items-end gap-8">
            <div>
              <p className="m-0 text-xs text-white/55">Your balance</p>
              <p className="m-0 text-3xl font-bold text-[#F58134] tabular-nums">
                {formatPts(balance)}{" "}
                <span className="text-base font-normal text-white/60">pts</span>
              </p>
            </div>
            <StoreLink
              to="/events"
              className="mb-1 inline-flex items-center gap-1 text-xs text-white/80 hover:text-white"
            >
              Earn more at events <Chevron className="size-3" />
            </StoreLink>
          </div>
          <p className="m-0 text-xs text-white/45">
            Every point you spend shows up in your order history.
          </p>
        </div>
      </>

      <div
        id="shop-merch"
        className="mt-6 flex scroll-mt-24 flex-wrap items-center justify-between gap-4"
      >
        <div className="flex flex-wrap gap-2">
          {chip(null, "All")}
          {CATEGORIES.map(c => chip(c.key, c.label))}
        </div>
        <div className="flex flex-wrap items-center gap-5">
          <Toggle label="Only what I can afford" on={affordable} onChange={setAffordable} />
          <Toggle label="In stock" on={inStock} onChange={setInStock} />
          <label className="sr-only" htmlFor="store-sort">
            Sort
          </label>
          <select
            id="store-sort"
            value={sort}
            onChange={e => setSort(e.target.value as Sort)}
            className="cursor-pointer rounded-sm border border-white/25 bg-[#1f252a] px-2.5 py-1.5 text-xs text-white/85"
          >
            <option value="low">Fewest points first</option>
            <option value="high">Most points first</option>
            <option value="name">Name</option>
          </select>
        </div>
      </div>

      {visible.length === 0 && (
        <p className="mt-16 text-center text-sm text-white/60">
          Nothing matches those filters.{" "}
          <button
            type="button"
            className="obs-link"
            onClick={() => {
              setAffordable(false);
              setInStock(false);
            }}
          >
            Show everything
          </button>
        </p>
      )}

      {LANDING_SECTIONS.map(section => {
        const items = visible.filter(i => section.categories.includes(i.category));
        if (items.length === 0) return null;
        return (
          <section key={section.title} className="mt-12">
            <div className="mb-4 flex items-baseline justify-between">
              <h2 className="m-0 font-body text-2xl font-semibold text-white">{section.title}</h2>
              <StoreLink
                to={`/store/category/${section.categories[0]}`}
                className="inline-flex items-center gap-1 text-xs text-white/75 hover:text-white"
              >
                See all {items.length} <Chevron className="size-3" />
              </StoreLink>
            </div>
            <Grid items={items.slice(0, 4)} balance={balance} />
          </section>
        );
      })}
    </StoreShell>
  );
};

export default Store;
