import { twMerge } from "src/Utils/cn";

type SwitchProps = {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  id?: string;
};

export default function Switch({ label, checked, onChange, id }: SwitchProps) {
  return (
    <div className="flex items-center gap-3">
      <span id={id ? `${id}-label` : undefined} className="text-sm text-(--obs-text-primary)">
        {label}
      </span>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={id ? `${id}-label` : undefined}
        onClick={() => onChange(!checked)}
        className={twMerge(
          "relative h-6 w-11 shrink-0 cursor-pointer rounded-full border border-(--obs-border) transition-colors",
          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#19B5CA]",
          checked ? "bg-[#19B5CA]" : "bg-(--obs-surface)"
        )}
      >
        <span
          className={twMerge(
            "absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform",
            checked && "translate-x-5"
          )}
        />
      </button>
    </div>
  );
}
