/**
 * The app icon: a cream gallows with a red head on night-print black. Shared by the favicon, the
 * Apple touch icon and the PWA icons. `inset` is the share of the canvas kept clear around
 * the drawing (maskable icons need ~20% so launchers can crop them to any shape).
 */
export function IconArt({
  size,
  inset = 0.16,
  rounded = true,
}: {
  size: number;
  inset?: number;
  rounded?: boolean;
}) {
  const pad = size * inset;
  const s = size - pad * 2;
  const stroke = Math.max(2, s * 0.085);
  const at = (x: number) => pad + x * s;
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        background: "#15140f",
        borderRadius: rounded ? size * 0.22 : 0,
      }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <g stroke="#ece6d6" strokeWidth={stroke} strokeLinecap="round" fill="none">
          <line x1={at(0.1)} y1={at(0.95)} x2={at(0.7)} y2={at(0.95)} />
          <line x1={at(0.28)} y1={at(0.95)} x2={at(0.28)} y2={at(0.06)} />
          <line x1={at(0.28)} y1={at(0.06)} x2={at(0.78)} y2={at(0.06)} />
          <line x1={at(0.28)} y1={at(0.26)} x2={at(0.48)} y2={at(0.06)} />
          <line x1={at(0.78)} y1={at(0.06)} x2={at(0.78)} y2={at(0.24)} />
          <circle cx={at(0.78)} cy={at(0.38)} r={s * 0.13} stroke="#f0726b" />
        </g>
      </svg>
    </div>
  );
}
