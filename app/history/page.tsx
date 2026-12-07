"use client"

import { useEffect, useState } from "react"
import { LiftChart } from "@/components/lift-chart"
import { TabBar } from "@/components/tab-bar"
import { ApiError, api } from "@/lib/client"
import { KIND_LABEL, PART_LABEL, formatVolume, type ExerciseHistory, type HistoryView } from "@/lib/lift"

export default function HistoryPage() {
  const [phase, setPhase] = useState<"load" | "ready" | "error">("load")
  const [history, setHistory] = useState<HistoryView | null>(null)
  const [seg, setSeg] = useState<"days" | "moves">("days")
  const [openDay, setOpenDay] = useState<string | null>(null)
  const [popup, setPopup] = useState<string | null>(null)

  useEffect(() => {
    api<HistoryView>("/api/training/history")
      .then((data) => {
        setHistory(data)
        setPhase("ready")
      })
      .catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 401) return
        setPhase("error")
      })
  }, [])

  return (
    <div className="page with-tabs">
      <header className="top">
        <div className="col head">
          <div className="brand">
            <h1>歷史</h1>
          </div>
        </div>
      </header>
      <main className="col stack">
        {phase === "load" && <p className="fine">載入中…</p>}
        {phase === "error" && (
          <div className="empty">
            <p>讀取失敗</p>
            <button type="button" className="btn solid" onClick={() => window.location.reload()}>
              再試一次
            </button>
          </div>
        )}
        {phase === "ready" && history && (
          <>
            <div className="stat-grid">
              <StatCard title="7 天" stats={history.stats.week} />
              <StatCard title="28 天" stats={history.stats.month} />
            </div>
            <div className="seg two" role="group" aria-label="歷史看法">
              <button type="button" aria-pressed={seg === "days"} onClick={() => setSeg("days")}>
                訓練日
              </button>
              <button type="button" aria-pressed={seg === "moves"} onClick={() => setSeg("moves")}>
                動作清單
              </button>
            </div>
            {seg === "days" && (
              <div className="day-list">
                {history.days.length === 0 && <p className="fine">還沒有訓練紀錄。</p>}
                {history.days.map((day) => {
                  const open = openDay === day.day
                  return (
                    <article className="day-card" key={day.day}>
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() => setOpenDay(open ? null : day.day)}
                      >
                        <span>{day.label}</span>
                        <span className="last-time">{day.count} 個動作</span>
                      </button>
                      {open && (
                        <div className="day-body">
                          {day.exercises.map((exercise, index) => (
                            <div key={`${exercise.name}-${index}`}>
                              <p className="day-name">{exercise.name}</p>
                              <ul className="set-lines">
                                {exercise.lines.map((line, lineIndex) => (
                                  <li key={lineIndex}>{line}</li>
                                ))}
                              </ul>
                            </div>
                          ))}
                        </div>
                      )}
                    </article>
                  )
                })}
              </div>
            )}
            {seg === "moves" && (
              <div className="move-grid">
                {history.exercises.map((exercise) => (
                  <button key={exercise.id} type="button" className="move-card" onClick={() => setPopup(exercise.id)}>
                    <strong>{exercise.name}</strong>
                    <span>{exercise.lastLabel ?? "還沒練過"}</span>
                    <span>{exercise.lastStrength ?? "—"}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </main>
      {popup && <ExercisePopup id={popup} onClose={() => setPopup(null)} />}
      <TabBar />
    </div>
  )
}

function StatCard({ title, stats }: { title: string; stats: HistoryView["stats"]["week"] }) {
  return (
    <article className="stat-card">
      <h2>{title}</h2>
      <p className="stat-days">{stats.days} 天</p>
      <p>容量 {formatVolume(stats.volumeKg)} kg</p>
      <p>
        上 {stats.sets.upper} · 下 {stats.sets.lower} · 全 {stats.sets.full}
      </p>
    </article>
  )
}

function ExercisePopup({ id, onClose }: { id: string; onClose: () => void }) {
  const [history, setHistory] = useState<ExerciseHistory | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api<ExerciseHistory>(`/api/training/exercises/${id}/history`)
      .then(setHistory)
      .catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 401) return
        setError(err instanceof ApiError ? err.detail : "讀不到這個動作")
      })
  }, [id])

  return (
    <div className="popup-page" role="dialog" aria-modal="true" aria-label={history?.exercise.name ?? "動作紀錄"}>
      <div className="col">
        <div className="popup-head">
          <button type="button" className="text-btn" onClick={onClose}>
            關閉
          </button>
          <h1>{history?.exercise.name ?? "動作"}</h1>
        </div>
        {error && <p className="form-error">{error}</p>}
        {!history && !error && <p className="fine">載入中…</p>}
        {history && (
          <>
            <p className="fine">
              {PART_LABEL[history.exercise.part]} · {KIND_LABEL[history.exercise.kind]}
            </p>
            {history.exercise.kind === "weight" && (
              <LiftChart points={history.series} caption="每次訓練容量（公斤）" />
            )}
            {history.sessions.length === 0 && <p className="fine">還沒有紀錄。</p>}
            {history.sessions.map((session) => (
              <article className="history-set" key={session.day}>
                <p className="gear-title">{session.label}</p>
                <ul className="set-lines">
                  {session.lines.map((line, index) => (
                    <li key={index}>{line}</li>
                  ))}
                </ul>
              </article>
            ))}
          </>
        )}
      </div>
    </div>
  )
}
