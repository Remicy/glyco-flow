"use client"

import { useEffect, useState } from "react"

const WAVE =
  "M0 14 Q 12.5 4 25 14 T 50 14 T 75 14 T 100 14 T 125 14 T 150 14 T 175 14 T 200 14 V 24 H 0 Z"

export function GlycogenBubble({
  name,
  accent,
  accent2,
  ready,
  current,
  max,
}: {
  name: string
  accent: string
  accent2: string
  ready: boolean
  current: number
  max: number
}) {
  const level = ready && max > 0 ? Math.min(1, Math.max(0, current / max)) : 0
  const [shown, setShown] = useState(0)
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(level))
    return () => cancelAnimationFrame(id)
  }, [level])

  const pct = max > 0 ? Math.round((current / max) * 100) : 0
  const grams = `${Math.round(current)}/${Math.round(max)}g`

  return (
    <div
      className="orb"
      style={{ ["--accent" as string]: accent, ["--accent-2" as string]: accent2, ["--p" as string]: String(shown) }}
    >
      <div className="orb-clip" aria-hidden="true">
        {ready && (
          <div className="orb-fill">
            <svg className="orb-wave" viewBox="0 0 200 24" preserveAspectRatio="none">
              <path fill="currentColor" d={WAVE} />
            </svg>
            <svg className="orb-wave orb-wave-2" viewBox="0 0 200 24" preserveAspectRatio="none">
              <path fill="currentColor" d={WAVE} />
            </svg>
          </div>
        )}
        <div className="orb-shine" />
      </div>
      <div className="orb-copy">
        <div className="orb-name">{name}</div>
        {ready ? (
          <>
            <div className="orb-pct">{pct}%</div>
            <div className="orb-sub">{grams}</div>
          </>
        ) : (
          <div className="orb-empty">資料不足</div>
        )}
      </div>
    </div>
  )
}
