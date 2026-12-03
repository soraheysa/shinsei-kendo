/** Spider-web chart for coach assessments (1–10 per axis). Pure SVG. */
export function Radar({ axes, series, size = 340 }: { axes: string[]; series: { label: string; values: Record<string, number>; color: string; dashed?: boolean }[]; size?: number }) {
  const c = size / 2, r = size / 2 - 40, n = axes.length;
  const pt = (i: number, v: number) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return [c + Math.cos(a) * r * (v / 10), c + Math.sin(a) * r * (v / 10)] as const;
  };
  const poly = (vals: Record<string, number>) => axes.map((ax, i) => pt(i, vals[ax] ?? 0).join(",")).join(" ");
  return (
    <figure>
      <svg viewBox={`-80 0 ${size + 160} ${size}`} className="mx-auto w-full max-w-md" role="img" aria-label="Assessment radar chart">
        {[2, 4, 6, 8, 10].map((ring) => (
          <polygon key={ring} points={axes.map((_, i) => pt(i, ring).join(",")).join(" ")} fill="none" stroke="var(--line)" strokeWidth={1} />
        ))}
        {axes.map((ax, i) => {
          const [x, y] = pt(i, 10);
          const [lx, ly] = pt(i, 11.4);
          return (
            <g key={ax}>
              <line x1={c} y1={c} x2={x} y2={y} stroke="var(--line)" />
              <text x={lx} y={ly} fontSize={10.5} textAnchor={lx < c - 5 ? "end" : lx > c + 5 ? "start" : "middle"} dominantBaseline="middle" fill="var(--ink-soft)">{ax}</text>
            </g>
          );
        })}
        {series.map((s) => (
          <polygon key={s.label} points={poly(s.values)} fill={s.dashed ? "none" : `color-mix(in srgb, ${s.color} 18%, transparent)`} stroke={s.color} strokeWidth={2} strokeDasharray={s.dashed ? "4 3" : undefined} />
        ))}
      </svg>
      <figcaption className="mt-1 flex flex-wrap justify-center gap-4 text-xs text-ink-soft">
        {series.map((s) => (
          <span key={s.label} className="inline-flex items-center gap-1.5"><span className="inline-block h-0.5 w-4" style={{ background: s.color }} />{s.label}</span>
        ))}
      </figcaption>
    </figure>
  );
}
