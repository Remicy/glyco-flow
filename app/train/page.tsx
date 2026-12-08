"use client"

import { useEffect, useRef, useState } from "react"
import { Dumbbell, Plus, Save, SquarePen, Trash2, X } from "lucide-react"
import { FavoriteStar } from "@/components/favorite-star"
import { PageHeader } from "@/components/page-header"
import { SetEditor, copyRow, rowFrom, rowsToSets, type Row } from "@/components/set-editor"
import { TabBar } from "@/components/tab-bar"
import { ApiError, api } from "@/lib/client"
import {
  KIND_LABEL,
  PART_LABEL,
  PARTS,
  KINDS,
  type Board,
  type BodyPart,
  type Catalog,
  type EntryView,
  type Intensity,
} from "@/lib/lift"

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
      <PageHeader title="訓練" icon={<Dumbbell className="mark" strokeWidth={2} aria-hidden />} />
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
                    const items = board.exercises.filter((item) => item.part === part && (item.favorite || item.id === pick))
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
                    <button
                      type="button"
                      className="icon-act"
                      aria-label="加入"
                      title="加入"
                      disabled={busy}
                      onClick={() => void addExercise()}
                    >
                      <Plus size={18} strokeWidth={1.8} />
                    </button>
                  </div>
                </div>
              )}
              {exercise && (
                <>
                  <p className={`part-label kind-line part-${exercise.part}`}>
                    {PART_LABEL[exercise.part]}・{KIND_LABEL[exercise.kind]}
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
  const [editDay, setEditDay] = useState("")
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
    if (!editDay) {
      onError("請選擇日期")
      return
    }
    if (editDay > board.today) {
      onError("不能記錄未來的日期")
      return
    }
    setBusy(true)
    try {
      onBoard(
        await api<Board>(`/api/training/entries/${entry.id}?day=${encodeURIComponent(board.day)}`, {
          method: "PATCH",
          body: JSON.stringify({ sets: sets.sets, day: editDay }),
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

  async function toggleFavorite(exerciseId: string, favorite: boolean) {
    const next = !favorite
    onBoard(withFavorite(board, exerciseId, next))
    try {
      await api(`/api/training/exercises/${exerciseId}`, {
        method: "PATCH",
        body: JSON.stringify({ favorite: next }),
      })
      onError(null)
    } catch (err) {
      onBoard(withFavorite(board, exerciseId, favorite))
      if (err instanceof ApiError && err.status === 401) return
      onError(err instanceof ApiError ? err.detail : "沒有寫入")
    }
  }

  return (
    <section className="log-list">
      <h2 className="section-label">{title}</h2>
      {board.log.entries.map((entry) => (
        <article className={`lift-card part-${entry.part}`} key={entry.id}>
          <div className="lift-head">
            <div>
              <h3>
                <FavoriteStar name={entry.name} on={entry.favorite} onToggle={() => void toggleFavorite(entry.exerciseId, entry.favorite)} />{entry.name}
              </h3>
              <p className="part-label">
                {PART_LABEL[entry.part]}・{KIND_LABEL[entry.kind]}
              </p>
            </div>
            {editing !== entry.id && (
              <div className="entry-actions">
                <button
                  type="button"
                  className="icon-act"
                  aria-label="修改"
                  title="修改"
                  onClick={() => {
                    setEditing(entry.id)
                    setEditDay(board.day)
                    setConfirm(null)
                    setRows(entry.sets.map((set) => rowFrom(set, board.plates, nextKey())))
                  }}
                >
                  <SquarePen size={18} strokeWidth={1.8} />
                </button>
                <button
                  type="button"
                  className={confirm === entry.id ? "icon-act hot" : "icon-act"}
                  aria-label={confirm === entry.id ? "確定刪除" : "刪除"}
                  title={confirm === entry.id ? "確定刪除" : "刪除"}
                  disabled={busy}
                  onClick={() => {
                    if (confirm !== entry.id) {
                      setConfirm(entry.id)
                      return
                    }
                    void remove(entry.id)
                  }}
                >
                  <Trash2 size={18} strokeWidth={1.8} />
                </button>
              </div>
            )}
          </div>
          {editing === entry.id ? (
            <>
              <label className="field">
                日期
                <input
                  type="date"
                  aria-label="紀錄日期"
                  value={editDay}
                  max={board.today}
                  onChange={(event) => {
                    const value = event.target.value
                    if (!value) return
                    if (value > board.today) {
                      onError("不能記錄未來的日期")
                      return
                    }
                    onError(null)
                    setEditDay(value)
                  }}
                />
              </label>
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
                <button type="button" className="icon-act icon-round" aria-label="取消" title="取消" onClick={() => setEditing(null)}>
                  <X size={20} strokeWidth={1.8} />
                </button>
                <button
                  type="button"
                  className="icon-act icon-round"
                  aria-label={busy ? "寫入中" : "儲存"}
                  title="儲存"
                  disabled={busy}
                  onClick={() => void save(entry)}
                >
                  <Save size={20} strokeWidth={1.8} />
                </button>
              </div>
            </>
          ) : (
            <>
              <ul className="set-lines">
                {entry.sets.map((set) => (
                  <li key={set.id}>
                    {set.line}
                    {set.detailLine && <span className="set-detail">{set.detailLine}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </article>
      ))}
    </section>
  )
}

function withFavorite(board: Board, exerciseId: string, favorite: boolean): Board {
  return {
    ...board,
    exercises: board.exercises.map((item) => (item.id === exerciseId ? { ...item, favorite } : item)),
    log: board.log
      ? {
          ...board.log,
          entries: board.log.entries.map((entry) => (entry.exerciseId === exerciseId ? { ...entry, favorite } : entry)),
        }
      : null,
  }
}
