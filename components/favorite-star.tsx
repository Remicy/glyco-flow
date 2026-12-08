"use client"

import { Star } from "lucide-react"

export function FavoriteStar({ name, on, onToggle }: { name: string; on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={on ? "icon-act star on" : "icon-act star"}
      aria-pressed={on}
      aria-label={on ? `取消常用，${name}` : `設為常用，${name}`}
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        onToggle()
      }}
    >
      <Star size={18} strokeWidth={1.8} fill={on ? "currentColor" : "none"} />
    </button>
  )
}
