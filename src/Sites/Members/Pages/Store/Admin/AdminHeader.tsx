import { createPortal } from "react-dom";

import { twMerge } from "src/Utils/cn";

import { Note, PageTitle, StoreLink } from "../Components/StoreUI";

type Props = { tab: "orders" | "products"; note: string; actions?: React.ReactNode };

const AdminHeader = ({ tab, note, actions }: Props) => (
  <header className="mt-6">
    <div className="flex flex-wrap items-center gap-x-12 gap-y-2">
      <PageTitle>Shop Admin</PageTitle>
      <Note className="-rotate-2">{note}</Note>
    </div>
    <nav className="mt-4 flex gap-7 border-b border-white/10">
      {(
        [
          ["orders", "Orders", "/store/admin"],
          ["products", "Products & stock", "/store/admin/products"],
        ] as const
      ).map(([key, label, to]) => (
        <StoreLink
          key={key}
          to={to}
          className={twMerge(
            "-mb-px border-b-2 pb-2 text-[0.95rem] transition-colors",
            tab === key
              ? "border-[#F58134] text-white"
              : "border-transparent text-white/55 hover:text-white/85"
          )}
        >
          {label}
        </StoreLink>
      ))}
    </nav>
    {actions && <div className="mt-6 flex flex-wrap items-center gap-3">{actions}</div>}
  </header>
);

export const SearchBox = ({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) => (
  <label className="flex w-full max-w-xs items-center gap-2 rounded-md border border-white/20 px-3 py-2 focus-within:border-white/50">
    <svg aria-hidden viewBox="0 0 16 16" className="size-4 text-white/60" fill="none">
      <circle cx="7" cy="7" r="4.6" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10.5 10.5 14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
    <span className="sr-only">{placeholder}</span>
    <input
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full bg-transparent text-sm text-white outline-none placeholder:text-white/45"
    />
  </label>
);

/** Right-side sheet used for order details and item editing. */
export const Drawer = ({
  title,
  onClose,
  children,
  footer,
}: {
  title: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) =>
  // Portal out of SimpleBar so the drawer sits above the fixed navbar.
  createPortal(
    <div className="fixed inset-0 z-[1000] flex justify-end" role="dialog" aria-modal="true">
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-black/55"
      />
      <div className="relative flex h-full w-full max-w-md flex-col border-l border-white/10 bg-[#171c20] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <h2 className="m-0 font-body text-lg font-semibold text-white">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="cursor-pointer rounded-md p-1.5 text-white/70 hover:bg-white/5 hover:text-white"
          >
            <svg aria-hidden viewBox="0 0 16 16" className="size-4" fill="none">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <div className="border-t border-white/10 px-6 py-4">{footer}</div>}
      </div>
    </div>,
    document.body
  );

export default AdminHeader;
