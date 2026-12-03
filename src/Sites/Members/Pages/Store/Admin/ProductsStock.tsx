import { useMemo, useState } from "react";
import toast from "react-hot-toast";

import { twMerge } from "src/Utils/cn";

import { btnGhost, btnPrimary, StoreShell, Thumb } from "../Components/StoreUI";
import {
  CATEGORIES,
  categoryLabel,
  ITEMS,
  LOW_STOCK,
  type CategoryKey,
  type ShopItem,
} from "../Data/shop";
import AdminHeader, { Drawer, SearchBox } from "./AdminHeader";

// Edits stay in local state; nothing is saved to Items yet.

const TILTS = [-3, 2, -1.5, 2.5, -2, 1.5, -2.5, 3];

const stockTone = (n: number) =>
  n === 0
    ? "bg-[#7a2e2a]/55 text-[#ffb3a8]"
    : n <= LOW_STOCK
      ? "bg-[#F58134]/25 text-[#ffb27c]"
      : "bg-white/8 text-white/80";

const Switch = ({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) => (
  <button
    type="button"
    role="switch"
    aria-checked={on}
    aria-label={label}
    onClick={onChange}
    className={twMerge(
      "relative h-5 w-9 cursor-pointer rounded-full border transition-colors",
      on ? "border-[#19B5CA] bg-[#19B5CA]" : "border-white/40"
    )}
  >
    <span
      className={twMerge(
        "absolute top-1/2 size-3.5 -translate-y-1/2 rounded-full bg-white transition-[left]",
        on ? "left-[1.1rem]" : "left-0.5"
      )}
    />
  </button>
);

const isLow = (item: ShopItem) => Object.values(item.stock).some(n => n <= LOW_STOCK);

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <label className="mb-4 flex flex-col gap-1.5">
    <span className="text-xs font-medium text-white/70">{label}</span>
    {children}
  </label>
);

const inputCls =
  "rounded-md border border-white/20 bg-transparent px-3 py-2 text-sm text-white outline-none focus:border-white/50";

const EditDrawer = ({
  item,
  onClose,
  onSave,
}: {
  item: ShopItem;
  onClose: () => void;
  onSave: (item: ShopItem) => void;
}) => {
  const [draft, setDraft] = useState<ShopItem>(item);
  const [newSize, setNewSize] = useState("");
  const isNew = item.id < 0;

  return (
    <Drawer
      title={isNew ? "Add item" : `Edit ${item.name}`}
      onClose={onClose}
      footer={
        <div className="flex gap-3">
          <button type="button" className={twMerge(btnGhost, "flex-1")} onClick={onClose}>
            Discard
          </button>
          <button
            type="button"
            className={twMerge(btnPrimary, "flex-1")}
            onClick={() => onSave(draft)}
          >
            {isNew ? "Add item" : "Save changes"}
          </button>
        </div>
      }
    >
      <div className="mb-5 flex items-center gap-4">
        <Thumb item={draft} />
        <button
          type="button"
          className="cursor-pointer text-xs text-white/70 underline underline-offset-2"
          onClick={() => toast("Photo upload comes with the Shop Images bucket.")}
        >
          Replace photo
        </button>
      </div>
      <Field label="Name">
        <input
          className={inputCls}
          value={draft.name}
          onChange={e => setDraft({ ...draft, name: e.target.value })}
        />
      </Field>
      <Field label="Short description">
        <input
          className={inputCls}
          value={draft.blurb}
          onChange={e => setDraft({ ...draft, blurb: e.target.value })}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Category">
          <select
            className={twMerge(inputCls, "bg-[#171c20]")}
            value={draft.category}
            onChange={e => setDraft({ ...draft, category: e.target.value as CategoryKey })}
          >
            {CATEGORIES.map(c => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Price (points)">
          <input
            className={inputCls}
            type="number"
            min={0}
            value={draft.points_cost}
            onChange={e => setDraft({ ...draft, points_cost: Number(e.target.value) })}
          />
        </Field>
      </div>

      <p className="mb-2 mt-2 text-xs font-medium text-white/70">Stock by size</p>
      <div className="flex flex-col gap-2">
        {Object.entries(draft.stock).map(([size, n]) => (
          <div key={size} className="flex items-center gap-3">
            <span className="w-20 text-sm text-white/85">{size}</span>
            <div className="flex items-center rounded-md border border-white/20">
              <button
                type="button"
                aria-label={`Fewer ${size}`}
                className="cursor-pointer px-3 py-1.5 text-white/75 hover:text-white"
                onClick={() =>
                  setDraft({ ...draft, stock: { ...draft.stock, [size]: Math.max(0, n - 1) } })
                }
              >
                −
              </button>
              <input
                aria-label={`${size} stock`}
                type="number"
                min={0}
                value={n}
                onChange={e =>
                  setDraft({
                    ...draft,
                    stock: { ...draft.stock, [size]: Math.max(0, Number(e.target.value)) },
                  })
                }
                className="w-12 bg-transparent text-center text-sm tabular-nums text-white outline-none"
              />
              <button
                type="button"
                aria-label={`More ${size}`}
                className="cursor-pointer px-3 py-1.5 text-white/75 hover:text-white"
                onClick={() => setDraft({ ...draft, stock: { ...draft.stock, [size]: n + 1 } })}
              >
                +
              </button>
            </div>
            <span className={twMerge("rounded-sm px-1.5 py-0.5 text-[0.7rem]", stockTone(n))}>
              {n === 0 ? "Sold out" : n <= LOW_STOCK ? "Low" : "In stock"}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <input
          className={twMerge(inputCls, "w-28")}
          placeholder="New size"
          value={newSize}
          onChange={e => setNewSize(e.target.value)}
        />
        <button
          type="button"
          className={twMerge(btnGhost, "px-3 py-2 text-xs")}
          disabled={!newSize.trim()}
          onClick={() => {
            setDraft({ ...draft, stock: { ...draft.stock, [newSize.trim()]: 0 } });
            setNewSize("");
          }}
        >
          Add size
        </button>
      </div>

      <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-5">
        <div>
          <p className="m-0 text-sm font-medium text-white">Show in store</p>
          <p className="m-0 text-xs text-white/50">Off hides it from members.</p>
        </div>
        <Switch
          label="Show in store"
          on={draft.active}
          onChange={() => setDraft({ ...draft, active: !draft.active })}
        />
      </div>
    </Drawer>
  );
};

const BLANK: ShopItem = {
  id: -1,
  slug: "",
  name: "",
  description: "",
  blurb: "",
  points_cost: 0,
  category: "tees",
  art: "tee",
  color: "White",
  stock: { S: 0, M: 0, L: 0 },
  active: false,
};

const ProductsStock = () => {
  const [items, setItems] = useState<ShopItem[]>(ITEMS);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CategoryKey | "all">("all");
  const [lowOnly, setLowOnly] = useState(false);
  const [editing, setEditing] = useState<ShopItem | null>(null);

  const visible = useMemo(
    () =>
      items
        .filter(i => category === "all" || i.category === category)
        .filter(i => !lowOnly || isLow(i))
        .filter(i => i.name.toLowerCase().includes(query.trim().toLowerCase())),
    [items, category, lowOnly, query]
  );
  const lowCount = items.filter(i => i.active && isLow(i)).length;

  const save = (draft: ShopItem) => {
    if (draft.id < 0) {
      const id = Math.max(...items.map(i => i.id)) + 1;
      setItems(list => [...list, { ...draft, id, slug: `item-${id}` }]);
      toast.success(`${draft.name || "Item"} added (not saved yet)`);
    } else {
      setItems(list => list.map(i => (i.id === draft.id ? draft : i)));
      toast.success(`${draft.name} updated (not saved yet)`);
    }
    setEditing(null);
  };

  return (
    <StoreShell showBar={false}>
      <AdminHeader
        tab="products"
        note={`${lowCount} items running low`}
        actions={
          <>
            <SearchBox value={query} onChange={setQuery} placeholder="Search items" />
            <select
              value={category}
              onChange={e => setCategory(e.target.value as CategoryKey | "all")}
              aria-label="Category"
              className="cursor-pointer rounded-md border border-white/20 bg-[#1f252a] px-3 py-2 text-sm text-white/85"
            >
              <option value="all">All categories</option>
              {CATEGORIES.map(c => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
            <span className="flex items-center gap-2 text-sm text-white/75">
              <Switch label="Low stock only" on={lowOnly} onChange={() => setLowOnly(v => !v)} />
              Low stock only
            </span>
            <button
              type="button"
              className={twMerge(btnPrimary, "ml-auto")}
              onClick={() => setEditing(BLANK)}
            >
              <span aria-hidden className="text-lg leading-none">
                +
              </span>
              Add item
            </button>
          </>
        }
      />

      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[52rem] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-white/10 text-xs text-white/55">
              <th className="py-3 font-medium">Item</th>
              <th className="py-3 font-medium">Category</th>
              <th className="py-3 font-medium">Price</th>
              <th className="py-3 font-medium">Stock</th>
              <th className="py-3 font-medium">Active</th>
              <th className="py-3">
                <span className="sr-only">Edit</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {visible.map((item, i) => (
              <tr key={item.id} className="border-b border-white/8">
                <td className="py-3">
                  <div className="flex items-center gap-4">
                    <div
                      className="bg-[#F7F4EC] p-1 pb-2 shadow-[0_4px_10px_rgba(0,0,0,0.35)]"
                      style={{ rotate: `${TILTS[i % TILTS.length]}deg` }}
                    >
                      <Thumb item={item} className="size-12 rounded-none" />
                    </div>
                    <div>
                      <p className="m-0 font-semibold text-white">{item.name}</p>
                      <p className="m-0 text-xs text-white/50">{item.color}</p>
                    </div>
                  </div>
                </td>
                <td className="py-3 text-white/75">{categoryLabel(item.category)}</td>
                <td className="py-3">
                  <span className="rounded-md border border-white/20 px-2.5 py-1.5 font-semibold text-white tabular-nums">
                    {item.points_cost.toLocaleString()}{" "}
                    <span className="text-xs font-normal text-white/50">pts</span>
                  </span>
                </td>
                <td className="py-3">
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(item.stock).map(([size, n]) => (
                      <span
                        key={size}
                        className={twMerge(
                          "rounded-sm px-1.5 py-0.5 text-xs tabular-nums",
                          stockTone(n)
                        )}
                      >
                        {size} {n}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="py-3">
                  <Switch
                    label={`${item.name} active`}
                    on={item.active}
                    onChange={() =>
                      setItems(list =>
                        list.map(x => (x.id === item.id ? { ...x, active: !x.active } : x))
                      )
                    }
                  />
                </td>
                <td className="py-3 text-right">
                  <button
                    type="button"
                    onClick={() => setEditing(item)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-xs text-white/80 hover:bg-white/5 hover:text-white"
                  >
                    <svg aria-hidden viewBox="0 0 16 16" className="size-3.5" fill="none">
                      <path
                        d="M10.5 2.5l3 3L6 13H3v-3z"
                        stroke="currentColor"
                        strokeWidth="1.4"
                        strokeLinejoin="round"
                      />
                    </svg>
                    Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-xs text-white/50">
        Orange = {LOW_STOCK} or fewer left. Red = sold out. Turning Active off hides the item from
        the store.
      </p>

      {editing && <EditDrawer item={editing} onClose={() => setEditing(null)} onSave={save} />}
    </StoreShell>
  );
};

export default ProductsStock;
