import { addCalendarDays, dayKey, formatDayLabel, fromTaipeiInput } from "./time"

export const LBS_TO_KG = 0.45359237

export const DEFAULT_BAR_KG = [7, 15, 20]
export const DEFAULT_PLATE_KG = [1.1, 2.3, 4.6, 5, 10, 11.3]

export const PARTS = ["upper", "lower", "full"] as const
export const KINDS = ["weight", "other"] as const
export type BodyPart = (typeof PARTS)[number]
export type Intensity = (typeof KINDS)[number]
export type WeightUnit = "kg" | "lbs"
export type RepsUnit = "下" | "秒" | "分"

export function asRepsUnit(value: unknown): RepsUnit {
  return value === "秒" || value === "分" ? value : "下"
}

export function repsLabel(unit: RepsUnit | null | undefined): string {
  return asRepsUnit(unit)
}

export const PART_LABEL: Record<BodyPart, string> = { upper: "上半身", lower: "下半身", full: "全身" }
export const KIND_LABEL: Record<Intensity, string> = { weight: "重量", other: "其他" }

export const DEFAULT_EXERCISES: { name: string; part: BodyPart; kind: Intensity }[] = [
  { name: "彈力帶輔助引體", part: "upper", kind: "other" },
  { name: "負向引體", part: "upper", kind: "other" },
  { name: "正手懸吊", part: "upper", kind: "other" },
  { name: "反手懸吊", part: "upper", kind: "other" },
  { name: "滑輪下拉", part: "upper", kind: "weight" },
  { name: "水平引體", part: "upper", kind: "other" },
  { name: "垂直引體", part: "upper", kind: "other" },
  { name: "TRX 引體", part: "upper", kind: "other" },
  { name: "二頭彎舉", part: "upper", kind: "weight" },
  { name: "上斜伏地挺身", part: "upper", kind: "other" },
  { name: "槓鈴肩推", part: "upper", kind: "weight" },
  { name: "羅馬尼亞硬舉", part: "lower", kind: "weight" },
  { name: "深蹲", part: "lower", kind: "weight" },
  { name: "保加利亞分腿蹲", part: "lower", kind: "weight" },
  { name: "六角槓硬舉", part: "full", kind: "weight" },
  { name: "農夫走路", part: "full", kind: "weight" },
  { name: "爬梯機", part: "full", kind: "other" },
]

export type LiftDetail = { barKg: number; rows: { kg: number; count: number; custom?: boolean }[] }

export function roundKg(n: number): number {
  return Math.round(n * 100) / 100
}

export function formatKg(n: number): string {
  const rounded = roundKg(n)
  return Number.isFinite(rounded) ? String(rounded) : "0"
}

export function formatVolume(n: number): string {
  const rounded = Math.round(n * 10) / 10
  if (!Number.isFinite(rounded)) return "0"
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

/** A whole-string plain number. `5號` and sums stay text. */
export function parseAmount(raw: string): number | null {
  const text = raw.trim()
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null
  const n = Number(text)
  return Number.isFinite(n) ? n : null
}

export function weightKg(strength: string, unit: WeightUnit | null): number | null {
  const n = parseAmount(strength)
  if (n == null) return null
  return unit === "lbs" ? n * LBS_TO_KG : n
}

export function setVolumeKg(
  set: { strength: string; unit: WeightUnit | null; reps: number | null; repsUnit?: RepsUnit | null },
  kind: Intensity,
): number {
  if (kind !== "weight" || set.reps == null) return 0
  if (set.repsUnit === "秒" || set.repsUnit === "分") return 0
  const kg = weightKg(set.strength, set.unit)
  if (kg == null) return 0
  return kg * set.reps
}

export function detailTotal(detail: LiftDetail): number {
  const side = roundKg(detail.rows.reduce((sum, row) => sum + row.kg * row.count, 0))
  return roundKg(detail.barKg + side * 2)
}

export function freshDetail(plates: { kg: number }[]): LiftDetail {
  const kg = plates[0]?.kg
  return { barKg: 0, rows: kg == null ? [] : [{ kg, count: 1 }] }
}

/** `20 + (10×2 + 2.3×1)×2 = 64.6 kg` */
export function detailFormula(detail: LiftDetail): string {
  const rows = detail.rows.filter((row) => row.count > 0 && row.kg > 0)
  const total = detailTotal({ barKg: detail.barKg, rows })
  if (rows.length === 0) return `${formatKg(detail.barKg)} kg`
  const inner = rows.map((row) => `${formatKg(row.kg)}×${row.count}`).join(" + ")
  return `${formatKg(detail.barKg)} + (${inner})×2 = ${formatKg(total)} kg`
}

/** Saved plate load under a set line. Null when there is nothing to show. */
export function formatDetailLoad(detail: LiftDetail | null | undefined): string | null {
  if (!detail) return null
  const pieces: string[] = []
  for (const row of detail.rows) {
    if (!(row.count > 0) || !(row.kg > 0)) continue
    const label = `${formatKg(row.kg)} kg`
    for (let n = 0; n < row.count; n += 1) pieces.push(label)
  }
  if (detail.barKg > 0 && pieces.length === 0) return `${formatKg(detail.barKg)} kg 空槓`
  if (pieces.length === 0) return null
  const listed = pieces.length === 1 ? pieces[0] : `( ${pieces.join(" + ")} )`
  const load = `${listed} x 2`
  if (!(detail.barKg > 0)) return load
  return `${formatKg(detail.barKg)} kg 空槓 + ${load}`
}

export function formatSetLine(
  set: { strength: string; unit: WeightUnit | null; reps: number | null; repsUnit?: RepsUnit | null },
  kind: Intensity,
): string {
  const text = set.strength.trim()
  const unit = repsLabel(set.repsUnit)
  if (kind === "other") {
    const bare = text === "" || text === "無"
    if (set.reps == null) return bare ? "—" : text
    if (bare) return `${set.reps} ${unit}`
    return `${text} × ${set.reps} ${unit}`
  }
  let strength = text || "—"
  if (text && parseAmount(text) != null && set.unit) {
    strength = `${text} ${set.unit === "lbs" ? "lbs" : "kg"}`
  }
  if (set.reps == null) return strength
  return `${strength} × ${set.reps} ${unit}`
}

export function formatLastStrength(
  set: { strength: string; unit: WeightUnit | null; reps: number | null; repsUnit?: RepsUnit | null },
  kind: Intensity,
): string {
  const text = set.strength.trim()
  const reps = repsLabel(set.repsUnit)
  if (kind === "other") {
    const bare = text === "" || text === "無"
    if (set.reps == null) return bare ? "—" : text
    if (bare) return `${set.reps} ${reps}`
    return `${text} · ${set.reps} ${reps}`
  }
  let strength = text || "—"
  if (text && parseAmount(text) != null && set.unit) strength = `${text} ${set.unit === "lbs" ? "lbs" : "kg"}`
  if (set.reps == null) return strength
  return `${strength} · ${set.reps} ${reps}`
}

export type GearItem = { id: string; kg: number; position: number }
export type Exercise = {
  id: string
  name: string
  part: BodyPart
  kind: Intensity
  favorite: boolean
  position: number
  createdAt: string
}
export type LiftDay = { id: string; day: string; createdAt: string }
export type LiftEntry = { id: string; dayId: string; exerciseId: string; position: number }
export type LiftSet = {
  id: string
  entryId: string
  position: number
  strength: string
  unit: WeightUnit | null
  reps: number | null
  repsUnit: RepsUnit
  detail: LiftDetail | null
}
export type LiftFile = {
  seeded: boolean
  bars: GearItem[]
  plates: GearItem[]
  exercises: Exercise[]
  days: LiftDay[]
  entries: LiftEntry[]
  sets: LiftSet[]
}

export type GearView = { id: string; kg: number }
export type ExerciseView = { id: string; name: string; part: BodyPart; kind: Intensity; favorite: boolean }
export type SetView = {
  id: string
  strength: string
  unit: WeightUnit | null
  reps: number | null
  repsUnit: RepsUnit
  detail: LiftDetail | null
  line: string
  detailLine: string | null
}
export type EntryView = {
  id: string
  exerciseId: string
  name: string
  part: BodyPart
  kind: Intensity
  favorite: boolean
  sets: SetView[]
}
export type LogView = { mode: "today" | "recent" | "day"; day: string; label: string; entries: EntryView[] }
export type DraftSet = {
  strength: string
  unit: WeightUnit | null
  reps: number | null
  repsUnit: RepsUnit
  detail: LiftDetail | null
}
export type Board = {
  today: string
  day: string
  exercises: ExerciseView[]
  bars: GearView[]
  plates: GearView[]
  previous: Record<string, DraftSet[]>
  log: LogView | null
}
export type WindowStats = {
  days: number
  volumeKg: number
  sets: Record<BodyPart, number>
}
export type HistoryEntry = {
  id: string
  exerciseId: string
  name: string
  part: BodyPart
  kind: Intensity
  favorite: boolean
  lines: string[]
  sets: SetView[]
}
export type HistoryDay = {
  day: string
  label: string
  count: number
  parts: BodyPart[]
  names: string[]
  exercises: HistoryEntry[]
}
export type HistoryExercise = {
  id: string
  name: string
  part: BodyPart
  kind: Intensity
  lastDay: string | null
  lastLabel: string | null
  lastStrength: string | null
  lastDetail: string | null
  favorite: boolean
}
export type HistoryView = {
  stats: { week: WindowStats; month: WindowStats }
  days: HistoryDay[]
  exercises: HistoryExercise[]
}
export type ChartPoint = { day: string; label: string; value: number; mark?: string }
export type ExerciseChart = {
  toggle: boolean
  weight: ChartPoint[]
  volume: ChartPoint[]
  count: ChartPoint[]
  countAxis: "次" | "秒" | "分"
}
export type ExerciseHistory = {
  exercise: ExerciseView
  chart: ExerciseChart
  sessions: {
    day: string
    label: string
    lines: string[]
    entries: { id: string; lines: string[]; sets: SetView[] }[]
  }[]
}
export type Catalog = { exercises: ExerciseView[]; bars: GearView[]; plates: GearView[] }
export type LiftResult<T> = { ok: true; data: T } | { ok: false; detail: string }
export type SetInput = DraftSet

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

export function checkDay(day: string, now = new Date()): string | null {
  if (!isDayKey(day)) return "日期不對"
  if (day > taipeiToday(now)) return "不能記錄未來的日期"
  return null
}

export function checkRange(from: string, to: string): string | null {
  if (!isDayKey(from) || !isDayKey(to)) return "from 和 to 要是 YYYY-MM-DD"
  if (from > to) return "from 不能晚於 to"
  return null
}

export function dayLabel(day: string, now = new Date()): string {
  const iso = fromTaipeiInput(`${day}T12:00`)
  return iso ? formatDayLabel(iso, now) : day
}

export function normalizeName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ")
}

export function defaultLiftFile(newId: () => string): LiftFile {
  const now = new Date().toISOString()
  return {
    seeded: true,
    bars: DEFAULT_BAR_KG.map((kg, position) => ({ id: newId(), kg, position })),
    plates: DEFAULT_PLATE_KG.map((kg, position) => ({ id: newId(), kg, position })),
    exercises: DEFAULT_EXERCISES.map((item, position) => ({
      id: newId(),
      name: item.name,
      part: item.part,
      kind: item.kind,
      position,
      favorite: true,
      createdAt: now,
    })),
    days: [],
    entries: [],
    sets: [],
  }
}

function withRepsUnit(set: LiftSet): LiftSet {
  const repsUnit = asRepsUnit(set.repsUnit)
  return set.repsUnit === repsUnit ? set : { ...set, repsUnit }
}

export function normalizeLiftFile(raw: unknown, newId: () => string): { file: LiftFile; changed: boolean } {
  if (!isLiftFile(raw)) return { file: defaultLiftFile(newId), changed: true }
  const needsUnits = raw.sets.some((set) => asRepsUnit(set.repsUnit) !== set.repsUnit)
  const needsFavorite = raw.exercises.some((exercise) => typeof exercise.favorite !== "boolean")
  if (raw.seeded && !needsUnits && !needsFavorite) return { file: raw, changed: false }
  const next = structuredClone(raw)
  next.sets = next.sets.map(withRepsUnit)
  next.exercises = next.exercises.map((exercise) =>
    typeof exercise.favorite === "boolean" ? exercise : { ...exercise, favorite: true },
  )
  if (!next.seeded) {
    const seeded = defaultLiftFile(newId)
    if (next.bars.length === 0) next.bars = seeded.bars
    if (next.plates.length === 0) next.plates = seeded.plates
    if (next.exercises.length === 0) next.exercises = seeded.exercises
    next.seeded = true
  }
  return { file: next, changed: true }
}

function isLiftFile(raw: unknown): raw is LiftFile {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return false
  if ("moves" in raw || "gearSeeded" in raw) return false
  const body = raw as Partial<LiftFile>
  return (
    typeof body.seeded === "boolean" &&
    Array.isArray(body.bars) &&
    Array.isArray(body.plates) &&
    Array.isArray(body.exercises) &&
    Array.isArray(body.days) &&
    Array.isArray(body.entries) &&
    Array.isArray(body.sets)
  )
}

function clone(data: LiftFile): LiftFile {
  return structuredClone(data)
}

function byPosition<T extends { position: number; id: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
}

function namesMatch(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase()
}

export function gearList(items: GearItem[]): GearView[] {
  return byPosition(items).map((item) => ({ id: item.id, kg: item.kg }))
}

export function exerciseList(items: Exercise[]): ExerciseView[] {
  const order: Record<BodyPart, number> = { upper: 0, lower: 1, full: 2 }
  return [...items]
    .sort((a, b) => order[a.part] - order[b.part] || a.position - b.position || a.name.localeCompare(b.name, "zh-Hant"))
    .map((item) => ({ id: item.id, name: item.name, part: item.part, kind: item.kind, favorite: item.favorite === true }))
}

function setsOf(data: LiftFile, entryId: string): LiftSet[] {
  return byPosition(data.sets.filter((set) => set.entryId === entryId))
}

function entriesOf(data: LiftFile, dayId: string): LiftEntry[] {
  return byPosition(data.entries.filter((entry) => entry.dayId === dayId))
}

function exerciseOf(data: LiftFile, id: string): Exercise | undefined {
  return data.exercises.find((item) => item.id === id)
}

function toSetView(set: LiftSet, kind: Intensity): SetView {
  const repsUnit = asRepsUnit(set.repsUnit)
  const view = { ...set, repsUnit }
  return {
    id: set.id,
    strength: set.strength,
    unit: set.unit,
    reps: set.reps,
    repsUnit,
    detail: set.detail,
    line: formatSetLine(view, kind),
    detailLine: formatDetailLoad(set.detail),
  }
}

function toDraft(set: LiftSet): DraftSet {
  return {
    strength: set.strength,
    unit: set.unit,
    reps: set.reps,
    repsUnit: asRepsUnit(set.repsUnit),
    detail: set.detail ? structuredClone(set.detail) : null,
  }
}

function entryView(data: LiftFile, entry: LiftEntry): EntryView | null {
  const exercise = exerciseOf(data, entry.exerciseId)
  if (!exercise) return null
  return {
    id: entry.id,
    exerciseId: exercise.id,
    name: exercise.name,
    part: exercise.part,
    kind: exercise.kind,
    favorite: exercise.favorite === true,
    sets: setsOf(data, entry.id).map((set) => toSetView(set, exercise.kind)),
  }
}

function logForDay(data: LiftFile, day: LiftDay, mode: LogView["mode"], now: Date): LogView | null {
  const entries = entriesOf(data, day.id)
    .map((entry) => entryView(data, entry))
    .filter((entry): entry is EntryView => entry != null)
  if (entries.length === 0) return null
  return { mode, day: day.day, label: dayLabel(day.day, now), entries }
}

export function buildBoard(data: LiftFile, now = new Date(), selected = taipeiToday(now)): Board {
  const today = taipeiToday(now)
  const row = data.days.find((item) => item.day === selected)
  let log = row ? logForDay(data, row, selected === today ? "today" : "day", now) : null
  if (!log && selected === today) {
    const past = [...data.days].filter((item) => item.day < today).sort((a, b) => b.day.localeCompare(a.day))
    for (const day of past) {
      log = logForDay(data, day, "recent", now)
      if (log) break
    }
  }
  const previous: Record<string, DraftSet[]> = {}
  for (const exercise of data.exercises) {
    const draft = lastDraft(data, exercise.id, selected)
    if (draft) previous[exercise.id] = draft
  }
  return {
    today,
    day: selected,
    exercises: exerciseList(data.exercises),
    bars: gearList(data.bars),
    plates: gearList(data.plates),
    previous,
    log,
  }
}

export function pickPreviousSets<T>(entries: { day: string; sets: T[] }[], day: string): T[] | null {
  const dated = entries
    .filter((item) => item.sets.length > 0)
    .sort((a, b) => b.day.localeCompare(a.day))
  const earlier = dated.find((item) => item.day < day)
  return (earlier ?? dated[0])?.sets ?? null
}

function lastDraft(data: LiftFile, exerciseId: string, today: string): DraftSet[] | null {
  const days = [...data.days].filter((item) => item.day <= today).sort((a, b) => b.day.localeCompare(a.day))
  for (const day of days) {
    const entries = entriesOf(data, day.id).filter((entry) => entry.exerciseId === exerciseId)
    const last = entries[entries.length - 1]
    if (!last) continue
    const sets = setsOf(data, last.id)
    if (sets.length === 0) continue
    return sets.map(toDraft)
  }
  return null
}

function emptyStats(): WindowStats {
  return { days: 0, volumeKg: 0, sets: { upper: 0, lower: 0, full: 0 } }
}

function inWindow(day: string, today: string, span: number): boolean {
  return day >= addCalendarDays(today, -(span - 1)) && day <= today
}

export function buildHistory(data: LiftFile, now = new Date()): HistoryView {
  const today = taipeiToday(now)
  const week = emptyStats()
  const month = emptyStats()
  const days = [...data.days].sort((a, b) => b.day.localeCompare(a.day))
  const historyDays: HistoryDay[] = []
  for (const day of days) {
    const entries = entriesOf(data, day.id)
      .map((entry) => entryView(data, entry))
      .filter((entry): entry is EntryView => entry != null)
    if (entries.length === 0) continue
    const partOrder: Record<BodyPart, number> = { upper: 0, lower: 1, full: 2 }
    const parts = [...new Set(entries.map((entry) => entry.part))].sort((a, b) => partOrder[a] - partOrder[b])
    historyDays.push({
      day: day.day,
      label: dayLabel(day.day, now),
      count: entries.length,
      parts,
      names: entries.map((entry) => entry.name),
      exercises: entries.map((entry) => ({
        id: entry.id,
        exerciseId: entry.exerciseId,
        name: entry.name,
        part: entry.part,
        kind: entry.kind,
        favorite: entry.favorite,
        lines: entry.sets.map((set) => set.line),
        sets: entry.sets,
      })),
    })
    const windows = [
      inWindow(day.day, today, 7) ? week : null,
      inWindow(day.day, today, 28) ? month : null,
    ].filter((item): item is WindowStats => item != null)
    for (const stats of windows) stats.days += 1
    for (const entry of entries) {
      for (const stats of windows) {
        stats.sets[entry.part] += entry.sets.length
        for (const set of entry.sets) stats.volumeKg += setVolumeKg(set, entry.kind)
      }
    }
  }
  const lastByExercise = new Map<string, { day: string; set: LiftSet }>()
  for (const day of [...days].reverse()) {
    for (const entry of entriesOf(data, day.id)) {
      const sets = setsOf(data, entry.id)
      const set = sets[sets.length - 1]
      if (set) lastByExercise.set(entry.exerciseId, { day: day.day, set })
    }
  }
  const exercises = exerciseList(data.exercises)
    .map((exercise) => {
      const last = lastByExercise.get(exercise.id)
      return {
        ...exercise,
        lastDay: last?.day ?? null,
        lastLabel: last ? dayLabel(last.day, now) : null,
        lastStrength: last ? formatLastStrength(last.set, exercise.kind) : null,
        lastDetail: last ? formatDetailLoad(last.set.detail) : null,
      }
    })
    .sort((a, b) => {
      if (a.lastDay && b.lastDay && a.lastDay !== b.lastDay) return b.lastDay.localeCompare(a.lastDay)
      if (a.lastDay && !b.lastDay) return -1
      if (!a.lastDay && b.lastDay) return 1
      return 0
    })
  return { stats: { week, month }, days: historyDays, exercises }
}

function majorityRepsUnit(sets: { repsUnit?: RepsUnit | null }[]): RepsUnit {
  let down = 0
  let seconds = 0
  let minutes = 0
  for (const set of sets) {
    const unit = asRepsUnit(set.repsUnit)
    if (unit === "秒") seconds += 1
    else if (unit === "分") minutes += 1
    else down += 1
  }
  if (down >= seconds && down >= minutes) return "下"
  if (seconds >= minutes) return "秒"
  return "分"
}

function heaviest(sets: LiftSet[]): { kg: number; reps: number | null } | null {
  let best: { kg: number; reps: number | null } | null = null
  for (const set of sets) {
    const kg = weightKg(set.strength, set.unit)
    if (kg == null) continue
    const rounded = roundKg(kg)
    const reps = set.reps
    if (!best || rounded > best.kg || (rounded === best.kg && (reps ?? -1) > (best.reps ?? -1))) {
      best = { kg: rounded, reps }
    }
  }
  return best
}

function maxCount(sets: LiftSet[], unit: RepsUnit): number | null {
  let best: number | null = null
  for (const set of sets) {
    if (asRepsUnit(set.repsUnit) !== unit || set.reps == null) continue
    if (best == null || set.reps > best) best = set.reps
  }
  return best
}

function markTies(points: { day: string; label: string; value: number; reps: number | null }[]): ChartPoint[] {
  return points.map((point, index) => {
    const prev = points[index - 1]
    const next = points[index + 1]
    const tied = (prev != null && prev.value === point.value) || (next != null && next.value === point.value)
    return {
      day: point.day,
      label: point.label,
      value: point.value,
      mark: tied && point.reps != null ? String(point.reps) : undefined,
    }
  })
}

export function buildExerciseHistory(data: LiftFile, exerciseId: string, now = new Date()): ExerciseHistory | null {
  const exercise = exerciseOf(data, exerciseId)
  if (!exercise) return null
  const sessions: {
    day: string
    label: string
    sets: LiftSet[]
    volume: number
    entries: { id: string; lines: string[]; sets: SetView[] }[]
  }[] = []
  const days = [...data.days].sort((a, b) => b.day.localeCompare(a.day))
  for (const day of days) {
    const entries = entriesOf(data, day.id).filter((entry) => entry.exerciseId === exerciseId)
    if (entries.length === 0) continue
    const sets = entries.flatMap((entry) => setsOf(data, entry.id))
    const volume = sets.reduce((sum, set) => sum + setVolumeKg(set, exercise.kind), 0)
    sessions.push({
      day: day.day,
      label: dayLabel(day.day, now),
      sets,
      volume,
      entries: entries.map((entry) => {
        const views = setsOf(data, entry.id).map((set) => toSetView(set, exercise.kind))
        return { id: entry.id, lines: views.map((set) => set.line), sets: views }
      }),
    })
  }
  const recent = sessions.slice(0, 20).reverse()
  const countUnit = majorityRepsUnit(sessions.flatMap((session) => session.sets))
  const weight =
    exercise.kind === "weight"
      ? markTies(
          recent.flatMap((session) => {
            const best = heaviest(session.sets)
            return best ? [{ day: session.day, label: session.label, value: best.kg, reps: best.reps }] : []
          }),
        )
      : []
  const volume =
    exercise.kind === "weight"
      ? recent.map((session) => ({ day: session.day, label: session.label, value: session.volume }))
      : []
  const count =
    exercise.kind === "other"
      ? recent.flatMap((session) => {
          const value = maxCount(session.sets, countUnit)
          return value == null ? [] : [{ day: session.day, label: session.label, value }]
        })
      : []
  return {
    exercise: {
      id: exercise.id,
      name: exercise.name,
      part: exercise.part,
      kind: exercise.kind,
      favorite: exercise.favorite === true,
    },
    chart: {
      toggle: exercise.kind === "weight" && countUnit === "下",
      weight,
      volume,
      count,
      countAxis: countUnit === "秒" ? "秒" : countUnit === "分" ? "分" : "次",
    },
    sessions: sessions.map((session) => ({
      day: session.day,
      label: session.label,
      lines: session.sets.map((set) => formatSetLine(set, exercise.kind)),
      entries: session.entries,
    })),
  }
}

export function catalogOf(data: LiftFile): Catalog {
  return { exercises: exerciseList(data.exercises), bars: gearList(data.bars), plates: gearList(data.plates) }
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

export function updateGear(data: LiftFile, kind: "bars" | "plates", id: string, kg: number): LiftResult<LiftFile> {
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

export function isPart(value: unknown): value is BodyPart {
  return value === "upper" || value === "lower" || value === "full"
}

export function isKind(value: unknown): value is Intensity {
  return value === "weight" || value === "other"
}

export function addExercise(
  data: LiftFile,
  rawName: string,
  part: BodyPart,
  kind: Intensity,
  now: Date,
  newId: () => string,
): LiftResult<LiftFile> {
  const name = normalizeName(rawName)
  const problem = checkName(data, name, null)
  if (problem) return { ok: false, detail: problem }
  const next = clone(data)
  if (next.exercises.length >= 80) return { ok: false, detail: "動作最多 80 個" }
  const position = next.exercises.reduce((max, item) => Math.max(max, item.position), -1) + 1
  next.exercises.push({ id: newId(), name, part, kind, favorite: false, position, createdAt: now.toISOString() })
  return { ok: true, data: next }
}

export function updateExercise(
  data: LiftFile,
  id: string,
  rawName: string,
  part: BodyPart,
  kind: Intensity,
): LiftResult<LiftFile> {
  const name = normalizeName(rawName)
  const problem = checkName(data, name, id)
  if (problem) return { ok: false, detail: problem }
  const next = clone(data)
  const item = next.exercises.find((exercise) => exercise.id === id)
  if (!item) return { ok: false, detail: "找不到這個動作" }
  item.name = name
  item.part = part
  item.kind = kind
  return { ok: true, data: next }
}

export function setExerciseFavorite(data: LiftFile, id: string, favorite: boolean): LiftResult<LiftFile> {
  const next = clone(data)
  const item = next.exercises.find((exercise) => exercise.id === id)
  if (!item) return { ok: false, detail: "找不到這個動作" }
  item.favorite = favorite
  return { ok: true, data: next }
}

export function deleteExercise(data: LiftFile, id: string): LiftResult<LiftFile> {
  const next = clone(data)
  if (!next.exercises.some((exercise) => exercise.id === id)) return { ok: false, detail: "找不到這個動作" }
  const entryIds = new Set(next.entries.filter((entry) => entry.exerciseId === id).map((entry) => entry.id))
  next.exercises = next.exercises.filter((exercise) => exercise.id !== id)
  next.entries = next.entries.filter((entry) => entry.exerciseId !== id)
  next.sets = next.sets.filter((set) => !entryIds.has(set.entryId))
  dropEmptyDays(next)
  return { ok: true, data: next }
}

function checkName(data: LiftFile, name: string, ignoreId: string | null): string | null {
  if (!name) return "請輸入動作名稱"
  if (name.length > 40) return "動作名稱最多 40 字"
  if (data.exercises.some((item) => item.id !== ignoreId && namesMatch(item.name, name))) return "已經有這個動作"
  return null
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

export function readSetInputs(value: unknown, kind: Intensity): LiftResult<SetInput[]> {
  if (!Array.isArray(value) || value.length === 0) return { ok: false, detail: "至少要有一組" }
  if (value.length > 30) return { ok: false, detail: "一次最多 30 組" }
  const sets: SetInput[] = []
  for (const item of value) {
    const parsed = readOneSet(item, kind)
    if (!parsed.ok) return parsed
    sets.push(parsed.data)
  }
  return { ok: true, data: sets }
}

function readOneSet(value: unknown, kind: Intensity): LiftResult<SetInput> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, detail: "組數格式不對" }
  const body = value as { strength?: unknown; unit?: unknown; reps?: unknown; repsUnit?: unknown; detail?: unknown }
  if (typeof body.strength !== "string") return { ok: false, detail: "強度要是文字" }
  if (body.strength.trim().length > 80) return { ok: false, detail: "強度最多 80 字" }
  let reps: number | null = null
  if (body.reps != null) {
    if (typeof body.reps !== "number" || !Number.isInteger(body.reps)) return { ok: false, detail: "次數要是整數" }
    reps = body.reps
  }
  if (reps != null && (reps < 0 || reps > 999)) return { ok: false, detail: "次數要是 0 到 999 的整數" }
  if (body.repsUnit != null && body.repsUnit !== "下" && body.repsUnit !== "秒" && body.repsUnit !== "分") {
    return { ok: false, detail: "次數單位要是下、秒或分" }
  }
  const repsUnit = asRepsUnit(body.repsUnit)
  let unit: WeightUnit | null = null
  if (kind === "weight") {
    unit = body.unit === "lbs" ? "lbs" : "kg"
  }
  let detail: LiftDetail | null = null
  if (kind === "weight" && unit === "kg" && body.detail != null) {
    detail = parseDetail(body.detail)
    if (!detail) return { ok: false, detail: "詳細記錄的格式不對" }
    const problem = validDetail(detail)
    if (problem) return { ok: false, detail: problem }
  }
  return { ok: true, data: { strength: body.strength.trim(), unit, reps, repsUnit, detail } }
}

export function recordEntry(
  data: LiftFile,
  exerciseId: string,
  sets: SetInput[],
  dayKeyValue: string,
  now: Date,
  newId: () => string,
): LiftResult<LiftFile> {
  const problem = checkDay(dayKeyValue, now)
  if (problem) return { ok: false, detail: problem }
  const exercise = exerciseOf(data, exerciseId)
  if (!exercise) return { ok: false, detail: "找不到這個動作" }
  const checked = readSetInputs(sets, exercise.kind)
  if (!checked.ok) return checked
  const next = clone(data)
  let day = next.days.find((item) => item.day === dayKeyValue)
  if (!day) {
    day = { id: newId(), day: dayKeyValue, createdAt: now.toISOString() }
    next.days.push(day)
  }
  if (entriesOf(next, day.id).length >= 40) return { ok: false, detail: "一天最多 40 個動作" }
  const entryId = newId()
  const position = next.entries.filter((entry) => entry.dayId === day.id).reduce((max, entry) => Math.max(max, entry.position), -1) + 1
  next.entries.push({ id: entryId, dayId: day.id, exerciseId, position })
  checked.data.forEach((set, index) => next.sets.push(makeSet(newId(), entryId, index, set)))
  return { ok: true, data: next }
}

export function replaceEntry(
  data: LiftFile,
  entryId: string,
  sets: SetInput[],
  newId: () => string,
  move?: { day: string; now: Date },
): LiftResult<LiftFile> {
  const entry = data.entries.find((item) => item.id === entryId)
  if (!entry) return { ok: false, detail: "找不到這筆紀錄" }
  const exercise = exerciseOf(data, entry.exerciseId)
  if (!exercise) return { ok: false, detail: "找不到這個動作" }
  const checked = readSetInputs(sets, exercise.kind)
  if (!checked.ok) return checked
  const next = clone(data)
  const current = next.entries.find((item) => item.id === entryId)
  if (!current) return { ok: false, detail: "找不到這筆紀錄" }
  if (move) {
    const problem = checkDay(move.day, move.now)
    if (problem) return { ok: false, detail: problem }
    const source = next.days.find((item) => item.id === current.dayId)
    if (!source || source.day !== move.day) {
      let target = next.days.find((item) => item.day === move.day)
      if (!target) {
        target = { id: newId(), day: move.day, createdAt: move.now.toISOString() }
        next.days.push(target)
      }
      if (current.dayId !== target.id && entriesOf(next, target.id).length >= 40) {
        return { ok: false, detail: "一天最多 40 個動作" }
      }
      if (current.dayId !== target.id) {
        current.dayId = target.id
        current.position =
          next.entries.filter((item) => item.dayId === target.id && item.id !== current.id).reduce((max, item) => Math.max(max, item.position), -1) + 1
      }
    }
  }
  next.sets = next.sets.filter((set) => set.entryId !== entryId)
  checked.data.forEach((set, index) => next.sets.push(makeSet(newId(), entryId, index, set)))
  dropEmptyDays(next)
  return { ok: true, data: next }
}

export function deleteEntry(data: LiftFile, entryId: string): LiftResult<LiftFile> {
  const next = clone(data)
  if (!next.entries.some((entry) => entry.id === entryId)) return { ok: false, detail: "找不到這筆紀錄" }
  next.entries = next.entries.filter((entry) => entry.id !== entryId)
  next.sets = next.sets.filter((set) => set.entryId !== entryId)
  dropEmptyDays(next)
  return { ok: true, data: next }
}

export function deleteDay(data: LiftFile, day: string): LiftResult<LiftFile> {
  const found = data.days.find((item) => item.day === day)
  if (!found) return { ok: false, detail: "找不到這一天" }
  const next = clone(data)
  const ids = new Set(next.entries.filter((entry) => entry.dayId === found.id).map((entry) => entry.id))
  next.entries = next.entries.filter((entry) => entry.dayId !== found.id)
  next.sets = next.sets.filter((set) => !ids.has(set.entryId))
  dropEmptyDays(next)
  return { ok: true, data: next }
}

function makeSet(id: string, entryId: string, position: number, input: SetInput): LiftSet {
  return {
    id,
    entryId,
    position,
    strength: input.strength,
    unit: input.unit,
    reps: input.reps,
    repsUnit: asRepsUnit(input.repsUnit),
    detail: input.detail ? structuredClone(input.detail) : null,
  }
}

function dropEmptyDays(data: LiftFile) {
  const used = new Set(data.entries.map((entry) => entry.dayId))
  data.days = data.days.filter((day) => used.has(day.id))
}

const PART_INPUT: Record<string, BodyPart> = { 上半身: "upper", 下半身: "lower", 全身: "full" }
const KIND_INPUT: Record<string, Intensity> = { 重量: "weight", 其他: "other" }

export type AssistantSet = { strength: string; unit: WeightUnit | null; reps: number | null; repsUnit: RepsUnit }
export type AssistantDraft = {
  date: string
  exercise: string
  sets: AssistantSet[]
  part: BodyPart | null
  kind: Intensity | null
}
export type AssistantEntryView = {
  id: string
  exercise: string
  part: string
  type: string
  sets: AssistantSet[]
  volumeKg: number
}
export type AssistantLog = { days: { date: string; entries: AssistantEntryView[] }[] }
export type AssistantExercise = { name: string; part: string; type: string }

export function parseAssistantBody(value: unknown, now = new Date()): LiftResult<AssistantDraft[]> {
  if (Array.isArray(value)) {
    if (value.length === 0) return { ok: false, detail: "至少要有一筆" }
    if (value.length > 200) return { ok: false, detail: "一次最多 200 筆" }
  } else if (!value || typeof value !== "object") {
    return { ok: false, detail: "請給 JSON 物件或陣列" }
  }
  const list = Array.isArray(value) ? value : [value]
  const drafts: AssistantDraft[] = []
  for (const item of list) {
    const parsed = parseAssistantEntry(item, now)
    if (!parsed.ok) return parsed
    drafts.push(parsed.data)
  }
  return { ok: true, data: drafts }
}

function parseAssistantEntry(value: unknown, now: Date): LiftResult<AssistantDraft> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, detail: "每一筆要是物件" }
  const body = value as Record<string, unknown>
  if (typeof body.date !== "string") return { ok: false, detail: "日期要是 YYYY-MM-DD" }
  const problem = checkDay(body.date, now)
  if (problem) return { ok: false, detail: problem }
  if (typeof body.exercise !== "string" || !normalizeName(body.exercise)) return { ok: false, detail: "請給動作名稱" }
  let part: BodyPart | null = null
  if (body.part != null) {
    if (typeof body.part !== "string" || !PART_INPUT[body.part]) return { ok: false, detail: "部位要是上半身、下半身或全身" }
    part = PART_INPUT[body.part]
  }
  let kind: Intensity | null = null
  if (body.type != null) {
    if (typeof body.type !== "string" || !KIND_INPUT[body.type]) return { ok: false, detail: "類型要是重量或其他" }
    kind = KIND_INPUT[body.type]
  }
  const sets = readAssistantSets(body.sets)
  if (!sets.ok) return sets
  return { ok: true, data: { date: body.date, exercise: normalizeName(body.exercise), sets: sets.data, part, kind } }
}

function readAssistantSets(value: unknown): LiftResult<AssistantSet[]> {
  if (!Array.isArray(value) || value.length === 0) return { ok: false, detail: "至少要有一組" }
  if (value.length > 30) return { ok: false, detail: "一次最多 30 組" }
  const sets: AssistantSet[] = []
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return { ok: false, detail: "組數格式不對" }
    const body = item as { strength?: unknown; unit?: unknown; reps?: unknown; repsUnit?: unknown }
    if (typeof body.strength !== "string") return { ok: false, detail: "強度要是文字" }
    if (body.strength.trim().length > 80) return { ok: false, detail: "強度最多 80 字" }
    if (body.unit != null && body.unit !== "kg" && body.unit !== "lbs") return { ok: false, detail: "單位要是 kg、lbs 或 null" }
    let reps: number | null = null
    if (body.reps != null) {
      if (typeof body.reps !== "number" || !Number.isInteger(body.reps) || body.reps < 0 || body.reps > 999) {
        return { ok: false, detail: "次數要是 0 到 999 的整數或 null" }
      }
      reps = body.reps
    }
    if (body.repsUnit != null && body.repsUnit !== "下" && body.repsUnit !== "秒" && body.repsUnit !== "分") {
      return { ok: false, detail: "次數單位要是下、秒或分" }
    }
    const unit: WeightUnit | null = body.unit === "lbs" ? "lbs" : body.unit === "kg" ? "kg" : null
    sets.push({ strength: body.strength.trim(), unit, reps, repsUnit: asRepsUnit(body.repsUnit) })
  }
  return { ok: true, data: sets }
}

function exerciseNames(data: LiftFile): string {
  return exerciseList(data.exercises).map((item) => item.name).join("、")
}

function findByName(data: LiftFile, name: string): Exercise | undefined {
  return data.exercises.find((item) => normalizeName(item.name) === name)
}

export function applyAssistantEntries(
  data: LiftFile,
  drafts: AssistantDraft[],
  now: Date,
  newId: () => string,
): LiftResult<{ file: LiftFile; ids: string[] }> {
  let next = data
  const ids: string[] = []
  for (const draft of drafts) {
    let exercise = findByName(next, draft.exercise)
    if (!exercise) {
      if (!draft.part || !draft.kind) {
        return { ok: false, detail: `找不到「${draft.exercise}」。現有動作：${exerciseNames(next)}` }
      }
      const added = addExercise(next, draft.exercise, draft.part, draft.kind, now, newId)
      if (!added.ok) return added
      next = added.data
      exercise = findByName(next, draft.exercise)
      if (!exercise) return { ok: false, detail: "找不到這個動作" }
    }
    const matched = exercise
    if (matched.kind === "other" && draft.sets.some((set) => set.unit != null)) {
      return { ok: false, detail: `「${matched.name}」是其他類，單位要是 null` }
    }
    const sets: SetInput[] = draft.sets.map((set) => ({
      strength: set.strength,
      unit: matched.kind === "weight" ? (set.unit ?? "kg") : null,
      reps: set.reps,
      repsUnit: asRepsUnit(set.repsUnit),
      detail: null,
    }))
    const before = new Set(next.entries.map((entry) => entry.id))
    const saved = recordEntry(next, matched.id, sets, draft.date, now, newId)
    if (!saved.ok) return saved
    next = saved.data
    const created = next.entries.find((entry) => !before.has(entry.id))
    if (!created) return { ok: false, detail: "沒有寫入" }
    ids.push(created.id)
  }
  return { ok: true, data: { file: next, ids } }
}

export function buildAssistantLog(data: LiftFile, from: string, to: string): AssistantLog {
  const days = [...data.days].filter((day) => day.day >= from && day.day <= to).sort((a, b) => a.day.localeCompare(b.day))
  const out: AssistantLog["days"] = []
  for (const day of days) {
    const entries: AssistantEntryView[] = []
    for (const entry of entriesOf(data, day.id)) {
      const exercise = exerciseOf(data, entry.exerciseId)
      if (!exercise) continue
      const sets = setsOf(data, entry.id)
      const volumeKg = sets.reduce((sum, set) => sum + setVolumeKg(set, exercise.kind), 0)
      entries.push({
        id: entry.id,
        exercise: exercise.name,
        part: PART_LABEL[exercise.part],
        type: KIND_LABEL[exercise.kind],
        sets: sets.map((set) => ({
          strength: set.strength,
          unit: set.unit,
          reps: set.reps,
          repsUnit: asRepsUnit(set.repsUnit),
        })),
        volumeKg: exercise.kind === "weight" ? volumeKg : 0,
      })
    }
    if (entries.length > 0) out.push({ date: day.day, entries })
  }
  return { days: out }
}

export function assistantExercises(data: LiftFile): AssistantExercise[] {
  return exerciseList(data.exercises).map((item) => ({
    name: item.name,
    part: PART_LABEL[item.part],
    type: KIND_LABEL[item.kind],
  }))
}
