"use client"

import { useEffect, useRef, useState } from "react"
import { TabBar } from "@/components/tab-bar"
import { ApiError, api } from "@/lib/client"
import {
  KIND_LABEL,
  PART_LABEL,
  PARTS,
  KINDS,
  detailFormula,
  detailTotal,
  formatKg,
  freshDetail,
  type Board,
  type BodyPart,
  type Catalog,
  type DraftSet,
  type EntryView,
  type Intensity,
  type LiftDetail,
} from "@/lib/lift"

type Row = {
  key: string
  strength: string
  reps: string
  unit: "kg" | "lbs"
  detailOn: boolean
  detail: LiftDetail
}

export default function TrainPage() {
  const [phase, setPhase] = useState<"load" | "ready" | "error">("load")
  const [board, setBoard] = useState<Board | null>(null)
  const [day, setDay] = useState("")
  const [pick, setPick] = useState("")
  const [rows, setRows] = useState<Row[]>([])
  const [newName, setNewName] = useState("")
  const [newPart, setNewPart] = useState<BodyPart>("upper")
  const [newKind, setNewKind] = useState<Intensity>("other")
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const keys = useRef(0)

  function nextKey() {
    keys.current += 1
    return `row-${keys.current}`
  }

  useEffect(() => {
    api<Board>("/api/training/board")
      .then((data) => {
        setBoard(data)
        setDay(data.day)
        setPhase("ready")
      })
      .catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 401) return
        setPhase("error")
      })
  }, [])

  async function loadDay(nextDay: string) {
    const data = await api<Board>(`/api/training/board?day=${encodeURIComponent(nextDay)}`)
    setBoard(data)
    setDay(data.day)
    if (pick && pick !== "new") {
      const previous = data.previous[pick]
      const source = previous && previous.length > 0 ? previous : [null]
      setRows(source.map((set) => rowFrom(set, data.plates, nextKey())))
    }
    return data
  }

  function choose(value: string) {
    setPick(value)
    setError(null)
    if (!board || !value || value === "new") {
      setRows([])
      return
    }
    const previous = board.previous[value]
    const source = previous && previous.length > 0 ? previous : [null]
    setRows(source.map((set) => rowFrom(set, board.plates, nextKey())))
  }

  const exercise = board?.exercises.find((item) => item.id === pick) ?? null

  async function addExercise() {
    const name = newName.trim()
    if (!name) {
      setError("請輸入動作名稱")
      return
    }
    setBusy(true)
    try {
      const saved = await api<{ catalog: Catalog; id: string }>("/api/training/exercises", {
        method: "POST",
        body: JSON.stringify({ name, part: newPart, kind: newKind }),
      })
      setBoard((current) => (current ? { ...current, exercises: saved.catalog.exercises } : current))
      setPick(saved.id)
      setRows(board ? [rowFrom(null, board.plates, nextKey())] : [])
      setNewName("")
      setError(null)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return
      setError(err instanceof ApiError ? err.detail : "沒有加入")
    } finally {
      setBusy(false)
    }
  }

  async function record() {
    if (!exercise) return
    const sets = rowsToSets(rows, exercise.kind)
    if (!sets.ok) {
      setError(sets.detail)
      return
    }
    setBusy(true)
    try {
      const target = day || board?.today
      setBoard(
        await api<Board>("/api/training/entries", {
          method: "POST",
          body: JSON.stringify({ exerciseId: exercise.id, sets: sets.sets, day: target }),
        }),
      )
      setPick("")
      setRows([])
      setError(null)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return
      setError(err instanceof ApiError ? err.detail : "沒有寫入")
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="page with-tabs">
      <header className="top">
        <div className="col head">
          <div className="brand">
            <h1>訓練</h1>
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
        {phase === "ready" && board && (
          <>
            <section className="composer">
              {error && <p className="form-error">{error}</p>}
              <label className="field">
                日期
                <input
                  type="date"
                  value={day || board.today}
                  max={board.today}
                  onChange={(event) => {
                    const value = event.target.value
                    if (!value) return
                    if (value > board.today) {
                      setError("不能記錄未來的日期")
                      return
                    }
                    setError(null)
                    void loadDay(value).catch((err: unknown) => {
                      if (err instanceof ApiError && err.status === 401) return
                      setError(err instanceof ApiError ? err.detail : "日期沒有換過去")
                    })
                  }}
                />
              </label>
              <label className="field">
                動作
                <select value={pick} onChange={(event) => choose(event.target.value)}>
                  <option value="">選擇動作</option>
                  {PARTS.map((part) => {
                    const items = board.exercises.filter((item) => item.part === part)
                    if (items.length === 0) return null
                    return (
                      <optgroup key={part} label={PART_LABEL[part]}>
                        {items.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                      </optgroup>
                    )
                  })}
                  <option value="new">新增動作…</option>
                </select>
              </label>
              {pick === "new" && (
                <div className="new-move">
                  <input
                    value={newName}
                    placeholder="動作名稱"
                    aria-label="新動作名稱"
                    onChange={(event) => setNewName(event.target.value)}
                  />
                  <div className="ex-meta">
                    <select aria-label="部位" value={newPart} onChange={(event) => setNewPart(event.target.value as BodyPart)}>
                      {PARTS.map((part) => (
                        <option key={part} value={part}>
                          {PART_LABEL[part]}
                        </option>
                      ))}
                    </select>
                    <select aria-label="類型" value={newKind} onChange={(event) => setNewKind(event.target.value as Intensity)}>
                      {KINDS.map((kind) => (
                        <option key={kind} value={kind}>
                          {KIND_LABEL[kind]}
                        </option>
                      ))}
                    </select>
                    <button type="button" className="btn solid" disabled={busy} onClick={() => void addExercise()}>
                      加入
                    </button>
                  </div>
                </div>
              )}
              {exercise && (
                <>
                  <p className="fine kind-line">
                    {PART_LABEL[exercise.part]} · {KIND_LABEL[exercise.kind]}
                  </p>
                  <SetEditor
                    kind={exercise.kind}
                    rows={rows}
                    bars={board.bars}
                    plates={board.plates}
                    onChange={setRows}
                    onAdd={() => {
                      const last = rows[rows.length - 1]
                      setRows([...rows, last ? copyRow(last, nextKey()) : rowFrom(null, board.plates, nextKey())])
                    }}
                  />
                  <button type="button" className="btn solid" disabled={busy || rows.length === 0} onClick={() => void record()}>
                    {busy ? "寫入中…" : "記錄這個動作"}
                  </button>
                </>
              )}
            </section>
            <LogList board={board} onBoard={setBoard} onError={setError} />
          </>
        )}
      </main>
      <TabBar />
    </div>
  )
}

function rowFrom(set: DraftSet | null, plates: { kg: number }[], key: string): Row {
  return {
    key,
    strength: set?.strength ?? "",
    reps: set?.reps == null ? "" : String(set.reps),
    unit: set?.unit === "lbs" ? "lbs" : "kg",
    detailOn: false,
    detail: set?.detail ? structuredClone(set.detail) : freshDetail(plates),
  }
}

function copyRow(row: Row, key: string): Row {
  return { ...structuredClone(row), key }
}

function rowsToSets(rows: Row[], kind: Intensity): { ok: true; sets: DraftSet[] } | { ok: false; detail: string } {
  if (rows.length === 0) return { ok: false, detail: "至少要有一組" }
  const sets: DraftSet[] = []
  for (const row of rows) {
    const text = row.reps.trim()
    let reps: number | null = null
    if (text) {
      if (!/^\d+$/.test(text) || Number(text) > 999) return { ok: false, detail: "次數要是 0 到 999 的整數" }
      reps = Number(text)
    }
    const detailOn = kind === "weight" && row.detailOn
    sets.push({
      strength: row.strength,
      unit: kind === "weight" ? (detailOn ? "kg" : row.unit) : null,
      reps,
      detail: detailOn ? row.detail : null,
    })
  }
  return { ok: true, sets }
}

function SetEditor({
  kind,
  rows,
  bars,
  plates,
  onChange,
  onAdd,
}: {
  kind: Intensity
  rows: Row[]
  bars: { kg: number }[]
  plates: { kg: number }[]
  onChange: (rows: Row[]) => void
  onAdd: () => void
}) {
  function update(index: number, next: Row) {
    onChange(rows.map((row, rowIndex) => (rowIndex === index ? next : row)))
  }

  return (
    <div className="set-editor">
      {rows.map((row, index) => (
        <SetRow
          key={row.key}
          row={row}
          kind={kind}
          bars={bars}
          plates={plates}
          canDelete={rows.length > 1}
          onChange={(next) => update(index, next)}
          onDelete={() => onChange(rows.filter((_, rowIndex) => rowIndex !== index))}
        />
      ))}
      <button type="button" className="text-btn" onClick={onAdd}>
        加一組
      </button>
    </div>
  )
}

function SetRow({
  row,
  kind,
  bars,
  plates,
  canDelete,
  onChange,
  onDelete,
}: {
  row: Row
  kind: Intensity
  bars: { kg: number }[]
  plates: { kg: number }[]
  canDelete: boolean
  onChange: (row: Row) => void
  onDelete: () => void
}) {
  function applyDetail(detail: LiftDetail) {
    onChange({ ...row, detail, detailOn: true, unit: "kg", strength: formatKg(detailTotal(detail)) })
  }

  const barChoices = [{ kg: 0, label: "不用槓" }, ...bars.map((bar) => ({ kg: bar.kg, label: formatKg(bar.kg) }))]
  if (!barChoices.some((choice) => Math.abs(choice.kg - row.detail.barKg) < 0.0005)) {
    barChoices.push({ kg: row.detail.barKg, label: formatKg(row.detail.barKg) })
  }

  return (
    <div className="set-block">
      <div className="set-line">
        <div className="strength">
          <input
            aria-label="強度"
            value={row.strength}
            placeholder={kind === "weight" ? "例如 60 或 5號" : "強度"}
            autoComplete="off"
            onChange={(event) => onChange({ ...row, strength: event.target.value })}
          />
          {kind === "weight" ? (
            <button
              type="button"
              className="unit"
              aria-label="重量單位"
              disabled={row.detailOn}
              onClick={() => onChange({ ...row, unit: row.unit === "kg" ? "lbs" : "kg" })}
            >
              {row.detailOn ? "kg" : row.unit}
            </button>
          ) : (
            <button type="button" className="unit" onClick={() => onChange({ ...row, strength: "無" })}>
              無
            </button>
          )}
        </div>
        <input
          aria-label="次數"
          inputMode="numeric"
          value={row.reps}
          placeholder="次數"
          onChange={(event) => onChange({ ...row, reps: event.target.value })}
        />
        <button type="button" className="icon-act" aria-label="刪除這一組" disabled={!canDelete} onClick={onDelete}>
          ×
        </button>
      </div>
      {kind === "weight" && (
        <>
          <button
            type="button"
            className="text-btn"
            aria-expanded={row.detailOn}
            onClick={() => {
              if (row.detailOn) {
                onChange({ ...row, detailOn: false })
                return
              }
              const detail = row.detail.rows.length > 0 || row.detail.barKg > 0 ? row.detail : freshDetail(plates)
              applyDetail(detail)
            }}
          >
            詳細記錄
          </button>
          {row.detailOn && (
            <div className="detail-panel">
              <p className="fine">槓片清單是公斤。打開後這一組改以 kg 計算，總重會填進左邊。</p>
              <div className="chip-row">
                {barChoices.map((choice) => (
                  <button
                    key={`${choice.label}-${choice.kg}`}
                    type="button"
                    aria-pressed={Math.abs(choice.kg - row.detail.barKg) < 0.0005}
                    onClick={() => applyDetail({ ...row.detail, barKg: choice.kg })}
                  >
                    {choice.label}
                  </button>
                ))}
              </div>
              {row.detail.rows.map((plate, plateIndex) => {
                const options = plates.map((item) => item.kg)
                if (!options.some((kg) => Math.abs(kg - plate.kg) < 0.0005)) options.push(plate.kg)
                return (
                  <div className="plate-row" key={plateIndex}>
                    <select
                      aria-label={`第 ${plateIndex + 1} 列槓片`}
                      value={String(plate.kg)}
                      onChange={(event) => {
                        const kg = Number(event.target.value)
                        applyDetail({
                          ...row.detail,
                          rows: row.detail.rows.map((item, index) => (index === plateIndex ? { ...item, kg } : item)),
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
                        disabled={plate.count <= 1}
                        onClick={() =>
                          applyDetail({
                            ...row.detail,
                            rows: row.detail.rows.map((item, index) =>
                              index === plateIndex ? { ...item, count: item.count - 1 } : item,
                            ),
                          })
                        }
                      >
                        −
                      </button>
                      <span>{plate.count}</span>
                      <button
                        type="button"
                        aria-label="多一片"
                        disabled={plate.count >= 30}
                        onClick={() =>
                          applyDetail({
                            ...row.detail,
                            rows: row.detail.rows.map((item, index) =>
                              index === plateIndex ? { ...item, count: item.count + 1 } : item,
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
                      onClick={() => applyDetail({ ...row.detail, rows: row.detail.rows.filter((_, index) => index !== plateIndex) })}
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
                  const kg = plates[0]?.kg ?? row.detail.rows[0]?.kg
                  if (kg == null) return
                  applyDetail({ ...row.detail, rows: [...row.detail.rows, { kg, count: 1 }] })
                }}
              >
                ＋ 加一列
              </button>
              <p className="formula">{detailFormula(row.detail)}</p>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function LogList({
  board,
  onBoard,
  onError,
}: {
  board: Board
  onBoard: (board: Board) => void
  onError: (message: string | null) => void
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<string | null>(null)
  const keys = useRef(0)

  function nextKey() {
    keys.current += 1
    return `edit-${keys.current}`
  }

  if (!board.log) {
    return <p className="fine">{board.day === board.today ? "還沒有訓練紀錄。" : "這天沒有紀錄。"}</p>
  }

  const title = board.log.mode === "today" ? "今天的紀錄" : `${board.log.label}的紀錄`

  async function save(entry: EntryView) {
    const sets = rowsToSets(rows, entry.kind)
    if (!sets.ok) {
      onError(sets.detail)
      return
    }
    setBusy(true)
    try {
      onBoard(
        await api<Board>(`/api/training/entries/${entry.id}?day=${encodeURIComponent(board.day)}`, {
          method: "PATCH",
          body: JSON.stringify({ sets: sets.sets }),
        }),
      )
      setEditing(null)
      onError(null)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return
      onError(err instanceof ApiError ? err.detail : "沒有寫入")
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: string) {
    setBusy(true)
    try {
      onBoard(await api<Board>(`/api/training/entries/${id}?day=${encodeURIComponent(board.day)}`, { method: "DELETE" }))
      setEditing(null)
      setConfirm(null)
      onError(null)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return
      onError(err instanceof ApiError ? err.detail : "沒有刪掉")
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="log-list">
      <h2 className="section-label">{title}</h2>
      {board.log.entries.map((entry) => (
        <article className="lift-card" key={entry.id}>
          <div className="lift-head">
            <h3>{entry.name}</h3>
            <span className="last-time">
              {PART_LABEL[entry.part]} · {KIND_LABEL[entry.kind]}
            </span>
          </div>
          {editing === entry.id ? (
            <>
              <SetEditor
                kind={entry.kind}
                rows={rows}
                bars={board.bars}
                plates={board.plates}
                onChange={setRows}
                onAdd={() => {
                  const last = rows[rows.length - 1]
                  setRows([...rows, last ? copyRow(last, nextKey()) : rowFrom(null, board.plates, nextKey())])
                }}
              />
              <div className="set-tools">
                <button type="button" className="text-btn" onClick={() => setEditing(null)}>
                  取消
                </button>
                <button type="button" className="btn solid slim" disabled={busy} onClick={() => void save(entry)}>
                  儲存
                </button>
              </div>
            </>
          ) : (
            <>
              <ul className="set-lines">
                {entry.sets.map((set) => (
                  <li key={set.id}>{set.line}</li>
                ))}
              </ul>
              <div className="set-tools">
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => {
                    setEditing(entry.id)
                    setConfirm(null)
                    setRows(entry.sets.map((set) => rowFrom(set, board.plates, nextKey())))
                  }}
                >
                  修改
                </button>
                <button
                  type="button"
                  className={confirm === entry.id ? "text-btn danger hot" : "text-btn danger"}
                  disabled={busy}
                  onClick={() => {
                    if (confirm !== entry.id) {
                      setConfirm(entry.id)
                      return
                    }
                    void remove(entry.id)
                  }}
                >
                  {confirm === entry.id ? "確定刪除" : "刪除"}
                </button>
              </div>
            </>
          )}
        </article>
      ))}
    </section>
  )
}
