"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"

const tabs = [
  { href: "/", label: "糖原", icon: "gauge" },
  { href: "/train", label: "訓練", icon: "dumbbell" },
  { href: "/history", label: "歷史", icon: "clock" },
  { href: "/settings", label: "設定", icon: "cog" },
] as const

export function TabBar() {
  const path = usePathname()
  return (
    <nav className="tabbar" aria-label="主要">
      {tabs.map((tab) => {
        const current = tab.href === "/" ? path === "/" : path === tab.href || path.startsWith(`${tab.href}/`)
        return (
          <Link key={tab.href} href={tab.href} aria-current={current ? "page" : undefined}>
            <TabIcon name={tab.icon} />
            {tab.label}
          </Link>
        )
      })}
    </nav>
  )
}

function TabIcon({ name }: { name: (typeof tabs)[number]["icon"] }) {
  const common = {
    width: 22,
    height: 22,
    viewBox: "0 0 24 24",
    fill: "none",
    "aria-hidden": true as const,
  }
  if (name === "gauge") {
    return (
      <svg {...common}>
        <path d="m12 14 4-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M3.34 19a10 10 0 1 1 17.32 0" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    )
  }
  if (name === "dumbbell") {
    return (
      <svg {...common}>
        <path d="M6 8v8M18 8v8M3 10v4M21 10v4M6 12h12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    )
  }
  if (name === "clock") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="8" stroke="currentColor" strokeWidth="1.8" />
        <path d="M12 8v5l3 2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M5.8 5.8l1.4 1.4M16.8 16.8l1.4 1.4M18.2 5.8l-1.4 1.4M7.2 16.8l-1.4 1.4"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  )
}
