"use client"

import { useEffect, useState } from "react"
import type { LevelSample } from "@/lib/sim"

const WAVE =
  "M0 14 Q 12.5 4 25 14 T 50 14 T 75 14 T 100 14 T 125 14 T 150 14 T 175 14 T 200 14 V 24 H 0 Z"
const DAY = 24 * 3_600_000

function hourLabel(at: number): string {
  const text = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    hour: "2-digit",
    hourCycle: "h23",
  }).format(new Date(at))
  return text === "24" ? "00" : text
}

function PoolChart({
  name,
  color,
  max,
  series,
  now,
  pick,
}: {
  name: string
  color: string
  max: number
  series: LevelSample[]
  now: number
  pick: (point: LevelSample) => number
}) {
  if (series.length === 0 || max <= 0) return <div className="orb-empty">資料不足</div>
  const start = now - DAY
  const plot = { x: 14, y: 24, w: 72, h: 50 }
  const xOf = (at: number) => plot.x + ((at - start) / DAY) * plot.w
  const yOf = (grams: number) => {
    const pct = Math.min(1, Math.max(0, grams / max))
    return plot.y + (1 - pct) * plot.h
  }
  const line = series
    .map((point) => `${xOf(point.at).toFixed(2)},${yOf(pick(point)).toFixed(2)}`)
    .join(" ")
  const ticks = [0, 12, 24].map((hour, index) => {
    const at = start + (hour / 24) * DAY
    return { x: [32, 50, 68][index], text: hourLabel(at) }
  })
  return (
    <svg className="orb-chart" viewBox="0 0 100 100" role="img" aria-label={`${name}過去 24 小時`}>
      <text x="50" y="14" textAnchor="middle" className="chart-title">
        24 小時
      </text>
      {[0, 0.5, 1].map((mark) => {
        const y = yOf(mark * max)
        const label = String(Math.round(mark * 100))
        return (
          <g key={label}>
            <line x1={plot.x} x2={plot.x + plot.w} y1={y} y2={y} className="chart-grid" />
            <text x={plot.x + 1.5} y={y - 1.2} textAnchor="start" className="chart-label">
              {label}
            </text>
          </g>
        )
      })}
      <polyline points={line} fill="none" stroke={color} strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" />
      {ticks.map((tick) => (
        <text key={tick.x} x={tick.x} y="86" textAnchor="middle" className="chart-label">
          {tick.text}
        </text>
      ))}
    </svg>
  )
}

export function GlycogenBubble({
  name,
  accent,
  accent2,
  ready,
  current,
  max,
  series,
  now,
  pick,
}: {
  name: string
  accent: string
  accent2: string
  ready: boolean
  current: number
  max: number
  series: LevelSample[]
  now: number
  pick: (point: LevelSample) => number
}) {
  const level = ready && max > 0 ? Math.min(1, Math.max(0, current / max)) : 0
  const [shown, setShown] = useState(0)
  const [flipped, setFlipped] = useState(false)
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(level))
    return () => cancelAnimationFrame(id)
  }, [level])

  const pct = max > 0 ? Math.round((current / max) * 100) : 0
  const grams = `${Math.round(current)}/${Math.round(max)}g`

  return (
    <button
      type="button"
      className={flipped ? "orb flipped" : "orb"}
      style={{ ["--accent" as string]: accent, ["--accent-2" as string]: accent2, ["--p" as string]: String(shown) }}
      aria-pressed={flipped}
      aria-label={flipped ? `回到${name}水位` : `查看${name}過去 24 小時`}
      onClick={() => setFlipped((value) => !value)}
    >
      <span className="orb-inner">
        <span className="orb-face orb-front">
          <span className="orb-clip" aria-hidden="true">
            {ready && (
              <span className="orb-fill">
                <svg className="orb-wave" viewBox="0 0 200 24" preserveAspectRatio="none">
                  <path fill="currentColor" d={WAVE} />
                </svg>
                <svg className="orb-wave orb-wave-2" viewBox="0 0 200 24" preserveAspectRatio="none">
                  <path fill="currentColor" d={WAVE} />
                </svg>
              </span>
            )}
            <span className="orb-shine" />
          </span>
          <span className="orb-copy">
            <span className="orb-name">{name}</span>
            {ready ? (
              <>
                <span className="orb-pct">{pct}%</span>
                <span className="orb-sub">{grams}</span>
              </>
            ) : (
              <span className="orb-empty">資料不足</span>
            )}
          </span>
        </span>
        <span className="orb-face orb-back">
          <PoolChart name={name} color={accent} max={max} series={series} now={now} pick={pick} />
        </span>
      </span>
    </button>
  )
}
