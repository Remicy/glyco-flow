"use client"

import { useEffect, useState } from "react"
import { Trash2 } from "lucide-react"
import {
  asRepsUnit,
  detailTotal,
  formatKg,
  freshDetail,
  roundKg,
  type DraftSet,
  type Intensity,
  type LiftDetail,
  type RepsUnit,
} from "@/lib/lift"

export type Row = {
  key: string
  strength: string
  reps: string
  unit: "kg" | "lbs"
  repsUnit: RepsUnit
  detailOn: boolean
  detail: LiftDetail
}

type RowSource = {
  strength: string
  reps: number | null
  unit: "kg" | "lbs" | null
  repsUnit?: RepsUnit | null
  detail: LiftDetail | null
}

export function rowFrom(set: RowSource | null, plates: { kg: number }[], key: string): Row {
  return {
    key,
    strength: set?.strength ?? "",
    reps: set?.reps == null ? "" : String(set.reps),
    unit: set?.unit === "lbs" ? "lbs" : "kg",
    repsUnit: asRepsUnit(set?.repsUnit),
    detailOn: false,
    detail: set?.detail ? structuredClone(set.detail) : freshDetail(plates),
  }
}

export function copyRow(row: Row, key: string): Row {
  return { ...structuredClone(row), key }
}

export function rowsToSets(rows: Row[], kind: Intensity): { ok: true; sets: DraftSet[] } | { ok: false; detail: string } {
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
      repsUnit: asRepsUnit(row.repsUnit),
      detail: detailOn
        ? { barKg: row.detail.barKg, rows: row.detail.rows.map((item) => ({ kg: item.kg, count: item.count })) }
        : null,
    })
  }
  return { ok: true, sets }
}

export function SetEditor({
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
      <button type="button" className="btn add-set" onClick={onAdd}>
        + 加一組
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

  const barChoices = [{ kg: 0, label: "不用槓" }, ...bars.map((bar) => ({ kg: bar.kg, label: `${formatKg(bar.kg)} kg` }))]
  if (!barChoices.some((choice) => Math.abs(choice.kg - row.detail.barKg) < 0.0005)) {
    barChoices.push({ kg: row.detail.barKg, label: `${formatKg(row.detail.barKg)} kg` })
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
        <span className="set-times" aria-hidden="true">
          ×
        </span>
        <div className="reps-field">
          <input
            aria-label={repsField(row.repsUnit)}
            inputMode="numeric"
            value={row.reps}
            placeholder={repsField(row.repsUnit)}
            onChange={(event) => onChange({ ...row, reps: event.target.value })}
          />
          <button
            type="button"
            className="unit"
            aria-label="次數單位"
            onClick={() => onChange({ ...row, repsUnit: nextRepsUnit(row.repsUnit, kind) })}
          >
            {row.repsUnit}
          </button>
        </div>
        <button type="button" className="icon-act" aria-label="刪除這一組" disabled={!canDelete} onClick={onDelete}>
          <Trash2 size={18} strokeWidth={1.8} />
        </button>
      </div>
      {kind === "weight" && (
        <>
          <label className="detail-check">
            <input
              type="checkbox"
              checked={row.detailOn}
              onChange={(event) => {
                if (!event.target.checked) {
                  onChange({ ...row, detailOn: false })
                  return
                }
                const detail = row.detail.rows.length > 0 || row.detail.barKg > 0 ? row.detail : freshDetail(plates)
                applyDetail(detail)
              }}
            />
            詳細記錄
          </label>
          {row.detailOn && (
            <div className="detail-panel">
              <p className="detail-label">空槓</p>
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
              <p className="detail-label">單邊負重</p>
              {row.detail.rows.map((plate, plateIndex) => (
                <PlateLine
                  key={`${row.key}-${plateIndex}`}
                  plate={plate}
                  plates={plates}
                  onChange={(next) =>
                    applyDetail({
                      ...row.detail,
                      rows: row.detail.rows.map((item, index) => (index === plateIndex ? next : item)),
                    })
                  }
                  onDelete={() => applyDetail({ ...row.detail, rows: row.detail.rows.filter((_, index) => index !== plateIndex) })}
                />
              ))}
              <button
                type="button"
                className="btn line"
                onClick={() => {
                  const kg = plates[0]?.kg ?? row.detail.rows[0]?.kg
                  if (kg == null) return
                  applyDetail({ ...row.detail, rows: [...row.detail.rows, { kg, count: 1 }] })
                }}
              >
                ＋ 加一列
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function repsField(unit: RepsUnit): string {
  if (unit === "秒") return "秒數"
  if (unit === "分") return "分鐘"
  return "次數"
}

function nextRepsUnit(current: RepsUnit, kind: Intensity): RepsUnit {
  if (kind === "weight") return current === "下" ? "秒" : "下"
  if (current === "下") return "秒"
  if (current === "秒") return "分"
  return "下"
}

function PlateLine({
  plate,
  plates,
  onChange,
  onDelete,
}: {
  plate: { kg: number; count: number; custom?: boolean }
  plates: { kg: number }[]
  onChange: (plate: { kg: number; count: number; custom?: boolean }) => void
  onDelete: () => void
}) {
  const known = plates.some((item) => Math.abs(item.kg - plate.kg) < 0.0005)
  const custom = plate.custom === true || !known

  return (
    <div className="plate-row">
      <div className={custom ? "plate-pick custom" : "plate-pick"}>
        <select
          aria-label="槓片"
          value={custom ? "custom" : String(plate.kg)}
          onChange={(event) => {
            if (event.target.value === "custom") {
              onChange({ ...plate, custom: true })
              return
            }
            onChange({ ...plate, kg: Number(event.target.value), custom: false })
          }}
        >
          {plates.map((item) => (
            <option key={item.kg} value={item.kg}>
              {formatKg(item.kg)} kg
            </option>
          ))}
          <option value="custom">自訂</option>
        </select>
        {custom && <CustomKg kg={plate.kg} onKg={(kg) => onChange({ ...plate, kg, custom: true })} />}
      </div>
      <div className="stepper">
        <button
          type="button"
          aria-label="少一片"
          disabled={plate.count <= 1}
          onClick={() => onChange({ ...plate, count: plate.count - 1 })}
        >
          −
        </button>
        <span>{plate.count}</span>
        <button
          type="button"
          aria-label="多一片"
          disabled={plate.count >= 30}
          onClick={() => onChange({ ...plate, count: plate.count + 1 })}
        >
          ＋
        </button>
      </div>
      <button type="button" className="icon-act" aria-label="移除這一列" onClick={onDelete}>
        <Trash2 size={18} strokeWidth={1.8} />
      </button>
    </div>
  )
}

function CustomKg({ kg, onKg }: { kg: number; onKg: (kg: number) => void }) {
  const [text, setText] = useState(formatKg(kg))
  const [focus, setFocus] = useState(false)
  useEffect(() => {
    if (!focus) setText(formatKg(kg))
  }, [kg, focus])
  return (
    <input
      aria-label="自訂公斤"
      inputMode="decimal"
      value={text}
      onFocus={() => setFocus(true)}
      onBlur={() => {
        setFocus(false)
        setText(formatKg(kg))
      }}
      onChange={(event) => {
        const raw = event.target.value
        setText(raw)
        const n = Number(raw)
        if (raw.trim() && Number.isFinite(n) && n > 0 && n <= 500) onKg(roundKg(n))
      }}
    />
  )
}
