import { dayKey, formatDayLabel, fromTaipeiInput } from "./time"

/** User-typed weight. Any text is stored; only a plain number charts as kilograms. */
export function parseWeightKg(raw: string): number | null {
  const text = raw.trim()
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null
  const n = Number(text)
  return Number.isFinite(n) ? n : null
}

export function roundKg(n: number): number {
  return Math.round(n * 100) / 100
}

export function formatKg(n: number): string {
  const rounded = roundKg(n)
  return Number.isFinite(rounded) ? String(rounded) : "0"
}

export type LiftDetail = {
  barKg: number
  rows: { kg: number; count: number }[]
}

export function detailTotal(detail: LiftDetail): number {
  const side = roundKg(detail.rows.reduce((sum, row) => sum + row.kg * row.count, 0))
  return roundKg(detail.barKg + side * 2)
}

/** `20 + (10×2 + 2.3×1)×2 = 64.6 kg` */
export function freshDetail(plates: { kg: number }[]): LiftDetail {
  const kg = plates[0]?.kg
  return { barKg: 0, rows: kg == null ? [] : [{ kg, count: 1 }] }
}

export function detailFormula(detail: LiftDetail): string {
  const rows = detail.rows.filter((row) => row.count > 0 && row.kg > 0)
  const total = detailTotal({ barKg: detail.barKg, rows })
  if (rows.length === 0) return `${formatKg(detail.barKg)} kg`
  const inner = rows.map((row) => `${formatKg(row.kg)}×${row.count}`).join(" + ")
  return `${formatKg(detail.barKg)} + (${inner})×2 = ${formatKg(total)} kg`
}

export function setShort(weightText: string, reps: number | null): string {
  const weight = weightText.trim() || "自重"
  if (reps == null) return weight
  return `${weight}×${reps}`
}

export const DEFAULT_BAR_KG = [7, 15, 20]
export const DEFAULT_PLATE_KG = [1.1, 2.3, 4.6, 5, 10, 11.3]

export type GearItem = { id: string; kg: number; position: number }
export type LiftMove = { id: string; name: string; createdAt: string }
export type LiftDay = { id: string; day: string; createdAt: string }
export type LiftBlock = { id: string; dayId: string; moveId: string; position: number }
export type LiftSet = {
  id: string
  blockId: string
  position: number
  weightText: string
  weightKg: number | null
  reps: number | null
  note: string | null
  detail: LiftDetail | null
}

export type LiftFile = {
  gearSeeded: boolean
  bars: GearItem[]
  plates: GearItem[]
  moves: LiftMove[]
  days: LiftDay[]
  blocks: LiftBlock[]
  sets: LiftSet[]
}

export type GearView = { id: string; kg: number }
export type SetView = {
  id: string
  position: number
  weightText: string
  weightKg: number | null
  reps: number | null
  note: string | null
  detail: LiftDetail | null
  formula: string | null
  short: string
}
export type BlockView = {
  id: string
  position: number
  moveId: string
  name: string
  last: { day: string; label: string; shorts: string[] } | null
  sets: SetView[]
}
export type DayView = {
  day: string
  label: string
  today: boolean
  blocks: BlockView[]
  gear: { bars: GearView[]; plates: GearView[] }
  moves: { id: string; name: string }[]
}
export type HistoryDay = {
  day: string
  label: string
  lines: { name: string; shorts: string[] }[]
}
export type MovePoint = { day: string; label: string; value: number }
export type MoveHistory = {
  move: { id: string; name: string }
  unit: "kg" | "reps" | null
  series: MovePoint[]
  sessions: { day: string; label: string; sets: SetView[] }[]
}

export type LiftResult<T> = { ok: true; data: T } | { ok: false; detail: string }

const DAY = /^\d{4}-\d{2}-\d{2}$/

export function isDayKey(value: string): boolean {
  if (!DAY.test(value)) return false
  const [y, m, d] = value.split("-").map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

export function taipeiToday(now = new Date()): string {
  return dayKey(now.toISOString())
}

export function dayLabel(day: string, now = new Date()): string {
  const iso = fromTaipeiInput(`${day}T12:00`)
  return iso ? formatDayLabel(iso, now) : day
}

export function checkDay(day: string, now = new Date()): string | null {
  if (!isDayKey(day)) return "日期不對"
  if (day > taipeiToday(now)) return "不能記錄未來的日期"
  return null
}

export function normalizeName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ")
}

function namesMatch(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase()
}

function clone(data: LiftFile): LiftFile {
  return structuredClone(data)
}

function byPosition<T extends { position: number; id: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
}

export function gearList(items: GearItem[]): GearView[] {
  return byPosition(items).map((item) => ({ id: item.id, kg: item.kg }))
}

function toSetView(set: LiftSet): SetView {
  return {
    id: set.id,
    position: set.position,
    weightText: set.weightText,
    weightKg: parseWeightKg(set.weightText),
    reps: set.reps,
    note: set.note,
    detail: set.detail,
    formula: set.detail ? detailFormula(set.detail) : null,
    short: setShort(set.weightText, set.reps),
  }
}

function setsOf(data: LiftFile, blockId: string): LiftSet[] {
  return byPosition(data.sets.filter((set) => set.blockId === blockId))
}

function previousVisit(data: LiftFile, moveId: string, day: string, now: Date): BlockView["last"] {
  const dayIds = new Set(
    data.blocks.filter((block) => block.moveId === moveId).map((block) => block.dayId),
  )
  const earlier = data.days
    .filter((item) => dayIds.has(item.id) && item.day < day)
    .sort((a, b) => b.day.localeCompare(a.day))
  const prev = earlier[0]
  if (!prev) return null
  const blocks = byPosition(data.blocks.filter((block) => block.dayId === prev.id && block.moveId === moveId))
  const shorts: string[] = []
  for (const block of blocks) {
    for (const set of setsOf(data, block.id)) shorts.push(setShort(set.weightText, set.reps))
  }
  return { day: prev.day, label: dayLabel(prev.day, now), shorts }
}

export function buildDayView(data: LiftFile, day: string, now = new Date()): DayView {
  const found = data.days.find((item) => item.day === day)
  const blocks = found
    ? byPosition(data.blocks.filter((block) => block.dayId === found.id))
    : []
  return {
    day,
    label: dayLabel(day, now),
    today: day === taipeiToday(now),
    gear: { bars: gearList(data.bars), plates: gearList(data.plates) },
    moves: [...data.moves]
      .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"))
      .map((move) => ({ id: move.id, name: move.name })),
    blocks: blocks.map((block) => {
      const move = data.moves.find((item) => item.id === block.moveId)
      return {
        id: block.id,
        position: block.position,
        moveId: block.moveId,
        name: move?.name ?? "動作",
        last: previousVisit(data, block.moveId, day, now),
        sets: setsOf(data, block.id).map(toSetView),
      }
    }),
  }
}

export function buildHistory(data: LiftFile, now = new Date()): HistoryDay[] {
  const days = [...data.days].sort((a, b) => b.day.localeCompare(a.day))
  const out: HistoryDay[] = []
  for (const day of days) {
    const blocks = byPosition(data.blocks.filter((block) => block.dayId === day.id))
    if (blocks.length === 0) continue
    out.push({
      day: day.day,
      label: dayLabel(day.day, now),
      lines: blocks.map((block) => ({
        name: data.moves.find((move) => move.id === block.moveId)?.name ?? "動作",
        shorts: setsOf(data, block.id).map((set) => setShort(set.weightText, set.reps)),
      })),
    })
  }
  return out
}

export function sessionBest(
  sets: { weightText: string; reps: number | null }[],
): { unit: "kg"; value: number } | { unit: "reps"; value: number } | null {
  let bestKg: number | null = null
  for (const set of sets) {
    const kg = parseWeightKg(set.weightText)
    if (kg != null && (bestKg == null || kg > bestKg)) bestKg = kg
  }
  if (bestKg != null) return { unit: "kg", value: bestKg }
  let bestReps: number | null = null
  for (const set of sets) {
    if (set.reps != null && set.reps > 0 && (bestReps == null || set.reps > bestReps)) bestReps = set.reps
  }
  if (bestReps != null) return { unit: "reps", value: bestReps }
  return null
}

export function buildMoveHistory(data: LiftFile, moveId: string, now = new Date()): MoveHistory | null {
  const move = data.moves.find((item) => item.id === moveId)
  if (!move) return null
  const sessions: MoveHistory["sessions"] = []
  const days = [...data.days].sort((a, b) => b.day.localeCompare(a.day))
  for (const day of days) {
    const blocks = byPosition(data.blocks.filter((block) => block.dayId === day.id && block.moveId === moveId))
    if (blocks.length === 0) continue
    const sets = blocks.flatMap((block) => setsOf(data, block.id)).map(toSetView)
    sessions.push({ day: day.day, label: dayLabel(day.day, now), sets })
  }
  const ranked = [...sessions].reverse()
  const points = ranked.map((session) => ({ session, best: sessionBest(session.sets) }))
  const hasKg = points.some((point) => point.best?.unit === "kg")
  const unit: MoveHistory["unit"] = hasKg ? "kg" : points.some((point) => point.best?.unit === "reps") ? "reps" : null
  const series: MovePoint[] = []
  for (const point of points) {
    if (!point.best || point.best.unit !== unit) continue
    series.push({ day: point.session.day, label: point.session.label, value: point.best.value })
  }
  return { move: { id: move.id, name: move.name }, unit, series, sessions }
}

function blankSet(id: string, blockId: string, position: number): LiftSet {
  return { id, blockId, position, weightText: "", weightKg: null, reps: null, note: null, detail: null }
}

function copySet(set: LiftSet, id: string, blockId: string, position: number): LiftSet {
  return { ...structuredClone(set), id, blockId, position }
}

function parseGearKg(kg: number): number | null {
  if (!Number.isFinite(kg) || kg <= 0 || kg > 500) return null
  return Math.round(kg * 1000) / 1000
}

function sameKg(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.0005
}

export function addGear(data: LiftFile, kind: "bars" | "plates", kg: number, newId: () => string): LiftResult<LiftFile> {
  const parsed = parseGearKg(kg)
  if (parsed == null) return { ok: false, detail: "重量要大於 0，而且不超過 500" }
  const next = clone(data)
  const list = kind === "bars" ? next.bars : next.plates
  if (list.some((item) => sameKg(item.kg, parsed))) return { ok: false, detail: "已經有這個重量" }
  const position = list.reduce((max, item) => Math.max(max, item.position), -1) + 1
  list.push({ id: newId(), kg: parsed, position })
  return { ok: true, data: next }
}

export function updateGear(
  data: LiftFile,
  kind: "bars" | "plates",
  id: string,
  kg: number,
): LiftResult<LiftFile> {
  const parsed = parseGearKg(kg)
  if (parsed == null) return { ok: false, detail: "重量要大於 0，而且不超過 500" }
  const next = clone(data)
  const list = kind === "bars" ? next.bars : next.plates
  const item = list.find((row) => row.id === id)
  if (!item) return { ok: false, detail: "找不到這個重量" }
  if (list.some((row) => row.id !== id && sameKg(row.kg, parsed))) return { ok: false, detail: "已經有這個重量" }
  item.kg = parsed
  return { ok: true, data: next }
}

export function deleteGear(data: LiftFile, kind: "bars" | "plates", id: string): LiftResult<LiftFile> {
  const next = clone(data)
  const list = kind === "bars" ? next.bars : next.plates
  const filtered = list.filter((item) => item.id !== id)
  if (filtered.length === list.length) return { ok: false, detail: "找不到這個重量" }
  if (kind === "bars") next.bars = filtered
  else next.plates = filtered
  return { ok: true, data: next }
}

export function addBlock(
  data: LiftFile,
  day: string,
  rawName: string,
  now: Date,
  newId: () => string,
): LiftResult<LiftFile> {
  const problem = checkDay(day, now)
  if (problem) return { ok: false, detail: problem }
  const name = normalizeName(rawName)
  if (!name) return { ok: false, detail: "請輸入動作名稱" }
  if (name.length > 40) return { ok: false, detail: "動作名稱最多 40 字" }
  const next = clone(data)
  if (next.blocks.filter((block) => next.days.some((item) => item.id === block.dayId && item.day === day)).length >= 40) {
    return { ok: false, detail: "一天最多 40 個動作" }
  }
  let move = next.moves.find((item) => namesMatch(item.name, name))
  if (!move) {
    move = { id: newId(), name, createdAt: now.toISOString() }
    next.moves.push(move)
  }
  let dayRow = next.days.find((item) => item.day === day)
  if (!dayRow) {
    dayRow = { id: newId(), day, createdAt: now.toISOString() }
    next.days.push(dayRow)
  }
  const blockId = newId()
  const position = next.blocks
    .filter((block) => block.dayId === dayRow.id)
    .reduce((max, block) => Math.max(max, block.position), -1) + 1
  next.blocks.push({ id: blockId, dayId: dayRow.id, moveId: move.id, position })
  const sources = next.days
    .filter((item) => item.day < day || item.id === dayRow.id)
    .sort((a, b) => b.day.localeCompare(a.day) || b.id.localeCompare(a.id))
  let copied = false
  for (const earlier of sources) {
    const blocks = byPosition(
      next.blocks.filter((block) => block.dayId === earlier.id && block.moveId === move.id && block.id !== blockId),
    )
    if (blocks.length === 0) continue
    let index = 0
    for (const block of blocks) {
      for (const set of setsOf(next, block.id)) {
        next.sets.push(copySet(set, newId(), blockId, index))
        index += 1
      }
    }
    copied = true
    break
  }
  if (!copied) next.sets.push(blankSet(newId(), blockId, 0))
  return { ok: true, data: next }
}

export function deleteBlock(data: LiftFile, blockId: string): LiftResult<LiftFile> {
  const next = clone(data)
  if (!next.blocks.some((block) => block.id === blockId)) return { ok: false, detail: "找不到這個動作" }
  next.blocks = next.blocks.filter((block) => block.id !== blockId)
  next.sets = next.sets.filter((set) => set.blockId !== blockId)
  return { ok: true, data: next }
}

export function addSet(data: LiftFile, blockId: string, newId: () => string): LiftResult<LiftFile> {
  const next = clone(data)
  const block = next.blocks.find((item) => item.id === blockId)
  if (!block) return { ok: false, detail: "找不到這個動作" }
  const existing = setsOf(next, blockId)
  if (existing.length >= 30) return { ok: false, detail: "一組動作最多 30 組" }
  const position = existing.reduce((max, set) => Math.max(max, set.position), -1) + 1
  const last = existing[existing.length - 1]
  next.sets.push(last ? copySet(last, newId(), blockId, position) : blankSet(newId(), blockId, position))
  return { ok: true, data: next }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return null
  }
}

export function parseDetail(value: unknown): LiftDetail | null {
  if (value == null) return null
  const raw = typeof value === "string" ? parseJson(value) : value
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null
  const body = raw as { barKg?: unknown; rows?: unknown }
  if (typeof body.barKg !== "number" || !Number.isFinite(body.barKg) || !Array.isArray(body.rows)) return null
  const rows: { kg: number; count: number }[] = []
  for (const row of body.rows) {
    if (!row || typeof row !== "object") return null
    const kg = (row as { kg?: unknown }).kg
    const count = (row as { count?: unknown }).count
    if (typeof kg !== "number" || typeof count !== "number") return null
    rows.push({ kg, count })
  }
  return { barKg: body.barKg, rows }
}

function validDetail(detail: LiftDetail): string | null {
  if (!Number.isFinite(detail.barKg) || detail.barKg < 0 || detail.barKg > 500) return "槓重不對"
  if (detail.rows.length > 12) return "槓片最多 12 列"
  for (const row of detail.rows) {
    if (!Number.isFinite(row.kg) || row.kg <= 0 || row.kg > 500) return "槓片重量不對"
    if (!Number.isInteger(row.count) || row.count < 1 || row.count > 30) return "單邊片數要是 1 到 30"
  }
  return null
}

export type SetInput = {
  weightText: string
  reps: number | null
  note: string | null
  detail: LiftDetail | null
}

export function updateSet(data: LiftFile, setId: string, input: SetInput): LiftResult<LiftFile> {
  if (input.weightText.length > 80) return { ok: false, detail: "重量最多 80 字" }
  if (input.reps != null && (!Number.isInteger(input.reps) || input.reps < 0 || input.reps > 999)) {
    return { ok: false, detail: "次數要是 0 到 999 的整數" }
  }
  if (input.note && input.note.length > 200) return { ok: false, detail: "備註最多 200 字" }
  if (input.detail) {
    const problem = validDetail(input.detail)
    if (problem) return { ok: false, detail: problem }
  }
  const next = clone(data)
  const set = next.sets.find((item) => item.id === setId)
  if (!set) return { ok: false, detail: "找不到這一組" }
  set.weightText = input.weightText
  set.weightKg = parseWeightKg(input.weightText)
  set.reps = input.reps
  set.note = input.note
  set.detail = input.detail ? structuredClone(input.detail) : null
  return { ok: true, data: next }
}

export function deleteSet(data: LiftFile, setId: string): LiftResult<LiftFile> {
  const next = clone(data)
  if (!next.sets.some((set) => set.id === setId)) return { ok: false, detail: "找不到這一組" }
  next.sets = next.sets.filter((set) => set.id !== setId)
  return { ok: true, data: next }
}
