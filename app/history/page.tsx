"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { LiftChart } from "@/components/lift-chart"
import { TabBar } from "@/components/tab-bar"
import { ApiError, api } from "@/lib/client"
import type { HistoryDay, MoveHistory } from "@/lib/lift"
import { taipeiToday } from "@/lib/lift"

type HistoryPayload = { days: HistoryDay[]; moves: { id: string; name: string }[] }

export default function HistoryPage() {
  const [tab, setTab] = useState<"days" | "moves">("days")
  const [payload, setPayload] = useState<HistoryPayload | null>(null)
  const [phase, setPhase] = useState<"load" | "ready" | "error">("load")
  const [moveId, setMoveId] = useState("")
  const [history, setHistory] = useState<MoveHistory | null>(null)
  const today = taipeiToday()

  useEffect(() => {
    api<HistoryPayload>("/api/training/days")
      .then((data) => {
        setPayload(data)
        setMoveId(data.moves[0]?.id ?? "")
        setPhase("ready")
      })
      .catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 401) return
        setPhase("error")
      })
  }, [])

  useEffect(() => {
    if (!moveId) {
      setHistory(null)
      return
    }
    let cancel = false
    api<MoveHistory>(`/api/training/moves/${moveId}`)
      .then((data) => {
        if (!cancel) setHistory(data)
      })
      .catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 401) return
        if (!cancel) setHistory(null)
      })
    return () => {
      cancel = true
    }
  }, [moveId])

  return (
    <div className="page with-tabs">
      <header className="top">
        <div className="col head">
          <div className="brand">
            <h1>歷史</h1>
          </div>
        </div>
      </header>
      <main className="col">
        <div className="seg history-seg" role="tablist" aria-label="歷史">
          <button type="button" aria-pressed={tab === "days"} onClick={() => setTab("days")}>
            課表
          </button>
          <button type="button" aria-pressed={tab === "moves"} onClick={() => setTab("moves")}>
            動作
          </button>
        </div>
        {phase === "load" && <p className="fine">載入中…</p>}
        {phase === "error" && <p className="empty">讀取失敗</p>}
        {phase === "ready" && tab === "days" && payload && payload.days.length === 0 && (
          <p className="empty">還沒有訓練紀錄。</p>
        )}
        {phase === "ready" && tab === "days" && payload && (
          <div className="records">
            {payload.days.map((day) => (
              <Link key={day.day} href={day.day === today ? "/train" : `/train?day=${day.day}`} className="history-day">
                <span className="day">{day.label}</span>
                {day.lines.map((line, index) => (
                  <span key={`${line.name}-${index}`} className="history-line">
                    <b>{line.name}</b> {line.shorts.join("、") || "沒有組數"}
                  </span>
                ))}
              </Link>
            ))}
          </div>
        )}
        {phase === "ready" && tab === "moves" && payload && payload.moves.length === 0 && (
          <p className="empty">還沒有動作。先到訓練加一個。</p>
        )}
        {phase === "ready" && tab === "moves" && payload && payload.moves.length > 0 && (
          <>
            <label className="field">
              動作
              <select value={moveId} onChange={(event) => setMoveId(event.target.value)}>
                {payload.moves.map((move) => (
                  <option key={move.id} value={move.id}>
                    {move.name}
                  </option>
                ))}
              </select>
            </label>
            {history && history.unit && <LiftChart points={history.series} unit={history.unit} />}
            {history && !history.unit && <p className="fine">還沒有次數或數字重量可以畫。</p>}
            <p className="fine">重量欄是純數字就畫公斤。像「5號」這種文字改畫次數；兩種都有時，曲線只留公斤。</p>
            {history?.sessions.map((session) => (
              <section key={session.day} className="lift-card">
                <h2>{session.label}</h2>
                {session.sets.map((set) => (
                  <p key={set.id} className="history-set">
                    <span>{set.short}</span>
                    {set.note && <span className="entry-note"> {set.note}</span>}
                    {set.formula && <span className="formula">{set.formula}</span>}
                  </p>
                ))}
              </section>
            ))}
          </>
        )}
      </main>
      <TabBar />
    </div>
  )
}
