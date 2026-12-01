"use client"

import Link from "next/link"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { GlycogenBubble } from "@/components/bubbles"
import { Cog } from "@/components/icons"
import { EntrySheet, type SheetState } from "@/components/sheets"
import { ApiError, api } from "@/lib/client"
import { simulate } from "@/lib/sim"
import { dayKey, formatDayLabel, formatHeader, formatTime } from "@/lib/time"
import type { Exercise, Meal, PublicSettings } from "@/lib/types"

type Data = { meals: Meal[]; exercises: Exercise[]; settings: PublicSettings }

type Row =
  | { key: string; at: number; iso: string; type: "meal"; meal: Meal }
  | { key: string; at: number; iso: string; type: "exercise"; exercise: Exercise }

function pretty(n: number): string {
  if (Number.isInteger(n)) return String(n)
  const rounded = Math.round(n * 10) / 10
  return String(rounded)
}

function pct(current: number, max: number): number {
  if (max <= 0) return 0
  return Math.round((current / max) * 100)
}

function rowsOf(meals: Meal[], exercises: Exercise[]): Row[] {
  const rows: Row[] = []
  for (const meal of meals) {
    const at = Date.parse(meal.time)
    if (Number.isNaN(at)) continue
    rows.push({ key: `meal:${meal.id}`, at, iso: meal.time, type: "meal", meal })
  }
  for (const exercise of exercises) {
    const at = Date.parse(exercise.time)
    if (Number.isNaN(at)) continue
    rows.push({ key: `exercise:${exercise.id}`, at, iso: exercise.time, type: "exercise", exercise })
  }
  rows.sort((a, b) => b.at - a.at || b.key.localeCompare(a.key))
  return rows
}

function exerciseDetail(exercise: Exercise): string {
  if (exercise.kind === "strength") {
    const upper = `上半身 ${pretty(exercise.upperSets)} 組${exercise.upperFailure ? " · 力竭" : ""}`
    const lower = `下半身 ${pretty(exercise.lowerSets)} 組${exercise.lowerFailure ? " · 力竭" : ""}`
    return `${upper}　${lower}`
  }
  if (exercise.kind === "neat") return `${pretty(exercise.durationMin)} 分鐘`
  return `Zone ${exercise.zone ?? "—"} · ${pretty(exercise.durationMin)} 分鐘`
}

export default function HomePage() {
  const [phase, setPhase] = useState<"load" | "ready" | "error">("load")
  const [data, setData] = useState<Data | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [banner, setBanner] = useState<string | null>(null)
  const [sheet, setSheet] = useState<SheetState | null>(null)
  const [confirmKey, setConfirmKey] = useState<string | null>(null)
  const loaded = useRef(false)

  const reload = useCallback(async () => {
    try {
      const [meals, exercises, settings] = await Promise.all([
        api<{ meals: Meal[] }>("/api/meals"),
        api<{ exercises: Exercise[] }>("/api/exercises"),
        api<PublicSettings>("/api/settings"),
      ])
      setData({ meals: meals.meals, exercises: exercises.exercises, settings })
      setNow(Date.now())
      setPhase("ready")
      setBanner(null)
      setConfirmKey(null)
      loaded.current = true
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return
      if (!loaded.current) setPhase("error")
      else setBanner("更新失敗，先顯示剛剛的數字")
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000)
    const onVis = () => {
      if (document.visibilityState === "visible") void reload()
    }
    document.addEventListener("visibilitychange", onVis)
    return () => {
      clearInterval(id)
      document.removeEventListener("visibilitychange", onVis)
    }
  }, [reload])

  const sim = useMemo(() => {
    if (!data) return null
    return simulate({ meals: data.meals, exercises: data.exercises, settings: data.settings, now })
  }, [data, now])

  const rows = useMemo(() => (data ? rowsOf(data.meals, data.exercises) : []), [data])
  const groups = useMemo(() => {
    const out: { key: string; label: string; rows: Row[] }[] = []
    for (const row of rows) {
      const key = dayKey(row.iso)
      const last = out[out.length - 1]
      if (!last || last.key !== key) out.push({ key, label: formatDayLabel(row.iso, new Date(now)), rows: [row] })
      else last.rows.push(row)
    }
    return out
  }, [rows, now])

  async function remove(kind: "meals" | "exercises", id: string) {
    const key = `${kind}:${id}`
    if (confirmKey !== key) {
      setConfirmKey(key)
      return
    }
    setConfirmKey(null)
    try {
      await api(`/api/${kind}/${id}`, { method: "DELETE" })
      await reload()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return
      setBanner(err instanceof ApiError ? err.detail : "刪除失敗")
    }
  }

  return (
    <div className="page">
      <header className="top">
        <div className="col head">
          <div className="brand">
            <h1>糖原監視器</h1>
            {phase === "ready" && <p className="now">{formatHeader(new Date(now))}</p>}
          </div>
          <Link href="/settings" className="icon-btn" aria-label="設定">
            <Cog />
          </Link>
        </div>
      </header>
      <main className="col">
        {phase === "load" && (
          <>
            <div className="skel-row" aria-hidden="true">
              <div className="skel-orb" />
              <div className="skel-orb" />
            </div>
            <p className="fine load-note">載入中…</p>
          </>
        )}
        {phase === "error" && (
          <div className="empty">
            <p>讀取失敗</p>
            <button type="button" className="btn solid" onClick={() => void reload()}>
              再試一次
            </button>
          </div>
        )}
        {phase === "ready" && data && sim && (
          <>
            {!data.settings.configured && (
              <Link href="/settings" className="banner">
                現在用預設體重 70 kg、骨骼肌 30 kg。點這裡改成你的。
              </Link>
            )}
            <div className="pair">
              <GlycogenBubble
                name="肝糖"
                accent="#ffb020"
                accent2="#ff7a18"
                ready={sim.ready}
                current={sim.liver}
                max={sim.liverMax}
              />
              <GlycogenBubble
                name="肌糖"
                accent="#3ecbff"
                accent2="#5b7cff"
                ready={sim.ready}
                current={sim.muscle}
                max={sim.muscleMax}
              />
            </div>
            {sim.ready && sim.muscleMax > 0 && (
              <p className="pools">
                上半身 {pct(sim.upper, sim.upperMax)}% · 下半身 {pct(sim.lower, sim.lowerMax)}%
              </p>
            )}
            <p className="hint" data-code={sim.suggestion.code} aria-live="polite">
              {sim.suggestion.text}
            </p>
            <div className="actions">
              <button type="button" className="btn meal" onClick={() => setSheet({ type: "meal", initial: null })}>
                登記飲食
              </button>
              <button
                type="button"
                className="btn train"
                onClick={() => setSheet({ type: "exercise", initial: null })}
              >
                登記運動
              </button>
            </div>
            {banner && <p className="form-error">{banner}</p>}
            <div className="hist-head">
              <h2>紀錄</h2>
              {rows.length > 0 && <span>{rows.length}</span>}
            </div>
            {rows.length === 0 && <p className="empty">還沒有紀錄。先登記一餐，或一次運動。</p>}
            {groups.map((group) => (
              <section key={group.key}>
                <h3 className="day">{group.label}</h3>
                {group.rows.map((row) => {
                  const id = row.type === "meal" ? row.meal.id : row.exercise.id
                  const kind = row.type === "meal" ? "meals" : "exercises"
                  const confirm = confirmKey === `${kind}:${id}`
                  return (
                    <article key={row.key} className="entry">
                      <div>
                        <div className="entry-top">
                          <span className="entry-time">{formatTime(row.iso)}</span>
                          <span
                            className="entry-kind"
                            style={{
                              ["--kind" as string]: row.type === "meal" ? "var(--liver)" : "var(--muscle)",
                            }}
                          >
                            {row.type === "meal"
                              ? "飲食"
                              : row.exercise.kind === "strength"
                                ? "重訓"
                                : row.exercise.kind === "neat"
                                  ? "NEAT"
                                  : "其他"}
                          </span>
                        </div>
                        <p className="entry-detail">
                          {row.type === "meal"
                            ? `蛋白 ${pretty(row.meal.protein)}g · 脂肪 ${pretty(row.meal.fat)}g · 碳水 ${pretty(row.meal.carbs)}g`
                            : exerciseDetail(row.exercise)}
                        </p>
                        {row.type === "meal" && row.meal.note && <p className="entry-note">{row.meal.note}</p>}
                      </div>
                      <div className="entry-actions">
                        <button
                          type="button"
                          className="text-btn"
                          onClick={() => {
                            setConfirmKey(null)
                            setSheet(
                              row.type === "meal"
                                ? { type: "meal", initial: row.meal }
                                : { type: "exercise", initial: row.exercise },
                            )
                          }}
                        >
                          編輯
                        </button>
                        <button
                          type="button"
                          className={confirm ? "text-btn hot" : "text-btn danger"}
                          onClick={() => void remove(kind, id)}
                        >
                          {confirm ? "確定刪除" : "刪除"}
                        </button>
                      </div>
                    </article>
                  )
                })}
              </section>
            ))}
          </>
        )}
      </main>
      {sheet && (
        <EntrySheet
          key={`${sheet.type}:${sheet.initial?.id ?? "new"}`}
          sheet={sheet}
          onClose={() => setSheet(null)}
          onSaved={() => {
            setSheet(null)
            void reload()
          }}
        />
      )}
    </div>
  )
}
