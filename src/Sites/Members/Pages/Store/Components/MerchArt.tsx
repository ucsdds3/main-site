import type { ArtKind } from "../Data/shop";

// Flat vector stand-ins for product photos (same as the "Shop kit" frame in Figma).
// Swap for real photos once Shop Images has uploads.

export const FILLS: Record<string, string> = {
  Charcoal: "#3b4046",
  Navy: "#2b4a80",
  Cream: "#ebe5d5",
  Black: "#1c1e21",
  White: "#f2f0ea",
  Orange: "#f2803a",
  Natural: "#e6dcc6",
  Mixed: "#f7f4ec",
};

const Chevron = ({ x = 100, y = 104, s = 1 }: { x?: number; y?: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}>
    <path d="M-12 -14 L0 -14 L12 0 L0 0 Z" fill="#F58134" />
    <path d="M0 0 L12 0 L0 14 L-12 14 Z" fill="#19B5CA" />
  </g>
);

const shade = "rgba(0,0,0,0.18)";

const Hoodie = ({ fill }: { fill: string }) => (
  <>
    <path
      d="M64 52 L84 44 L116 44 L136 52 L162 78 L170 156 L150 158 L140 98 L140 166 L60 166 L60 98 L50 158 L30 156 L38 78 Z"
      fill={fill}
    />
    <path d="M70 58 Q70 26 100 26 Q130 26 130 58 Q100 72 70 58 Z" fill={fill} />
    <path d="M78 58 Q78 36 100 36 Q122 36 122 58 Q100 66 78 58 Z" fill={shade} />
    <path d="M76 132 L124 132 L132 160 L68 160 Z" fill={shade} />
    <path
      d="M93 64 L91 92 M107 64 L109 92"
      stroke="#f1ead8"
      strokeWidth="2.5"
      strokeLinecap="round"
    />
    <rect x="60" y="160" width="80" height="6" fill={shade} />
    <Chevron y={106} s={0.9} />
  </>
);

const Crewneck = ({ fill }: { fill: string }) => (
  <>
    <path
      d="M64 48 L86 40 Q100 52 114 40 L136 48 L162 74 L170 154 L150 156 L140 96 L140 164 L60 164 L60 96 L50 156 L30 154 L38 74 Z"
      fill={fill}
    />
    <path d="M86 40 Q100 56 114 40" fill="none" stroke={shade} strokeWidth="5" />
    <rect x="60" y="156" width="80" height="8" fill={shade} />
    <Chevron y={88} s={0.75} />
  </>
);

const Tee = ({ fill }: { fill: string }) => (
  <>
    <path
      d="M62 48 L84 40 Q100 54 116 40 L138 48 L170 80 L150 100 L138 90 L138 164 L62 164 L62 90 L50 100 L30 80 Z"
      fill={fill}
    />
    <path d="M84 40 Q100 58 116 40" fill="none" stroke={shade} strokeWidth="4" />
    <Chevron x={100} y={86} s={0.75} />
  </>
);

const Cap = ({ fill }: { fill: string }) => (
  <>
    <path d="M52 124 Q54 76 100 74 Q146 76 148 124 Z" fill={fill} />
    <path d="M40 124 Q100 114 172 128 Q124 140 44 132 Z" fill={fill} />
    <path d="M40 124 Q100 114 172 128 Q124 140 44 132 Z" fill={shade} />
    <circle cx="100" cy="74" r="4" fill={fill} />
    <Chevron y={102} s={0.7} />
  </>
);

const Beanie = ({ fill }: { fill: string }) => (
  <>
    <circle cx="100" cy="54" r="13" fill={fill} />
    <path d="M58 124 Q58 64 100 64 Q142 64 142 124 Z" fill={fill} />
    <rect x="54" y="112" width="92" height="34" rx="4" fill={fill} />
    <rect x="54" y="112" width="92" height="34" rx="4" fill={shade} />
    <rect x="86" y="120" width="28" height="18" rx="2" fill="#f7f4ec" />
    <Chevron y={129} s={0.42} />
  </>
);

const Tote = ({ fill }: { fill: string }) => (
  <>
    <path d="M78 82 Q78 44 100 44 Q122 44 122 82" fill="none" stroke="#3a3f45" strokeWidth="5" />
    <path d="M56 80 L144 80 L150 166 L50 166 Z" fill={fill} />
    <Chevron y={112} s={0.95} />
    <text
      x="100"
      y="150"
      textAnchor="middle"
      fontFamily="Albert Sans, sans-serif"
      fontWeight="700"
      fontSize="14"
      fill="#33333a"
    >
      DS3
    </text>
  </>
);

const Stickers = () => (
  <>
    <g transform="rotate(-10 78 86)">
      <rect x="46" y="54" width="64" height="64" rx="8" fill="#f7f4ec" />
      <Chevron x={78} y={86} s={1.2} />
    </g>
    <circle cx="134" cy="104" r="28" fill="#203a5e" />
    <Chevron x={134} y={104} s={0.9} />
    <rect x="62" y="134" width="64" height="26" rx="13" fill="#F58134" />
    <text
      x="94"
      y="152"
      textAnchor="middle"
      fontFamily="Albert Sans, sans-serif"
      fontWeight="700"
      fontSize="13"
      fill="#33333a"
    >
      DS3
    </text>
  </>
);

type Props = { kind: ArtKind; color: string; className?: string; label?: string };

const MerchArt = ({ kind, color, className, label }: Props) => {
  const fill = FILLS[color] ?? "#3b4046";
  return (
    <svg
      viewBox="0 0 200 200"
      role="img"
      aria-label={label ?? `${color} ${kind}`}
      className={className}
    >
      {kind === "hoodie" && <Hoodie fill={fill} />}
      {kind === "crewneck" && <Crewneck fill={fill} />}
      {kind === "tee" && <Tee fill={fill} />}
      {kind === "cap" && <Cap fill={fill} />}
      {kind === "beanie" && <Beanie fill={fill} />}
      {kind === "tote" && <Tote fill={fill} />}
      {kind === "stickers" && <Stickers />}
    </svg>
  );
};

export default MerchArt;
