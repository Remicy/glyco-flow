"use client"

import { useEffect, useState, type FormEvent } from "react"
import { ApiError, api } from "@/lib/client"
import { fromTaipeiInput, toTaipeiInput } from "@/lib/time"
import type { Exercise, ExerciseKind, Meal } from "@/lib/types"

export type SheetState =
  | { type: "meal"; initial: Meal | null }
  | { type: "exercise"; initial: Exercise | null }

function parseNum(raw: string): number | null {
  const text = raw.trim()
  if (!text) return null
  const n = Number(text)
  return Number.isFinite(n) ? n : null
}

export function EntrySheet({
  sheet,
  onClose,
  onSaved,
}: {
  sheet: SheetState
  onClose: () => void
  onSaved: () => void
}) {
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const initialTime = sheet.initial ? toTaipeiInput(new Date(sheet.initial.time)) : toTaipeiInput(new Date())
  const [time, setTime] = useState(initialTime)
  const [protein, setProtein] = useState(sheet.type === "meal" && sheet.initial ? String(sheet.initial.protein) : "")
  const [fat, setFat] = useState(sheet.type === "meal" && sheet.initial ? String(sheet.initial.fat) : "")
  const [carbs, setCarbs] = useState(sheet.type === "meal" && sheet.initial ? String(sheet.initial.carbs) : "")
  const [note, setNote] = useState(sheet.type === "meal" && sheet.initial?.note ? sheet.initial.note : "")
  const initialKind: ExerciseKind = sheet.type === "exercise" && sheet.initial ? sheet.initial.kind : "strength"
  const [kind, setKind] = useState<ExerciseKind>(initialKind)
  const [upperSets, setUpperSets] = useState(
    sheet.type === "exercise" && sheet.initial ? String(sheet.initial.upperSets) : "0",
  )
  const [lowerSets, setLowerSets] = useState(
    sheet.type === "exercise" && sheet.initial ? String(sheet.initial.lowerSets) : "0",
  )
  const [upperFailure, setUpperFailure] = useState(
    sheet.type === "exercise" && sheet.initial ? sheet.initial.upperFailure : false,
  )
  const [lowerFailure, setLowerFailure] = useState(
    sheet.type === "exercise" && sheet.initial ? sheet.initial.lowerFailure : false,
  )
  const [duration, setDuration] = useState(
    sheet.type === "exercise" && sheet.initial && sheet.initial.durationMin > 0
      ? String(sheet.initial.durationMin)
      : "",
  )
  const [zone, setZone] = useState<number | null>(
    sheet.type === "exercise" && sheet.initial ? sheet.initial.zone : null,
  )

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = "hidden"
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener("keydown", onKey)
    }
  }, [onClose])

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    if (saving) return
    const iso = fromTaipeiInput(time)
    if (!iso) {
      setError("時間不對")
      return
    }
    if (Date.parse(iso) > Date.now() + 2 * 60 * 1000) {
      setError("不能登記未來的時間")
      return
    }
    setSaving(true)
    setError(null)
    try {
      if (sheet.type === "meal") {
        const p = parseNum(protein)
        const f = parseNum(fat)
        const c = parseNum(carbs)
        if (p === null || f === null || c === null || p < 0 || f < 0 || c < 0 || p > 5000 || f > 5000 || c > 5000) {
          setError("請填蛋白質、脂肪和碳水，0 到 5000。沒有就填 0。")
          setSaving(false)
          return
        }
        if (note.trim().length > 500) {
          setError("備註最多 500 字")
          setSaving(false)
          return
        }
        const payload = { protein: p, fat: f, carbs: c, time: iso, note: note.trim() || null }
        if (sheet.initial) await api(`/api/meals/${sheet.initial.id}`, { method: "PATCH", body: JSON.stringify(payload) })
        else await api("/api/meals", { method: "POST", body: JSON.stringify(payload) })
      } else {
        let payload: Record<string, unknown>
        if (kind === "strength") {
          const upper = parseNum(upperSets)
          const lower = parseNum(lowerSets)
          if (upper === null || lower === null || upper < 0 || lower < 0 || upper > 500 || lower > 500) {
            setError("組數要是 0 到 500。沒練就填 0。")
            setSaving(false)
            return
          }
          payload = { kind, time: iso, upperSets: upper, upperFailure, lowerSets: lower, lowerFailure }
        } else {
          const minutes = parseNum(duration)
          if (minutes === null || minutes <= 0 || minutes > 1440) {
            setError("分鐘要大於 0，而且不超過 1440")
            setSaving(false)
            return
          }
          if (kind === "other" && (zone === null || zone < 1 || zone > 5)) {
            setError("請選一個 Zone")
            setSaving(false)
            return
          }
          payload =
            kind === "neat"
              ? { kind, time: iso, durationMin: minutes }
              : { kind, time: iso, durationMin: minutes, zone }
        }
        if (sheet.initial) {
          await api(`/api/exercises/${sheet.initial.id}`, { method: "PATCH", body: JSON.stringify(payload) })
        } else {
          await api("/api/exercises", { method: "POST", body: JSON.stringify(payload) })
        }
      }
      onSaved()
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "連不上，請再試一次")
      setSaving(false)
    }
  }

  const title =
    sheet.type === "meal" ? (sheet.initial ? "修改飲食" : "登記飲食") : sheet.initial ? "修改運動" : "登記運動"
  const accent = sheet.type === "meal" ? "meal" : "train"

  return (
    <div className="backdrop" onMouseDown={onClose}>
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="grab" />
        <h2 id="sheet-title">{title}</h2>
        <form onSubmit={onSubmit}>
          {error && <p className="form-error">{error}</p>}
          {sheet.type === "meal" ? (
            <>
              <label className="field">
                蛋白質（g）
                <input inputMode="decimal" value={protein} onChange={(e) => setProtein(e.target.value)} placeholder="0" />
              </label>
              <label className="field">
                脂肪（g）
                <input inputMode="decimal" value={fat} onChange={(e) => setFat(e.target.value)} placeholder="0" />
              </label>
              <label className="field">
                碳水（g）
                <input inputMode="decimal" value={carbs} onChange={(e) => setCarbs(e.target.value)} placeholder="0" />
              </label>
              <label className="field">
                備註（選填）
                <textarea value={note} maxLength={500} rows={2} onChange={(e) => setNote(e.target.value)} />
              </label>
            </>
          ) : (
            <>
              <div className="seg" role="group" aria-label="運動類型">
                {(
                  [
                    ["strength", "重訓"],
                    ["neat", "NEAT"],
                    ["other", "其他"],
                  ] as const
                ).map(([id, label]) => (
                  <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)}>
                    {label}
                  </button>
                ))}
              </div>
              {kind === "strength" ? (
                <>
                  <div className="field-row">
                    <label className="field">
                      上半身組數
                      <input inputMode="numeric" value={upperSets} onChange={(e) => setUpperSets(e.target.value)} />
                    </label>
                    <label className="check">
                      <input type="checkbox" checked={upperFailure} onChange={(e) => setUpperFailure(e.target.checked)} />
                      力竭
                    </label>
                  </div>
                  <div className="field-row">
                    <label className="field">
                      下半身組數
                      <input inputMode="numeric" value={lowerSets} onChange={(e) => setLowerSets(e.target.value)} />
                    </label>
                    <label className="check">
                      <input type="checkbox" checked={lowerFailure} onChange={(e) => setLowerFailure(e.target.checked)} />
                      力竭
                    </label>
                  </div>
                  <p className="fine">全身動作算在下半身。</p>
                </>
              ) : (
                <>
                  <label className="field">
                    分鐘
                    <input inputMode="decimal" value={duration} onChange={(e) => setDuration(e.target.value)} placeholder="30" />
                  </label>
                  {kind === "other" && (
                    <div className="zones" role="group" aria-label="Zone">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button key={n} type="button" aria-pressed={zone === n} onClick={() => setZone(n)}>
                          Zone {n}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </>
          )}
          <label className="field">
            時間
            <input type="datetime-local" value={time} onChange={(e) => setTime(e.target.value)} required />
          </label>
          <div className="sheet-actions">
            <button type="button" className="btn ghost" onClick={onClose} disabled={saving}>
              取消
            </button>
            <button type="submit" className={`btn ${accent}`} disabled={saving}>
              {saving ? "儲存中…" : "儲存"}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
