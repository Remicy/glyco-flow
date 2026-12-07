"use client"

import { Suspense, useEffect, useRef, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { TabBar } from "@/components/tab-bar"
import { ApiError, api } from "@/lib/client"
import {
  detailFormula,
  detailTotal,
  formatKg,
  freshDetail,
  isDayKey,
  taipeiToday,
  type DayView,
  type LiftDetail,
} from "@/lib/lift"
import { addCalendarDays } from "@/lib/time"

export default function TrainPage() {
  return (
    <Suspense
      fallback={
        <div className="page with-tabs">
          <p className="fine load-note">載入中…</p>
          <TabBar />
        </div>
      }
    >
      <TrainScreen />
    </Suspense>
  )
}

function TrainScreen() {
  const router = useRouter()
  const params = useSearchParams()
  const today = taipeiToday()
  const requested = params.get("day")
  const day = requested && isDayKey(requested) && requested <= today ? requested : today
  const [view, setView] = useState<DayView | null>(null)
  const [phase, setPhase] = useState<"load" | "ready" | "error">("load")
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [confirmBlock, setConfirmBlock] = useState<string | null>(null)

  useEffect(() => {
    let cancel = false
    setPhase("load")
    setView(null)
    api<DayView>(`/api/training/days/${day}`)
      .then((next) => {
        if (cancel) return
        setView(next)
        setPhase("ready")
      })
      .catch((err: unknown) => {
        if (cancel || (err instanceof ApiError && err.status === 401)) return
        setPhase("error")
      })
    return () => {
      cancel = true
    }
  }, [day])

  function go(next: string) {
    if (!isDayKey(next) || next > today) return
    router.push(next === today ? "/train" : `/train?day=${next}`)
  }

  async function mutate(path: string, init?: RequestInit) {
    try {
      setView(await api<DayView>(path, init))
      setError(null)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return
      setError(err instanceof ApiError ? err.detail : "沒有寫入，請再試一次")
    }
  }

  return (
    <div className="page with-tabs">
      <header className="top">
        <div className="col head">
          <div className="brand">
            <h1>訓練</h1>
          </div>
          <button type="button" className="icon-btn add-hit" aria-label="加入動作" onClick={() => setAdding(true)}>
            ＋
          </button>
        </div>
      </header>
      <main className="col">
        <div className="date-nav">
          <button type="button" onClick={() => go(addCalendarDays(day, -1))}>
            前一天
          </button>
          <label>
            <span className="sr-only">日期</span>
            <input type="date" value={day} max={today} onChange={(event) => go(event.target.value)} />
          </label>
          <button type="button" onClick={() => go(addCalendarDays(day, 1))} disabled={day === today}>
            後一天
          </button>
        </div>
        {view && <p className="now day-caption">{view.label}</p>}
        {error && <p className="form-error">{error}</p>}
        {phase === "load" && <p className="fine">載入中…</p>}
        {phase === "error" && (
          <div className="empty">
            <p>讀取失敗</p>
            <button type="button" className="btn solid" onClick={() => go(day)}>
              再試一次
            </button>
          </div>
        )}
        {phase === "ready" && view && view.blocks.length === 0 && (
          <div className="empty">
            <p>這天還沒有訓練。</p>
            <button type="button" className="btn solid" onClick={() => setAdding(true)}>
              加入動作
            </button>
          </div>
        )}
        {phase === "ready" &&
          view &&
          view.blocks.map((block) => (
            <section className="lift-card" key={block.id}>
              <div className="lift-head">
                <div>
                  <h2>{block.name}</h2>
                  {block.last && (
                    <p className="last-time">
                      上次 {block.last.label}
                      {block.last.shorts.length > 0 ? ` · ${block.last.shorts.join("、")}` : ""}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  className={confirmBlock === block.id ? "text-btn danger hot" : "text-btn danger"}
                  onClick={() => {
                    if (confirmBlock !== block.id) {
                      setConfirmBlock(block.id)
                      return
                    }
                    setConfirmBlock(null)
                    void mutate(`/api/training/blocks/${block.id}?day=${day}`, { method: "DELETE" })
                  }}
                >
                  {confirmBlock === block.id ? "確定刪除" : "刪除"}
                </button>
              </div>
              {block.sets.map((set, index) => (
                <SetEditor
                  key={set.id}
                  index={index}
                  set={set}
                  plates={view.gear.plates}
                  bars={view.gear.bars}
                  onError={setError}
                  onSave={(body) => mutate(`/api/training/sets/${set.id}?day=${day}`, { method: "PATCH", body: JSON.stringify(body) })}
                  onDelete={() => mutate(`/api/training/sets/${set.id}?day=${day}`, { method: "DELETE" })}
                />
              ))}
              <button
                type="button"
                className="text-btn"
                onClick={() => void mutate(`/api/training/blocks/${block.id}/sets?day=${day}`, { method: "POST" })}
              >
                ＋ 加一組
              </button>
            </section>
          ))}
      </main>
      {adding && view && (
        <AddMove
          moves={view.moves}
          onClose={() => setAdding(false)}
          onAdd={async (name) => {
            await mutate(`/api/training/days/${day}/blocks`, { method: "POST", body: JSON.stringify({ name }) })
            setAdding(false)
          }}
        />
      )}
      <TabBar />
    </div>
  )
}

function AddMove({
  moves,
  onClose,
  onAdd,
}: {
  moves: { id: string; name: string }[]
  onClose: () => void
  onAdd: (name: string) => Promise<void>
}) {
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)
  const query = name.trim().toLowerCase()
  const shown = (query ? moves.filter((move) => move.name.toLowerCase().includes(query)) : moves).slice(0, 8)

  async function submit(value: string) {
    if (busy) return
    setBusy(true)
    try {
      await onAdd(value)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="backdrop" onMouseDown={onClose}>
      <form
        className="sheet"
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={(event) => {
          event.preventDefault()
          void submit(name)
        }}
      >
        <div className="grab" />
        <h2>加入動作</h2>
        <label className="field">
          動作名稱
          <input
            autoFocus
            value={name}
            placeholder="例如 深蹲、引體向上"
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        {shown.length > 0 && (
          <div className="suggest-list">
            {shown.map((move) => (
              <button key={move.id} type="button" onClick={() => void submit(move.name)}>
                {move.name}
              </button>
            ))}
          </div>
        )}
        <div className="sheet-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="btn solid" disabled={busy}>
            加入
          </button>
        </div>
      </form>
    </div>
  )
}

type SetBody = { weightText: string; reps: number | null; note: string | null; detail: LiftDetail | null }

function SetEditor({
  index,
  set,
  bars,
  plates,
  onSave,
  onDelete,
  onError,
}: {
  index: number
  set: DayView["blocks"][number]["sets"][number]
  bars: { id: string; kg: number }[]
  plates: { id: string; kg: number }[]
  onSave: (body: SetBody) => Promise<void>
  onDelete: () => Promise<void>
  onError: (message: string | null) => void
}) {
  const [weight, setWeight] = useState(set.weightText)
  const [reps, setReps] = useState(set.reps == null ? "" : String(set.reps))
  const [note, setNote] = useState(set.note ?? "")
  const [detailOn, setDetailOn] = useState(set.detail != null)
  const [detail, setDetail] = useState<LiftDetail>(set.detail ?? freshDetail(plates))
  const [confirm, setConfirm] = useState(false)
  const tail = useRef(Promise.resolve())

  function repsValue(raw: string): number | null | undefined {
    const text = raw.trim()
    if (!text) return null
    if (!/^\d+$/.test(text) || Number(text) > 999) return undefined
    return Number(text)
  }

  function save(next: { weight?: string; reps?: string; note?: string; detail: LiftDetail | null }) {
    const parsed = repsValue(next.reps ?? reps)
    if (parsed === undefined) {
      onError("次數要是 0 到 999 的整數")
      return
    }
    onError(null)
    const body: SetBody = {
      weightText: (next.weight ?? weight).trim(),
      reps: parsed,
      note: (next.note ?? note).trim() || null,
      detail: next.detail,
    }
    tail.current = tail.current.then(() => onSave(body)).catch(() => undefined)
  }

  function applyDetail(next: LiftDetail) {
    const filled = formatKg(detailTotal(next))
    setDetail(next)
    setDetailOn(true)
    setWeight(filled)
    save({ weight: filled, detail: next })
  }

  const barChoices = [{ kg: 0, label: "不用槓" }, ...bars.map((bar) => ({ kg: bar.kg, label: formatKg(bar.kg) }))]
  if (!barChoices.some((choice) => Math.abs(choice.kg - detail.barKg) < 0.0005)) {
    barChoices.push({ kg: detail.barKg, label: formatKg(detail.barKg) })
  }

  return (
    <div className="set-block">
      <p className="set-index">第 {index + 1} 組</p>
      <label className="field">
        重量
        <input
          value={weight}
          placeholder="例如 60 或 5號"
          autoComplete="off"
          onChange={(event) => setWeight(event.target.value)}
          onBlur={() => save({ weight, detail: detailOn ? detail : null })}
        />
      </label>
      <div className="set-grid">
        <label className="field">
          次數
          <input
            inputMode="numeric"
            value={reps}
            placeholder="選填"
            onChange={(event) => setReps(event.target.value)}
            onBlur={() => save({ reps, detail: detailOn ? detail : null })}
          />
        </label>
        <label className="field">
          備註
          <input
            value={note}
            placeholder="例如 槓位"
            onChange={(event) => setNote(event.target.value)}
            onBlur={() => save({ note, detail: detailOn ? detail : null })}
          />
        </label>
      </div>
      <div className="set-tools">
        <button
          type="button"
          className="text-btn"
          aria-expanded={detailOn}
          onClick={() => {
            if (detailOn) {
              setDetailOn(false)
              save({ detail: null })
              return
            }
            applyDetail(detail.rows.length > 0 || detail.barKg > 0 ? detail : freshDetail(plates))
          }}
        >
          詳細記錄
        </button>
        <button
          type="button"
          className={confirm ? "text-btn danger hot" : "text-btn danger"}
          onClick={() => {
            if (!confirm) {
              setConfirm(true)
              return
            }
            void onDelete()
          }}
        >
          {confirm ? "確定刪除" : "刪除"}
        </button>
      </div>
      {detailOn && (
        <div className="detail-panel">
          <p className="gear-title">空槓</p>
          <div className="chip-row">
            {barChoices.map((choice) => (
              <button
                key={`${choice.label}-${choice.kg}`}
                type="button"
                aria-pressed={Math.abs(choice.kg - detail.barKg) < 0.0005}
                onClick={() => applyDetail({ ...detail, barKg: choice.kg })}
              >
                {choice.label}
              </button>
            ))}
          </div>
          <p className="gear-title">單邊槓片</p>
          {plates.length === 0 && detail.rows.length === 0 && <p className="fine">請先在設定加入槓片。</p>}
          {detail.rows.map((row, rowIndex) => {
            const options = plates.map((plate) => plate.kg)
            if (!options.some((kg) => Math.abs(kg - row.kg) < 0.0005)) options.push(row.kg)
            return (
              <div className="plate-row" key={`${row.kg}-${rowIndex}`}>
                <select
                  aria-label={`第 ${rowIndex + 1} 列槓片`}
                  value={String(row.kg)}
                  onChange={(event) => {
                    const kg = Number(event.target.value)
                    applyDetail({
                      ...detail,
                      rows: detail.rows.map((item, index) => (index === rowIndex ? { ...item, kg } : item)),
                    })
                  }}
                >
                  {options.map((kg) => (
                    <option key={kg} value={kg}>
                      {formatKg(kg)}
                    </option>
                  ))}
                </select>
                <div className="stepper">
                  <button
                    type="button"
                    aria-label="少一片"
                    disabled={row.count <= 1}
                    onClick={() =>
                      applyDetail({
                        ...detail,
                        rows: detail.rows.map((item, index) =>
                          index === rowIndex ? { ...item, count: item.count - 1 } : item,
                        ),
                      })
                    }
                  >
                    −
                  </button>
                  <span>{row.count}</span>
                  <button
                    type="button"
                    aria-label="多一片"
                    disabled={row.count >= 30}
                    onClick={() =>
                      applyDetail({
                        ...detail,
                        rows: detail.rows.map((item, index) =>
                          index === rowIndex ? { ...item, count: item.count + 1 } : item,
                        ),
                      })
                    }
                  >
                    ＋
                  </button>
                </div>
                <button
                  type="button"
                  className="text-btn danger"
                  onClick={() => applyDetail({ ...detail, rows: detail.rows.filter((_, index) => index !== rowIndex) })}
                >
                  移除
                </button>
              </div>
            )
          })}
          <button
            type="button"
            className="text-btn"
            onClick={() => {
              const kg = plates[0]?.kg ?? detail.rows[0]?.kg
              if (kg == null) return
              applyDetail({ ...detail, rows: [...detail.rows, { kg, count: 1 }] })
            }}
          >
            ＋ 加一列
          </button>
          <p className="formula">{detailFormula(detail)}</p>
        </div>
      )}
    </div>
  )
}
