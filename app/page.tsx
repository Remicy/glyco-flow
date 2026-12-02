"use client"

import Link from "next/link"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { GlycogenBubble } from "@/components/bubbles"
import { Cog, Mark, SquarePenIcon, TrashIcon } from "@/components/icons"
import { EntrySheet, type SheetState } from "@/components/sheets"
import { ApiError, api } from "@/lib/client"
import { formatAbsorbHours, glycogenWaterKg, mealSettlements, recentFatGrams, simulate, type SimResult } from "@/lib/sim"
import { dayKey, formatDayLabel, formatHeader, formatTime } from "@/lib/time"
import type { Exercise, Meal, PublicSettings } from "@/lib/types"

type Data = { meals: Meal[]; exercises: Exercise[]; settings: PublicSettings }

type Row =
  | { key: string; at: number; iso: string; type: "meal"; meal: Meal }
  | { key: string; at: number; iso: string; type: "exercise"; exercise: Exercise }
  | { key: string; at: number; iso: string; type: "rest"; label: string | null; note: string | null }
  | {
      key: string
      at: number
      iso: string
      type: "settle"
      name: string
      liverCarbG: number
      muscleG: number
      burnG: number
      fatG: number
      proteinLiverG: number
    }

function pretty(n: number): string {
  if (Number.isInteger(n)) return String(n)
  const rounded = Math.round(n * 10) / 10
  return String(rounded)
}

function wholeGrams(grams: number): string {
  const rounded = Math.round(grams)
  return Number.isFinite(rounded) ? String(rounded) : "0"
}

function signedGrams(grams: number): string {
  const rounded = Math.round(grams)
  if (!Number.isFinite(rounded) || rounded === 0) return "0"
  return rounded > 0 ? `+${rounded}` : String(rounded)
}

function withDerived(rows: Row[], meals: Meal[], sim: SimResult | null, showBasal: boolean, now: number): Row[] {
  if (!sim) return rows
  const extra: Row[] = []
  if (showBasal) {
    for (const hour of sim.effects.resting) {
      const label = poolChip(hour.liver, sim.liverMax)
      extra.push({
        key: `rest:${hour.at}`,
        at: hour.at,
        iso: new Date(hour.at).toISOString(),
        type: "rest",
        label,
        note: label ? null : hour.digesting ? "消化中，不扣肝糖" : "肝糖已接近見底",
      })
    }
  }
  for (const item of mealSettlements(meals, sim.effects.meals, now)) {
    extra.push({
      key: `settle:${item.mealId}`,
      at: item.at,
      iso: new Date(item.at).toISOString(),
      type: "settle",
      name: item.name,
      liverCarbG: item.liverCarbG,
      muscleG: item.muscleG,
      burnG: item.burnG,
      fatG: item.fatG,
      proteinLiverG: item.proteinLiverG,
    })
  }
  if (extra.length === 0) return rows
  const rank = (row: Row) => (row.type === "meal" || row.type === "exercise" ? 0 : row.type === "settle" ? 1 : 2)
  return [...rows, ...extra].sort((a, b) => b.at - a.at || rank(a) - rank(b) || b.key.localeCompare(a.key))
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

function fatChip(grams: number): string | null {
  if (!(grams > 0)) return null
  const rounded = Math.round(grams)
  if (rounded <= 0) return null
  return `轉脂 ${rounded}g`
}

function poolChip(grams: number, max: number): string | null {
  if (!Number.isFinite(grams)) return null
  const rounded = Math.sign(grams) * Math.round(Math.abs(grams))
  if (rounded === 0) return null
  const pct = max > 0 ? Math.abs(Math.round((rounded / max) * 100)) : 0
  const sign = rounded > 0 ? "+" : ""
  return `${sign}${rounded}g (${pct}%)`
}

function EffectLine({ row, sim }: { row: Extract<Row, { type: "meal" | "exercise" }>; sim: SimResult }) {
  const meal = row.type === "meal" ? sim.mealChips[row.meal.id] : undefined
  const exercise = row.type === "exercise" ? sim.effects.exercises[row.exercise.id] : undefined
  const effect = meal ?? exercise
  if (!effect) return null
  const liver = poolChip(effect.liver, sim.liverMax)
  const muscle = poolChip(effect.muscle, sim.muscleMax)
  const digest = meal ? formatAbsorbHours(meal.absorbHours) : null
  const fat = meal ? fatChip(meal.fatG) : null
  if (!liver && !muscle && !digest && !fat) return null
  return (
    <p className="entry-deltas">
      {liver && <span className="delta liver">{liver} 肝</span>}
      {muscle && <span className="delta muscle">{muscle} 肌</span>}
      {digest && <span className="delta time">{digest}</span>}
      {fat && <span className="delta fat">{fat}</span>}
    </p>
  )
}

function StatsCard({ sim, now }: { sim: SimResult; now: number }) {
  if (!sim.ready) {
    return (
      <section className="stats" aria-label="糖原儲水與轉脂">
        <p className="stat-line">
          <span className="stat-label">糖原儲水</span> <span className="stat-value">資料不足</span>
        </p>
        <p className="stat-line">
          <span className="stat-label">七天轉脂總量</span> <span className="stat-value">資料不足</span>
        </p>
        <p className="stat-note">僅計碳水轉脂</p>
      </section>
    )
  }
  const water = glycogenWaterKg(sim.liver, sim.muscle).toFixed(2)
  const kcal = Math.round(recentFatGrams(sim.effects.toFatByDay, now) * 3)
  const kg = (kcal / 7700).toFixed(2)
  return (
    <section className="stats" aria-label="糖原儲水與轉脂">
      <p className="stat-line">
        <span className="stat-label">糖原儲水</span> <span className="stat-value">{water} kg</span>
      </p>
      <p className="stat-line">
        <span className="stat-label">七天轉脂總量</span>{" "}
        <span className="stat-value">
          {kcal} 卡 (約 {kg} KG)
        </span>
      </p>
      <p className="stat-note">僅計碳水轉脂</p>
    </section>
  )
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
  const shown = useMemo(
    () => withDerived(rows, data?.meals ?? [], sim, data?.settings.showBasalRows !== false, now),
    [rows, sim, data, now],
  )
  const groups = useMemo(() => {
    const out: { key: string; label: string; rows: Row[] }[] = []
    for (const row of shown) {
      const key = dayKey(row.iso)
      const last = out[out.length - 1]
      if (!last || last.key !== key) out.push({ key, label: formatDayLabel(row.iso, new Date(now)), rows: [row] })
      else last.rows.push(row)
    }
    return out
  }, [shown, now])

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
            <h1>
              <Mark />
              糖原監視器
            </h1>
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
                series={sim.series}
                now={now}
                pick={(point) => point.liver}
              />
              <GlycogenBubble
                name="肌糖"
                accent="#3ecbff"
                accent2="#5b7cff"
                ready={sim.ready}
                current={sim.muscle}
                max={sim.muscleMax}
                series={sim.series}
                now={now}
                pick={(point) => point.muscle}
              />
            </div>
            <p className="hint" data-code={sim.suggestion.code} aria-live="polite">
              <span className="hint-lamp" aria-hidden="true" />
              <span className="hint-copy">{sim.suggestion.text}</span>
            </p>
            <div className="actions">
              <button type="button" className="btn meal" onClick={() => setSheet({ type: "meal", initial: null })}>
                記錄飲食
              </button>
              <button
                type="button"
                className="btn train"
                onClick={() => setSheet({ type: "exercise", initial: null })}
              >
                記錄運動
              </button>
            </div>
            <StatsCard sim={sim} now={now} />
            {banner && <p className="form-error">{banner}</p>}
            <div className="records">
            {rows.length === 0 && <p className="empty">還沒有紀錄。先登記一餐，或一次運動。</p>}
            {groups.map((group) => (
              <section key={group.key}>
                <h3 className="day">{group.label}</h3>
                {group.rows.map((row) => {
                  if (row.type === "settle") {
                    const protein = Math.round(row.proteinLiverG)
                    return (
                      <article key={row.key} className="entry settle">
                        <div>
                          <div className="entry-top">
                            <span className="entry-time">{formatTime(row.iso)}</span>
                            <span className="entry-kind" style={{ ["--kind" as string]: "#ff4d57" }}>
                              消化結算
                            </span>
                          </div>
                          <p className="entry-detail">{row.name}</p>
                          <p className="entry-deltas">
                            <span className="delta liver">肝糖 {signedGrams(row.liverCarbG)} g</span>
                            <span className="delta muscle">肌糖 {signedGrams(row.muscleG)} g</span>
                            <span className="delta burn">燒掉 {wholeGrams(row.burnG)} g</span>
                            <span className="delta tofat">轉脂 {wholeGrams(row.fatG)} g</span>
                            {protein !== 0 && (
                              <span className="delta note">其中蛋白質轉肝糖 {signedGrams(row.proteinLiverG)} g</span>
                            )}
                          </p>
                        </div>
                      </article>
                    )
                  }
                  if (row.type === "rest") {
                    return (
                      <article key={row.key} className="entry basal">
                        <div>
                          <div className="entry-top">
                            <span className="entry-time">{formatTime(row.iso)}</span>
                            <span className="entry-kind" style={{ ["--kind" as string]: "#7d8596" }}>
                              基礎消耗
                            </span>
                          </div>
                          <p className="entry-deltas">
                            {row.label ? (
                              <span className="delta liver">{row.label} 肝</span>
                            ) : (
                              <span className="delta note">{row.note}</span>
                            )}
                          </p>
                        </div>
                      </article>
                    )
                  }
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
                        <EffectLine row={row} sim={sim} />
                      </div>
                      <div className="entry-actions">
                        <button
                          type="button"
                          className="icon-act"
                          aria-label="編輯"
                          title="編輯"
                          onClick={() => {
                            setConfirmKey(null)
                            setSheet(
                              row.type === "meal"
                                ? { type: "meal", initial: row.meal }
                                : { type: "exercise", initial: row.exercise },
                            )
                          }}
                        >
                          <SquarePenIcon />
                        </button>
                        <button
                          type="button"
                          className={confirm ? "icon-act hot" : "icon-act"}
                          aria-label={confirm ? "確定刪除" : "刪除"}
                          title={confirm ? "確定刪除" : "刪除"}
                          onClick={() => void remove(kind, id)}
                        >
                          <TrashIcon />
                        </button>
                      </div>
                    </article>
                  )
                })}
              </section>
            ))}
            </div>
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
