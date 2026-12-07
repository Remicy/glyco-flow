"use client"

import { useEffect, useState, type ReactNode } from "react"
import { formatHeader } from "@/lib/time"

export function PageHeader({ title, icon }: { title: string; icon: ReactNode }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(id)
  }, [])
  return (
    <header className="top">
      <div className="col head">
        <div className="brand">
          <h1>
            {icon}
            {title}
          </h1>
          <p className="now">{formatHeader(now)}</p>
        </div>
      </div>
    </header>
  )
}
