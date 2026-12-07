function tick(n: number): string {
  const rounded = Math.round(n * 10) / 10
  if (!Number.isFinite(rounded)) return "0"
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

export function LiftChart({
  points,
  caption,
  axis,
}: {
  points: { label: string; value: number; mark?: string }[]
  caption: string
  axis: string
}) {
  if (points.length === 0) return null
  const values = points.map((point) => point.value)
  const max = Math.max(...values)
  const min = Math.min(...values)
  const lo = min === max ? Math.max(0, min - 1) : min
  const hi = min === max ? max + 1 : max
  const width = 320
  const marked = points.some((point) => point.mark)
  const height = marked ? 160 : 148
  const pad = { l: 44, r: 12, t: marked ? 22 : 16, b: 10 }
  const innerW = width - pad.l - pad.r
  const innerH = height - pad.t - pad.b
  const x = (index: number) => pad.l + (points.length === 1 ? innerW / 2 : (index / (points.length - 1)) * innerW)
  const y = (value: number) => pad.t + ((hi - value) / (hi - lo || 1)) * innerH
  const path = points
    .map((point, index) => `${index === 0 ? "M" : "L"}${x(index).toFixed(1)},${y(point.value).toFixed(1)}`)
    .join(" ")
  return (
    <figure className="lift-chart">
      <figcaption>{caption}</figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={caption}>
        <line className="lift-axis" x1={pad.l} y1={pad.t} x2={pad.l} y2={height - pad.b} />
        <line className="lift-axis" x1={pad.l} y1={height - pad.b} x2={width - pad.r} y2={height - pad.b} />
        <text className="lift-tick" x="0" y={y(hi) + 4}>
          {tick(hi)}
        </text>
        <text className="lift-tick" x="0" y={y(lo) + 4}>
          {tick(lo)}
        </text>
        <path d={path} fill="none" stroke="#ffb020" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((point, index) => (
          <g key={`${point.label}-${index}`}>
            {point.mark && (
              <text className="lift-mark" x={x(index)} y={y(point.value) - 8} textAnchor="middle">
                {point.mark}
              </text>
            )}
            <circle cx={x(index)} cy={y(point.value)} r="4" fill="#ffb020" />
          </g>
        ))}
      </svg>
      <div className="chart-ends">
        <span>{points[0].label}</span>
        <span>{points[points.length - 1].label}</span>
      </div>
      <ul className="sr-only">
        {points.map((point) => (
          <li key={`${point.label}-${point.value}`}>
            {point.label} {tick(point.value)} {axis}
            {point.mark ? `（${point.mark}）` : ""}
          </li>
        ))}
      </ul>
    </figure>
  )
}
