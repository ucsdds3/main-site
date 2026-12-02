// Looks like a QR code but encodes nothing. Real order codes come later with the backend.

const GRID = 25;

const hash = (text: string) => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};

const inFinder = (x: number, y: number) => {
  const corners = [
    [0, 0],
    [GRID - 7, 0],
    [0, GRID - 7],
  ];
  return corners.some(([cx, cy]) => x >= cx - 1 && x <= cx + 7 && y >= cy - 1 && y <= cy + 7);
};

const Finder = ({ x, y }: { x: number; y: number }) => (
  <g>
    <rect x={x} y={y} width={7} height={7} fill="#111" />
    <rect x={x + 1} y={y + 1} width={5} height={5} fill="#fff" />
    <rect x={x + 2} y={y + 2} width={3} height={3} fill="#111" />
  </g>
);

const PlaceholderQR = ({ seed, className = "" }: { seed: string; className?: string }) => {
  let state = hash(seed) || 1;
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };

  const cells: [number, number][] = [];
  for (let y = 0; y < GRID; y++)
    for (let x = 0; x < GRID; x++) if (!inFinder(x, y) && next() > 0.52) cells.push([x, y]);

  return (
    <svg
      viewBox={`-2 -2 ${GRID + 4} ${GRID + 4}`}
      className={`bg-white ${className}`}
      role="img"
      aria-label="QR code placeholder, not a real code"
      shapeRendering="crispEdges"
    >
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill="#111" />
      ))}
      <Finder x={0} y={0} />
      <Finder x={GRID - 7} y={0} />
      <Finder x={0} y={GRID - 7} />
    </svg>
  );
};

export default PlaceholderQR;
