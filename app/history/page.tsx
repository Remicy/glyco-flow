"use client"

import { useEffect, useRef, useState } from "react"
import { ArrowLeft, Ellipsis, History, Plus, Save, SquarePen, Trash2, X } from "lucide-react"
import { FavoriteStar } from "@/components/favorite-star"
import { LiftChart } from "@/components/lift-chart"
import { PageHeader } from "@/components/page-header"
import { SetEditor, copyRow, rowFrom, rowsToSets, type Row } from "@/components/set-editor"
import { TabBar } from "@/components/tab-bar"
import { ApiError, api } from "@/lib/client"
import {
  KIND_LABEL,
  KINDS,
  PART_LABEL,
  PARTS,
  formatVolume,
  pickPreviousSets,
  taipeiToday,
  type BodyPart,
  type Catalog,
  type ExerciseHistory,
  type ExerciseView,
  type HistoryExercise,
  type HistoryView,
  type Intensity,
  type SetView,
} from "@/lib/lift"

const PART_COLOR: Record<BodyPart, string> = {
  upper: "var(--part-upper)",
  lower: "var(--part-lower)",
  full: "var(--part-full)",
}

type EditTarget = { id: string; name: string; kind: Intensity; sets: SetView[]; day: string }

export default function HistoryPage() {
  const [phase, setPhase] = useState<"load" | "ready" | "error">("load")
  const [history, setHistory] = useState<HistoryView | null>(null)
  const [seg, setSeg] = useState<"days" | "moves">("days")
  const [openDay, setOpenDay] = useState<string | null>(null)
  const [popup, setPopup] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const [edit, setEdit] = useState<EditTarget | null>(null)
  const [meta, setMeta] = useState<ExerciseView | null>(null)
  const [drop, setDrop] = useState<{ id: string; name: string } | null>(null)
  const [dropDay, setDropDay] = useState<string | null>(null)
  const [composer, setComposer] = useState<{ exercise?: ExerciseView; day?: string } | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function reload() {
    const data = await api<HistoryView>("/api/training/history")
    setHistory(data)
    setVersion((value) => value + 1)
    setOpenDay((current) => (current && data.days.some((day) => day.day === current) ? current : null))
  }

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

  async function toggleFavorite(id: string, favorite: boolean) {
    const next = !favorite
    setHistory((current) => (current ? withFavorite(current, id, next) : current))
    try {
      await api(`/api/training/exercises/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ favorite: next }),
      })
      setError(null)
    } catch (err) {
      setHistory((current) => (current ? withFavorite(current, id, favorite) : current))
      if (err instanceof ApiError && err.status === 401) return
      setError(err instanceof ApiError ? err.detail : "沒有寫入")
    }
  }

  async function removeExercise(exercise: { id: string }) {
    setError(null)
    try {
      await api(`/api/training/exercises/${exercise.id}`, { method: "DELETE" })
      setDrop(null)
      if (popup === exercise.id) {
        setPopup(null)
        setSeg("moves")
      }
      await reload()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return
      setError(err instanceof ApiError ? err.detail : "沒有刪掉")
    }
  }

  async function removeDay(dayKey: string) {
    setError(null)
    try {
      await api(`/api/training/days/${dayKey}`, { method: "DELETE" })
      setDropDay(null)
      setOpenDay(null)
      await reload()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return
      setError(err instanceof ApiError ? err.detail : "沒有刪掉")
    }
  }

  async function remove(id: string) {
    setError(null)
    try {
      await api(`/api/training/entries/${id}`, { method: "DELETE" })
      await reload()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return
      setError(err instanceof ApiError ? err.detail : "沒有刪掉")
    }
  }

  const day = history?.days.find((item) => item.day === openDay) ?? null

  return (
    <div className="page with-tabs">
      <PageHeader title="歷史" icon={<History className="mark" strokeWidth={2} aria-hidden />} />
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
        {error && <p className="form-error">{error}</p>}
        {phase === "ready" && history && (
          <>
            <div className="stat-grid">
              <StatCard title="過去7天" stats={history.stats.week} />
              <StatCard title="過去28天" stats={history.stats.month} />
            </div>
            <div className="seg two history-seg" role="group" aria-label="歷史看法">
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
                {history.days.map((item) => (
                  <button key={item.day} type="button" className="day-card" onClick={() => setOpenDay(item.day)}>
                    <span className="day-strip" style={{ background: strip(item.parts) }} />
                    <span className="day-top">
                      <span className="day-title">{item.label}</span>
                      <span className="part-dots">
                        {item.parts.map((part) => (
                          <span key={part} className={`part-dot part-${part}`} />
                        ))}
                      </span>
                      <span className="last-time">{item.count} 個動作</span>
                    </span>
                    <span className="day-names">{item.names.join("、")}</span>
                  </button>
                ))}
              </div>
            )}
            {seg === "moves" && (
              <div className="move-grid">
                {history.exercises.map((exercise) => (
                  <article key={exercise.id} className={`move-card part-${exercise.part}`} onClick={() => setPopup(exercise.id)}>
                    <h3 className="move-title">
                      <FavoriteStar
                        name={exercise.name}
                        on={exercise.favorite}
                        onToggle={() => void toggleFavorite(exercise.id, exercise.favorite)}
                      /><span
                        role="button"
                        tabIndex={0}
                        className="move-open"
                        onClick={() => setPopup(exercise.id)}
                        onKeyDown={(event) => {
                          if (event.key !== "Enter" && event.key !== " ") return
                          event.preventDefault()
                          setPopup(exercise.id)
                        }}
                      >{exercise.name}</span>
                    </h3>
                    <button type="button" className="move-open move-body" onClick={() => setPopup(exercise.id)}>
                      <span className="part-label">{PART_LABEL[exercise.part]}</span>
                      <span>{exercise.lastLabel ?? "還沒練過"}</span>
                      <span className="move-num">{exercise.lastStrength ?? "—"}</span>
                      {exercise.lastDetail && <span className="set-detail">{exercise.lastDetail}</span>}
                    </button>
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </main>
      {day && (
        <div className="popup-page" role="dialog" aria-modal="true" aria-label={day.label}>
          <div className="col">
            <div className="popup-head">
              <button type="button" className="icon-act" aria-label="返回" onClick={() => setOpenDay(null)}>
                <ArrowLeft size={22} strokeWidth={1.8} />
              </button>
              <h1>{day.label}</h1>
              <HeadMenu
                items={[{ label: "刪除", danger: true, onSelect: () => setDropDay(day.day) }]}
              />
            </div>
            <p className="fine">{day.count} 個動作</p>
            {day.exercises.map((exercise) => (
              <RecordCard
                key={exercise.id}
                part={exercise.part}
                title={exercise.name}
                sets={exercise.sets}
                favorite={exercise.favorite}
                onFavorite={() => void toggleFavorite(exercise.exerciseId, exercise.favorite)}
                onEdit={() => setEdit({ id: exercise.id, name: exercise.name, kind: exercise.kind, sets: exercise.sets, day: day.day })}
                onDelete={() => void remove(exercise.id)}
              />
            ))}
          </div>
          <button type="button" className="fab" aria-label="新增紀錄" onClick={() => setComposer({ day: day.day })}>
            <Plus size={26} strokeWidth={2.2} />
          </button>
        </div>
      )}
      {popup && (
        <ExercisePopup
          id={popup}
          version={version}
          onClose={() => setPopup(null)}
          favorite={history?.exercises.find((item) => item.id === popup)?.favorite ?? false}
          onFavorite={(id, on) => void toggleFavorite(id, on)}
          onEdit={setEdit}
          onDelete={(id) => void remove(id)}
          onEditExercise={(exercise) => setMeta(exercise)}
          onDeleteExercise={(exercise) => setDrop(exercise)}
          onAdd={(exercise) => setComposer({ exercise })}
        />
      )}
      {meta && (
        <ExerciseMetaSheet
          exercise={meta}
          onClose={() => setMeta(null)}
          onSaved={() => {
            setMeta(null)
            void reload()
          }}
        />
      )}
      {dropDay && (
        <div className="backdrop over" role="dialog" aria-modal="true" aria-label="刪除這一天">
          <div className="sheet">
            <div className="grab" />
            <h2>刪除這一天</h2>
            <p className="confirm-copy">會刪掉這一天的全部訓練紀錄，而且不能復原。</p>
            <div className="sheet-actions">
              <button type="button" className="btn ghost" onClick={() => setDropDay(null)}>
                取消
              </button>
              <button type="button" className="btn solid warn" onClick={() => void removeDay(dropDay)}>
                刪除
              </button>
            </div>
          </div>
        </div>
      )}
      {composer && (
        <RecordSheet
          exercise={composer.exercise}
          day={composer.day}
          choices={history?.exercises ?? []}
          onClose={() => setComposer(null)}
          onSaved={() => {
            setComposer(null)
            void reload()
          }}
        />
      )}
      {drop && (
        <div className="backdrop over" role="dialog" aria-modal="true" aria-label={`刪除${drop.name}`}>
          <div className="sheet">
            <div className="grab" />
            <h2>刪除{drop.name}</h2>
            <p className="confirm-copy">會刪掉這個動作的全部歷史紀錄，而且不能復原。</p>
            <div className="sheet-actions">
              <button type="button" className="btn ghost" onClick={() => setDrop(null)}>
                取消
              </button>
              <button type="button" className="btn solid warn" onClick={() => void removeExercise(drop)}>
                刪除
              </button>
            </div>
          </div>
        </div>
      )}
      {edit && (
        <EditSheet
          key={edit.id}
          target={edit}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null)
            void reload()
          }}
        />
      )}
      <TabBar />
    </div>
  )
}

function strip(parts: BodyPart[]): string {
  if (parts.length <= 1) return PART_COLOR[parts[0] ?? "full"]
  return `linear-gradient(${parts.map((part) => PART_COLOR[part]).join(", ")})`
}

function StatCard({ title, stats }: { title: string; stats: HistoryView["stats"]["week"] }) {
  return (
    <article className="stat-card">
      <h2>{title}</h2>
      <p className="stat-days">合計訓練天數：{stats.days} 天</p>
      <p className="stat-volume">總容量 {formatVolume(stats.volumeKg)} kg</p>
      <ul className="stat-parts">
        <li className="part-upper">
          <span className="part-dot" aria-hidden="true" />
          上半身 {stats.sets.upper} 組
        </li>
        <li className="part-lower">
          <span className="part-dot" aria-hidden="true" />
          下半身 {stats.sets.lower} 組
        </li>
        <li className="part-full">
          <span className="part-dot" aria-hidden="true" />
          全身 {stats.sets.full} 組
        </li>
      </ul>
    </article>
  )
}

function HeadMenu({ items }: { items: { label: string; danger?: boolean; onSelect: () => void }[] }) {
  const [open, setOpen] = useState(false)
  const [box, setBox] = useState<{ top: number; left: number } | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function close(event: Event) {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return
      setOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false)
    }
    document.addEventListener("pointerdown", close)
    document.addEventListener("keydown", onKey)
    document.addEventListener("scroll", close, true)
    return () => {
      document.removeEventListener("pointerdown", close)
      document.removeEventListener("keydown", onKey)
      document.removeEventListener("scroll", close, true)
    }
  }, [open])

  function placeMenu() {
    const button = rootRef.current?.querySelector("button")
    if (!button) return
    const rect = button.getBoundingClientRect()
    const width = 128
    const height = 12 + items.length * 44
    const margin = 8
    const bottomLimit = window.innerHeight - 72
    let left = rect.right - width
    left = Math.max(margin, Math.min(left, window.innerWidth - width - margin))
    let top = rect.bottom + 6
    if (top + height > bottomLimit) top = Math.max(margin, rect.top - height - 6)
    setBox({ top, left })
  }

  return (
    <div className="head-menu" ref={rootRef}>
      <button
        type="button"
        className="move-more"
        aria-label="更多"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          if (open) {
            setOpen(false)
            return
          }
          placeMenu()
          setOpen(true)
        }}
      >
        <Ellipsis size={18} strokeWidth={2.2} />
      </button>
      {open && box && (
        <div className="move-menu" role="menu" style={{ top: box.top, left: box.left }}>
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className={item.danger ? "danger" : undefined}
              onClick={() => {
                setOpen(false)
                item.onSelect()
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function RecordCard({
  part,
  title,
  subtitle,
  sets,
  favorite,
  onFavorite,
  onEdit,
  onDelete,
}: {
  part: BodyPart
  title?: string
  subtitle?: string
  sets: { id: string; line: string; detailLine: string | null }[]
  favorite: boolean
  onFavorite: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const [confirm, setConfirm] = useState(false)
  const starName = title || subtitle || "這個動作"
  return (
    <article className={`history-card part-${part}`}>
      <div className="lift-head">
        <div>
          {subtitle && <p className="gear-title">{subtitle}</p>}
          {title && (
            <h3>
              <FavoriteStar name={starName} on={favorite} onToggle={onFavorite} />{title}
            </h3>
          )}
        </div>
        <div className="entry-actions">
          <button type="button" className="icon-act" aria-label="修改" title="修改" onClick={onEdit}>
            <SquarePen size={18} strokeWidth={1.8} />
          </button>
          <button
            type="button"
            className={confirm ? "icon-act hot" : "icon-act"}
            aria-label={confirm ? "確定刪除" : "刪除"}
            title={confirm ? "再按一次刪除" : "刪除"}
            onClick={() => {
              if (!confirm) {
                setConfirm(true)
                return
              }
              onDelete()
            }}
          >
            <Trash2 size={18} strokeWidth={1.8} />
          </button>
        </div>
      </div>
      <ul className="set-lines">
        {sets.map((set) => (
          <li key={set.id}>
            {set.line}
            {set.detailLine && <span className="set-detail">{set.detailLine}</span>}
          </li>
        ))}
      </ul>
    </article>
  )
}

function ExercisePopup({
  id,
  version,
  favorite,
  onClose,
  onFavorite,
  onEdit,
  onDelete,
  onEditExercise,
  onDeleteExercise,
  onAdd,
}: {
  id: string
  version: number
  favorite: boolean
  onClose: () => void
  onFavorite: (id: string, on: boolean) => void
  onEdit: (target: EditTarget) => void
  onDelete: (id: string) => void
  onEditExercise: (exercise: ExerciseView) => void
  onDeleteExercise: (exercise: { id: string; name: string }) => void
  onAdd: (exercise: ExerciseView) => void
}) {
  const [history, setHistory] = useState<ExerciseHistory | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api<ExerciseHistory>(`/api/training/exercises/${id}/history`)
      .then(setHistory)
      .catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 401) return
        setError(err instanceof ApiError ? err.detail : "讀不到這個動作")
      })
  }, [id, version])

  return (
    <div className="popup-page" role="dialog" aria-modal="true" aria-label={history?.exercise.name ?? "動作紀錄"}>
      <div className="col">
        <div className="popup-head">
          <button type="button" className="icon-act" aria-label="返回" onClick={onClose}>
            <ArrowLeft size={22} strokeWidth={1.8} />
          </button>
          <h1>{history?.exercise.name ?? "動作"}</h1>
          {history && (
            <HeadMenu
              items={[
                { label: "編輯", onSelect: () => onEditExercise(history.exercise) },
                { label: "刪除", danger: true, onSelect: () => onDeleteExercise(history.exercise) },
              ]}
            />
          )}
        </div>
        {error && <p className="form-error">{error}</p>}
        {!history && !error && <p className="fine">載入中…</p>}
        {history && (
          <>
            <p className={`part-label part-${history.exercise.part}`}>
              {PART_LABEL[history.exercise.part]}・{KIND_LABEL[history.exercise.kind]}
            </p>
            <ChartBlock history={history} />
            {history.sessions.length === 0 && <p className="fine">還沒有紀錄。</p>}
            {history.sessions.map((session) =>
              session.entries.map((entry) => (
                <RecordCard
                  key={entry.id}
                  part={history.exercise.part}
                  subtitle={session.label}
                  sets={entry.sets}
                  favorite={favorite}
                  onFavorite={() => onFavorite(history.exercise.id, favorite)}
                  onEdit={() =>
                    onEdit({
                      id: entry.id,
                      name: history.exercise.name,
                      kind: history.exercise.kind,
                      sets: entry.sets,
                      day: session.day,
                    })
                  }
                  onDelete={() => onDelete(entry.id)}
                />
              )),
            )}
          </>
        )}
      </div>
      {history && (
        <button type="button" className="fab" aria-label="新增紀錄" onClick={() => onAdd(history.exercise)}>
          <Plus size={26} strokeWidth={2.2} />
        </button>
      )}
    </div>
  )
}

function ChartBlock({ history }: { history: ExerciseHistory }) {
  const { chart } = history
  const [metric, setMetric] = useState<"weight" | "volume">(chart.weight.length > 0 ? "weight" : "volume")
  if (history.exercise.kind === "weight") {
    const show = chart.weight.length > 0 || (chart.toggle && chart.volume.length > 0)
    if (!show) return null
    const volume = chart.toggle && metric === "volume"
    return (
      <>
        {chart.toggle && (
          <div className="seg two chart-toggle" role="group" aria-label="圖表指標">
            <button type="button" aria-pressed={!volume} onClick={() => setMetric("weight")}>
              最大重量
            </button>
            <button type="button" aria-pressed={volume} onClick={() => setMetric("volume")}>
              總容量
            </button>
          </div>
        )}
        <LiftChart
          points={volume ? chart.volume : chart.weight}
          caption={volume ? "總容量（公斤）" : "最大重量（公斤）"}
          axis="公斤"
        />
      </>
    )
  }
  if (chart.count.length === 0) return null
  const caption = chart.countAxis === "秒" ? "最大秒數（秒）" : chart.countAxis === "分" ? "最大分鐘（分）" : "最大次數（次）"
  return <LiftChart points={chart.count} caption={caption} axis={chart.countAxis} />
}

function EditSheet({ target, onClose, onSaved }: { target: EditTarget; onClose: () => void; onSaved: () => void }) {
  const [rows, setRows] = useState<Row[]>([])
  const [day, setDay] = useState(target.day)
  const today = taipeiToday()
  const [bars, setBars] = useState<{ kg: number }[]>([])
  const [plates, setPlates] = useState<{ kg: number }[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState(false)
  const keys = useRef(0)

  function nextKey() {
    keys.current += 1
    return `h-${keys.current}`
  }

  useEffect(() => {
    api<Catalog>("/api/training/catalog")
      .then((catalog) => {
        setBars(catalog.bars)
        setPlates(catalog.plates)
        setRows(target.sets.map((set) => rowFrom(set, catalog.plates, nextKey())))
        setReady(true)
      })
      .catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 401) return
        setError(err instanceof ApiError ? err.detail : "讀不到槓片清單")
      })
  }, [target])

  async function save() {
    const sets = rowsToSets(rows, target.kind)
    if (!sets.ok) {
      setError(sets.detail)
      return
    }
    if (!day) {
      setError("請選擇日期")
      return
    }
    if (day > today) {
      setError("不能記錄未來的日期")
      return
    }
    setBusy(true)
    try {
      await api(`/api/training/entries/${target.id}`, {
        method: "PATCH",
        body: JSON.stringify({ sets: sets.sets, day }),
      })
      onSaved()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return
      setError(err instanceof ApiError ? err.detail : "沒有寫入")
      setBusy(false)
    }
  }

  return (
    <div className="backdrop over" role="dialog" aria-modal="true" aria-label={`修改${target.name}`}>
      <div className="sheet">
        <div className="grab" />
        <h2>修改{target.name}</h2>
        {error && <p className="form-error">{error}</p>}
        {!ready && <p className="fine">載入中…</p>}
        {ready && (
          <>
          <label className="field">
            日期
            <input
              type="date"
              aria-label="紀錄日期"
              value={day}
              max={today}
              onChange={(event) => {
                const value = event.target.value
                if (!value) return
                if (value > today) {
                  setError("不能記錄未來的日期")
                  return
                }
                setError(null)
                setDay(value)
              }}
            />
          </label>
          <SetEditor
            kind={target.kind}
            rows={rows}
            bars={bars}
            plates={plates}
            onChange={setRows}
            onAdd={() => {
              const last = rows[rows.length - 1]
              setRows([...rows, last ? copyRow(last, nextKey()) : rowFrom(null, plates, nextKey())])
            }}
          />
          </>
        )}
        <div className="sheet-actions icons set-save">
          <button type="button" className="icon-act icon-round" aria-label="取消" title="取消" onClick={onClose}>
            <X size={20} strokeWidth={1.8} />
          </button>
          <button
            type="button"
            className="icon-act icon-round"
            aria-label={busy ? "寫入中" : "儲存"}
            title="儲存"
            disabled={busy || !ready}
            onClick={() => void save()}
          >
            <Save size={20} strokeWidth={1.8} />
          </button>
        </div>
      </div>
    </div>
  )
}

function ExerciseMetaSheet({
  exercise,
  onClose,
  onSaved,
}: {
  exercise: ExerciseView
  onClose: () => void
  onSaved: () => void
}) {
  const [name, setName] = useState(exercise.name)
  const [part, setPart] = useState<BodyPart>(exercise.part)
  const [kind, setKind] = useState<Intensity>(exercise.kind)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function save() {
    const trimmed = name.trim()
    if (!trimmed) {
      setError("請輸入動作名稱")
      return
    }
    setBusy(true)
    try {
      await api(`/api/training/exercises/${exercise.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: trimmed, part, kind }),
      })
      onSaved()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return
      setError(err instanceof ApiError ? err.detail : "沒有寫入")
      setBusy(false)
    }
  }

  return (
    <div className="backdrop over" role="dialog" aria-modal="true" aria-label={`修改${exercise.name}`}>
      <div className="sheet">
        <div className="grab" />
        <h2>修改{exercise.name}</h2>
        {error && <p className="form-error">{error}</p>}
        <label className="field">
          名稱
          <input aria-label="動作名稱" value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="field">
          部位
          <select aria-label="部位" value={part} onChange={(event) => setPart(event.target.value as BodyPart)}>
            {PARTS.map((item) => (
              <option key={item} value={item}>
                {PART_LABEL[item]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          類型
          <select aria-label="類型" value={kind} onChange={(event) => setKind(event.target.value as Intensity)}>
            {KINDS.map((item) => (
              <option key={item} value={item}>
                {KIND_LABEL[item]}
              </option>
            ))}
          </select>
        </label>
        <div className="sheet-actions icons">
          <button type="button" className="icon-act icon-round" aria-label="取消" title="取消" onClick={onClose}>
            <X size={20} strokeWidth={1.8} />
          </button>
          <button type="button" className="icon-act icon-round" aria-label={busy ? "寫入中" : "儲存"} title="儲存" disabled={busy} onClick={() => void save()}>
            <Save size={20} strokeWidth={1.8} />
          </button>
        </div>
      </div>
    </div>
  )
}

function rowsFromSets(sets: SetView[] | null, plates: { kg: number }[], nextKey: () => string): Row[] {
  if (!sets || sets.length === 0) return [rowFrom(null, plates, nextKey())]
  return sets.map((set) => {
    const row = rowFrom(set, plates, nextKey())
    return set.detail ? { ...row, detailOn: true } : row
  })
}

function RecordSheet({
  exercise,
  day,
  choices,
  onClose,
  onSaved,
}: {
  exercise?: ExerciseView
  day?: string
  choices: HistoryExercise[]
  onClose: () => void
  onSaved: () => void
}) {
  const today = taipeiToday()
  const fixedDay = day != null
  const [when, setWhen] = useState(fixedDay ? day : today)
  const [options, setOptions] = useState<ExerciseView[]>(choices)
  const [pick, setPick] = useState(exercise?.id ?? "")
  const [newName, setNewName] = useState("")
  const [newPart, setNewPart] = useState<BodyPart>("upper")
  const [newKind, setNewKind] = useState<Intensity>("other")
  const [rows, setRows] = useState<Row[]>([])
  const [bars, setBars] = useState<{ kg: number }[]>([])
  const [plates, setPlates] = useState<{ kg: number }[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState(false)
  const keys = useRef(0)
  const whenRef = useRef(when)
  const fillToken = useRef(0)
  whenRef.current = when

  function nextKey() {
    keys.current += 1
    return `add-${keys.current}`
  }

  async function fillRows(exerciseId: string, plateList: { kg: number }[]) {
    const token = ++fillToken.current
    const history = await api<ExerciseHistory>(`/api/training/exercises/${exerciseId}/history`)
    if (token !== fillToken.current) return
    const sets = pickPreviousSets(
      history.sessions.map((session) => ({
        day: session.day,
        sets: session.entries.at(-1)?.sets ?? [],
      })),
      whenRef.current,
    )
    setRows(rowsFromSets(sets, plateList, nextKey))
  }

  useEffect(() => {
    let cancel = false
    api<Catalog>("/api/training/catalog")
      .then(async (catalog) => {
        if (cancel) return
        setBars(catalog.bars)
        setPlates(catalog.plates)
        if (exercise?.id) {
          await fillRows(exercise.id, catalog.plates)
        } else {
          setRows([rowFrom(null, catalog.plates, nextKey())])
        }
        if (!cancel) setReady(true)
      })
      .catch((err: unknown) => {
        if (cancel || (err instanceof ApiError && err.status === 401)) return
        setError(err instanceof ApiError ? err.detail : "讀不到槓片清單")
      })
    return () => {
      cancel = true
      fillToken.current += 1
    }
    // The sheet opens with one exercise, or none until the dropdown changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercise?.id])

  const chosen = exercise ?? options.find((item) => item.id === pick) ?? null

  function choose(value: string) {
    setPick(value)
    setError(null)
    if (!value || value === "new") {
      fillToken.current += 1
      setRows([])
      return
    }
    fillRows(value, plates).catch((err: unknown) => {
      if (err instanceof ApiError && err.status === 401) return
      setError(err instanceof ApiError ? err.detail : "讀不到上一筆紀錄")
    })
  }

  async function createMove() {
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
      setOptions(saved.catalog.exercises)
      setPick(saved.id)
      setRows([rowFrom(null, plates, nextKey())])
      setNewName("")
      setError(null)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return
      setError(err instanceof ApiError ? err.detail : "沒有加入")
    } finally {
      setBusy(false)
    }
  }

  async function save() {
    if (!chosen) {
      setError("請選擇動作")
      return
    }
    const sets = rowsToSets(rows, chosen.kind)
    if (!sets.ok) {
      setError(sets.detail)
      return
    }
    if (!when) {
      setError("請選擇日期")
      return
    }
    if (when > today) {
      setError("不能記錄未來的日期")
      return
    }
    setBusy(true)
    try {
      await api("/api/training/entries", {
        method: "POST",
        body: JSON.stringify({ exerciseId: chosen.id, sets: sets.sets, day: when }),
      })
      onSaved()
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return
      setError(err instanceof ApiError ? err.detail : "沒有寫入")
      setBusy(false)
    }
  }

  return (
    <div className="backdrop over" role="dialog" aria-modal="true" aria-label={exercise ? `新增${exercise.name}` : "新增紀錄"}>
      <div className="sheet">
        <div className="grab" />
        <h2>{exercise ? `新增${exercise.name}` : "新增紀錄"}</h2>
        {error && <p className="form-error">{error}</p>}
        {!ready && <p className="fine">載入中…</p>}
        {ready && (
          <>
            {!fixedDay && (
              <label className="field">
                日期
                <input
                  type="date"
                  aria-label="紀錄日期"
                  value={when}
                  max={today}
                  onChange={(event) => {
                    const value = event.target.value
                    if (!value) return
                    if (value > today) {
                      setError("不能記錄未來的日期")
                      return
                    }
                    setError(null)
                    whenRef.current = value
                    setWhen(value)
                    if (exercise) {
                      fillRows(exercise.id, plates).catch((err: unknown) => {
                        if (err instanceof ApiError && err.status === 401) return
                        setError(err instanceof ApiError ? err.detail : "讀不到上一筆紀錄")
                      })
                    }
                  }}
                />
              </label>
            )}
            {!exercise && (
              <label className="field">
                動作
                <select aria-label="動作" value={pick} onChange={(event) => choose(event.target.value)}>
                  <option value="">選擇動作</option>
                  {PARTS.map((part) => {
                    const items = options.filter((item) => item.part === part && (item.favorite || item.id === pick))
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
            )}
            {pick === "new" && (
              <div className="new-move">
                <input value={newName} placeholder="動作名稱" aria-label="新動作名稱" onChange={(event) => setNewName(event.target.value)} />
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
                  <button type="button" className="icon-act" aria-label="加入" title="加入" disabled={busy} onClick={() => void createMove()}>
                    <Plus size={18} strokeWidth={1.8} />
                  </button>
                </div>
              </div>
            )}
            {chosen && (
              <>
                <p className={`part-label kind-line part-${chosen.part}`}>
                  {PART_LABEL[chosen.part]}・{KIND_LABEL[chosen.kind]}
                </p>
                <SetEditor
                  kind={chosen.kind}
                  rows={rows}
                  bars={bars}
                  plates={plates}
                  onChange={setRows}
                  onAdd={() => {
                    const last = rows[rows.length - 1]
                    setRows([...rows, last ? copyRow(last, nextKey()) : rowFrom(null, plates, nextKey())])
                  }}
                />
              </>
            )}
          </>
        )}
        <div className="sheet-actions record-save">
          <button type="button" className="btn ghost" onClick={onClose}>
            取消
          </button>
          <button type="button" className="btn solid" disabled={busy || !chosen || rows.length === 0} onClick={() => void save()}>
            {busy ? "寫入中…" : "記錄這個動作"}
          </button>
        </div>
      </div>
    </div>
  )
}

function withFavorite(history: HistoryView, id: string, favorite: boolean): HistoryView {
  return {
    ...history,
    days: history.days.map((day) => ({
      ...day,
      exercises: day.exercises.map((entry) => (entry.exerciseId === id ? { ...entry, favorite } : entry)),
    })),
    exercises: history.exercises.map((exercise) => (exercise.id === id ? { ...exercise, favorite } : exercise)),
  }
}
