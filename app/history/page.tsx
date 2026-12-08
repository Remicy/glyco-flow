"use client"

import { useEffect, useRef, useState } from "react"
import { ArrowLeft, Check, History, SquarePen, Trash2, X } from "lucide-react"
import { LiftChart } from "@/components/lift-chart"
import { PageHeader } from "@/components/page-header"
import { SetEditor, copyRow, rowFrom, rowsToSets, type Row } from "@/components/set-editor"
import { TabBar } from "@/components/tab-bar"
import { ApiError, api } from "@/lib/client"
import {
  KIND_LABEL,
  PART_LABEL,
  formatVolume,
  type BodyPart,
  type Catalog,
  type ExerciseHistory,
  type HistoryView,
  type Intensity,
  type SetView,
} from "@/lib/lift"

const PART_COLOR: Record<BodyPart, string> = {
  upper: "var(--part-upper)",
  lower: "var(--part-lower)",
  full: "var(--part-full)",
}

type EditTarget = { id: string; name: string; kind: Intensity; sets: SetView[] }

export default function HistoryPage() {
  const [phase, setPhase] = useState<"load" | "ready" | "error">("load")
  const [history, setHistory] = useState<HistoryView | null>(null)
  const [seg, setSeg] = useState<"days" | "moves">("days")
  const [openDay, setOpenDay] = useState<string | null>(null)
  const [popup, setPopup] = useState<string | null>(null)
  const [version, setVersion] = useState(0)
  const [edit, setEdit] = useState<EditTarget | null>(null)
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
                  <button
                    key={exercise.id}
                    type="button"
                    className={`move-card part-${exercise.part}`}
                    onClick={() => setPopup(exercise.id)}
                  >
                    <strong>{exercise.name}</strong>
                    <span className="part-label">{PART_LABEL[exercise.part]}</span>
                    <span>{exercise.lastLabel ?? "還沒練過"}</span>
                    <span className="move-num">{exercise.lastStrength ?? "—"}</span>
                    {exercise.lastDetail && <span className="set-detail">{exercise.lastDetail}</span>}
                  </button>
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
            </div>
            <p className="fine">{day.count} 個動作</p>
            {day.exercises.map((exercise) => (
              <RecordCard
                key={exercise.id}
                part={exercise.part}
                title={exercise.name}
                sets={exercise.sets}
                onEdit={() => setEdit({ id: exercise.id, name: exercise.name, kind: exercise.kind, sets: exercise.sets })}
                onDelete={() => void remove(exercise.id)}
              />
            ))}
          </div>
        </div>
      )}
      {popup && (
        <ExercisePopup
          id={popup}
          version={version}
          onClose={() => setPopup(null)}
          onEdit={setEdit}
          onDelete={(id) => void remove(id)}
        />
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

function RecordCard({
  part,
  title,
  subtitle,
  sets,
  onEdit,
  onDelete,
}: {
  part: BodyPart
  title?: string
  subtitle?: string
  sets: { id: string; line: string; detailLine: string | null }[]
  onEdit: () => void
  onDelete: () => void
}) {
  const [confirm, setConfirm] = useState(false)
  return (
    <article className={`history-card part-${part}`}>
      <div className="lift-head">
        <div>
          {subtitle && <p className="gear-title">{subtitle}</p>}
          {title && <h3>{title}</h3>}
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
  onClose,
  onEdit,
  onDelete,
}: {
  id: string
  version: number
  onClose: () => void
  onEdit: (target: EditTarget) => void
  onDelete: (id: string) => void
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
                  onEdit={() =>
                    onEdit({
                      id: entry.id,
                      name: history.exercise.name,
                      kind: history.exercise.kind,
                      sets: entry.sets,
                    })
                  }
                  onDelete={() => onDelete(entry.id)}
                />
              )),
            )}
          </>
        )}
      </div>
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
    setBusy(true)
    try {
      await api(`/api/training/entries/${target.id}`, {
        method: "PATCH",
        body: JSON.stringify({ sets: sets.sets }),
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
        )}
        <div className="sheet-actions icons">
          <button type="button" className="icon-act" aria-label="取消" title="取消" onClick={onClose}>
            <X size={18} strokeWidth={1.8} />
          </button>
          <button
            type="button"
            className="icon-act"
            aria-label={busy ? "寫入中" : "儲存"}
            title="儲存"
            disabled={busy || !ready}
            onClick={() => void save()}
          >
            <Check size={18} strokeWidth={1.8} />
          </button>
        </div>
      </div>
    </div>
  )
}
