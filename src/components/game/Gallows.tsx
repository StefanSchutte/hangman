const FRAME = [
  "M16 228 H144", // base
  "M48 228 V18", // pole
  "M48 18 H132", // beam
  "M48 52 L82 18", // brace
  "M132 18 V44", // rope
];

/** Figure parts in drawing order. The face comes last so 8-life games show every miss. */
const FIGURE: { d?: string; circle?: [number, number, number]; label: string }[] = [
  { circle: [132, 62, 18], label: "head" },
  { d: "M132 80 V142", label: "body" },
  { d: "M132 96 L106 122", label: "left arm" },
  { d: "M132 96 L158 122", label: "right arm" },
  { d: "M132 142 L112 184", label: "left leg" },
  { d: "M132 142 L152 184", label: "right leg" },
  { d: "M122 55 l6 6 m0 -6 l-6 6 M136 55 l6 6 m0 -6 l-6 6", label: "eyes" },
  { d: "M124 72 q8 -5 16 0", label: "mouth" },
];

/** How many figure parts to show. Every miss adds at least one part when lives <= 8,
 *  and the last life always completes the figure. */
export function partsVisible(lost: number, maxLives: number): number {
  if (lost <= 0) return 0;
  if (lost >= maxLives) return FIGURE.length;
  return Math.max(1, Math.floor((lost * FIGURE.length) / maxLives));
}

export function Gallows({
  lost,
  maxLives,
  won = false,
}: {
  lost: number;
  maxLives: number;
  won?: boolean;
}) {
  const visible = partsVisible(lost, maxLives);
  return (
    <svg
      viewBox="0 0 170 240"
      role="img"
      aria-label={`Gallows: ${visible} of ${FIGURE.length} parts drawn`}
      className="h-full w-full"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g stroke="var(--muted)" strokeWidth={3.5}>
        {FRAME.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <g stroke={won ? "var(--good)" : "var(--ink)"} strokeWidth={3.5}>
        {FIGURE.map((p, i) =>
          p.circle ? (
            <circle
              key={p.label}
              className="draw"
              data-on={i < visible}
              cx={p.circle[0]}
              cy={p.circle[1]}
              r={p.circle[2]}
              pathLength={1}
            />
          ) : (
            <path
              key={p.label}
              className="draw"
              data-on={i < visible}
              d={p.d}
              pathLength={1}
              strokeWidth={i >= 6 ? 2.5 : undefined}
            />
          ),
        )}
      </g>
    </svg>
  );
}
