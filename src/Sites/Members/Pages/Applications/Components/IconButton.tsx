import { twMerge } from "src/Utils/cn";

type IconButtonProps = {
  label: string;
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void;
  children: React.ReactNode;
  disabled?: boolean;
  pressed?: boolean;
};

export default function IconButton({
  label,
  onClick,
  children,
  disabled,
  pressed,
}: IconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={twMerge(
        "inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-(--obs-border) bg-(--obs-surface) text-(--obs-text-primary) transition hover:border-[rgba(25,181,202,0.45)]",
        "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#19B5CA]",
        "disabled:cursor-not-allowed disabled:opacity-40",
        pressed && "border-[rgba(25,181,202,0.7)] text-[#19B5CA]"
      )}
    >
      {children}
    </button>
  );
}
