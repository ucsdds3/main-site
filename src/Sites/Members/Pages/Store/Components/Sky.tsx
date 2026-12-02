// The homepage night sky: pin-prick stars, a few hand-drawn star outlines, a dotted
// constellation near the header, and the faint DS3 chevron watermark.

const rand = (seed: number) => {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
};

const DOTS = Array.from({ length: 70 }, (_, i) => ({
  left: rand(i + 1) * 100,
  top: rand(i + 101) * 100,
  size: rand(i + 201) > 0.85 ? 2 : 1,
  opacity: 0.25 + rand(i + 301) * 0.45,
}));

/** Slightly lopsided five-point star, drawn as an outline. */
export const HandStar = ({
  color = "#F7F4EC",
  size = 16,
  className = "",
  style,
}: {
  color?: string;
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}) => (
  <svg
    aria-hidden
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    style={style}
    fill="none"
  >
    <path
      d="M12.2 2.4 L14.6 8.9 L21.3 9.3 L16.1 13.6 L17.9 20.4 L12.1 16.6 L6.3 20.6 L8.0 13.8 L2.8 9.5 L9.6 8.8 Z"
      stroke={color}
      strokeWidth="1.6"
      strokeLinejoin="round"
    />
  </svg>
);

type SkyProps = {
  /** Draw the dotted constellation in the top-right (default true). */
  constellation?: boolean;
  /** Draw the faint chevron watermark behind the title (default true). */
  watermark?: boolean;
};

const Sky = ({ constellation = true, watermark = true }: SkyProps) => (
  <div aria-hidden className="pointer-events-none absolute inset-0 -z-0 overflow-hidden">
    {DOTS.map((d, i) => (
      <span
        key={i}
        className="absolute rounded-full bg-white"
        style={{
          left: `${d.left}%`,
          top: `${d.top}%`,
          width: d.size,
          height: d.size,
          opacity: d.opacity,
        }}
      />
    ))}

    {watermark && (
      <svg
        viewBox="0 0 200 200"
        className="absolute left-[22%] top-0 w-[min(34rem,60vw)] opacity-[0.06]"
      >
        <path d="M20 0 L100 0 L180 100 L100 100 Z" fill="#F58134" />
        <path d="M100 100 L180 100 L100 200 L20 200 Z" fill="#19B5CA" />
      </svg>
    )}

    {constellation && (
      <svg viewBox="0 0 320 70" className="absolute right-[30%] top-2 hidden w-80 md:block">
        <path
          d="M14 36 Q70 6 130 14 Q190 22 220 44 Q250 60 300 22"
          fill="none"
          stroke="rgba(247,244,236,0.45)"
          strokeWidth="1.2"
          strokeDasharray="2 5"
        />
      </svg>
    )}
    {constellation && (
      <>
        <HandStar
          color="#F58134"
          size={18}
          className="absolute right-[54%] top-6 hidden md:block"
        />
        <HandStar size={12} className="absolute right-[44%] top-2 hidden md:block" />
        <HandStar
          color="#19B5CA"
          size={15}
          className="absolute right-[37%] top-12 hidden md:block"
        />
        <HandStar size={12} className="absolute right-[30%] top-5 hidden md:block" />
      </>
    )}

    <HandStar size={14} className="absolute left-2 top-[38%]" />
    <HandStar color="#19B5CA" size={14} className="absolute left-3 top-[78%]" />
    <HandStar color="#F58134" size={13} className="absolute right-2 top-[30%]" />
    <HandStar size={16} className="absolute bottom-10 right-3" />
  </div>
);

export default Sky;
