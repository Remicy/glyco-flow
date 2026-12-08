import { randomUUID } from "crypto"
import {
  addExercise,
  addGear,
  asRepsUnit,
  applyAssistantEntries,
  assistantExercises,
  buildAssistantLog,
  buildBoard,
  buildExerciseHistory,
  buildHistory,
  catalogOf,
  checkDay,
  checkRange,
  deleteDay,
  deleteEntry,
  deleteExercise,
  deleteGear,
  gearList,
  isKind,
  isPart,
  parseAssistantBody,
  parseDetail,
  readSetInputs,
  recordEntry,
  replaceEntry,
  setExerciseFavorite,
  taipeiToday,
  updateExercise,
  updateGear,
  type AssistantExercise,
  type AssistantLog,
  type Board,
  type BodyPart,
  type Catalog,
  type Exercise,
  type ExerciseHistory,
  type GearItem,
  type HistoryView,
  type Intensity,
  type LiftDay,
  type LiftEntry,
  type LiftFile,
  type LiftResult,
  type LiftSet,
  type SetInput,
  type WeightUnit,
} from "./lift"
import { dbTransaction, mutateStore, type StoreQuery } from "./store"

type GearRow = { id: string; kg: number; position: number }
type ExerciseRow = {
  id: string
  name: string
  part: string
  kind: string
  favorite: boolean | null
  position: number
  created_at: unknown
}
type DayRow = { id: string; day: string; created_at: unknown }
type EntryRow = { id: string; day_id: string; exercise_id: string; position: number }
type SetRow = {
  id: string
  entry_id: string
  position: number
  strength: string | null
  unit: string | null
  reps: number | null
  reps_unit: string | null
  detail: unknown
}

function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString()
  const d = new Date(String(value))
  return Number.isNaN(d.getTime()) ? new Date(0).toISOString() : d.toISOString()
}

function numOrNull(value: unknown): number | null {
  if (value == null || value === "") return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

async function loadDb(query: StoreQuery): Promise<LiftFile> {
  const bars = await query<GearRow>(`SELECT id, kg, position FROM glyco_lift_bars ORDER BY position, id`)
  const plates = await query<GearRow>(`SELECT id, kg, position FROM glyco_lift_plates ORDER BY position, id`)
  const exercises = await query<ExerciseRow>(
    `SELECT id, name, part, kind, favorite, position, created_at FROM glyco_lift_exercises ORDER BY position, id`,
  )
  const days = await query<DayRow>(`SELECT id, day, created_at FROM glyco_lift_days ORDER BY day, id`)
  const entries = await query<EntryRow>(
    `SELECT id, day_id, exercise_id, position FROM glyco_lift_entries ORDER BY position, id`,
  )
  const sets = await query<SetRow>(
    `SELECT id, entry_id, position, strength, unit, reps, reps_unit, detail FROM glyco_lift_sets ORDER BY position, id`,
  )
  return {
    seeded: true,
    bars: bars.map(gearFrom),
    plates: plates.map(gearFrom),
    exercises: exercises.map(exerciseFrom),
    days: days.map(dayFrom),
    entries: entries.map(entryFrom),
    sets: sets.map(setFrom),
  }
}

function gearFrom(row: GearRow): GearItem {
  return { id: String(row.id), kg: Number(row.kg), position: Number(row.position) }
}

function exerciseFrom(row: ExerciseRow): Exercise {
  return {
    id: String(row.id),
    name: String(row.name),
    part: isPart(row.part) ? row.part : "full",
    kind: isKind(row.kind) ? row.kind : "other",
    favorite: row.favorite === true,
    position: Number(row.position),
    createdAt: iso(row.created_at),
  }
}

function dayFrom(row: DayRow): LiftDay {
  return { id: String(row.id), day: String(row.day), createdAt: iso(row.created_at) }
}

function entryFrom(row: EntryRow): LiftEntry {
  return {
    id: String(row.id),
    dayId: String(row.day_id),
    exerciseId: String(row.exercise_id),
    position: Number(row.position),
  }
}

function unitOf(value: string | null): WeightUnit | null {
  if (value === "lbs" || value === "kg") return value
  return null
}

function setFrom(row: SetRow): LiftSet {
  const reps = numOrNull(row.reps)
  return {
    id: String(row.id),
    entryId: String(row.entry_id),
    position: Number(row.position),
    strength: row.strength == null ? "" : String(row.strength),
    unit: unitOf(row.unit),
    reps: reps == null ? null : Math.round(reps),
    repsUnit: asRepsUnit(row.reps_unit),
    detail: parseDetail(row.detail),
  }
}

type Stmt = { text: string; params: unknown[] }

function syncGear(table: string, before: GearItem[], after: GearItem[]): Stmt[] {
  const stmts: Stmt[] = []
  const afterIds = new Set(after.map((item) => item.id))
  const beforeMap = new Map(before.map((item) => [item.id, item]))
  for (const item of before) {
    if (!afterIds.has(item.id)) stmts.push({ text: `DELETE FROM ${table} WHERE id = $1`, params: [item.id] })
  }
  for (const item of after) {
    const prev = beforeMap.get(item.id)
    if (!prev) {
      stmts.push({
        text: `INSERT INTO ${table} (id, kg, position) VALUES ($1, $2, $3)`,
        params: [item.id, item.kg, item.position],
      })
    } else if (prev.kg !== item.kg || prev.position !== item.position) {
      stmts.push({
        text: `UPDATE ${table} SET kg = $2, position = $3 WHERE id = $1`,
        params: [item.id, item.kg, item.position],
      })
    }
  }
  return stmts
}

function missing(table: string, beforeIds: string[], afterIds: Set<string>): Stmt[] {
  return beforeIds
    .filter((id) => !afterIds.has(id))
    .map((id) => ({ text: `DELETE FROM ${table} WHERE id = $1`, params: [id] }))
}

function sameDetail(a: LiftSet["detail"], b: LiftSet["detail"]): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function statements(before: LiftFile, after: LiftFile): Stmt[] {
  const stmts: Stmt[] = []
  stmts.push(
    ...missing(
      "glyco_lift_sets",
      before.sets.map((set) => set.id),
      new Set(after.sets.map((set) => set.id)),
    ),
  )
  stmts.push(
    ...missing(
      "glyco_lift_entries",
      before.entries.map((entry) => entry.id),
      new Set(after.entries.map((entry) => entry.id)),
    ),
  )
  const dayDeletes = missing(
    "glyco_lift_days",
    before.days.map((day) => day.id),
    new Set(after.days.map((day) => day.id)),
  )
  stmts.push(
    ...missing(
      "glyco_lift_exercises",
      before.exercises.map((exercise) => exercise.id),
      new Set(after.exercises.map((exercise) => exercise.id)),
    ),
  )
  stmts.push(...syncGear("glyco_lift_bars", before.bars, after.bars))
  stmts.push(...syncGear("glyco_lift_plates", before.plates, after.plates))

  const exercisesBefore = new Map(before.exercises.map((exercise) => [exercise.id, exercise]))
  for (const exercise of after.exercises) {
    const prev = exercisesBefore.get(exercise.id)
    if (!prev) {
      stmts.push({
        text: `INSERT INTO glyco_lift_exercises (id, name, part, kind, position, created_at, favorite)
          VALUES ($1, $2, $3, $4, $5, $6::timestamptz, $7)`,
        params: [exercise.id, exercise.name, exercise.part, exercise.kind, exercise.position, exercise.createdAt, exercise.favorite],
      })
    } else if (
      prev.name !== exercise.name ||
      prev.part !== exercise.part ||
      prev.kind !== exercise.kind ||
      prev.position !== exercise.position ||
      prev.favorite !== exercise.favorite
    ) {
      stmts.push({
        text: `UPDATE glyco_lift_exercises SET name = $2, part = $3, kind = $4, position = $5, favorite = $6 WHERE id = $1`,
        params: [exercise.id, exercise.name, exercise.part, exercise.kind, exercise.position, exercise.favorite],
      })
    }
  }
  const daysBefore = new Map(before.days.map((day) => [day.id, day]))
  for (const day of after.days) {
    if (!daysBefore.has(day.id)) {
      stmts.push({
        text: `INSERT INTO glyco_lift_days (id, day, created_at) VALUES ($1, $2, $3::timestamptz)`,
        params: [day.id, day.day, day.createdAt],
      })
    }
  }
  const entriesBefore = new Map(before.entries.map((entry) => [entry.id, entry]))
  for (const entry of after.entries) {
    const prev = entriesBefore.get(entry.id)
    if (!prev) {
      stmts.push({
        text: `INSERT INTO glyco_lift_entries (id, day_id, exercise_id, position) VALUES ($1, $2, $3, $4)`,
        params: [entry.id, entry.dayId, entry.exerciseId, entry.position],
      })
    } else if (prev.position !== entry.position || prev.dayId !== entry.dayId) {
      stmts.push({
        text: `UPDATE glyco_lift_entries SET day_id = $2, position = $3 WHERE id = $1`,
        params: [entry.id, entry.dayId, entry.position],
      })
    }
  }
  stmts.push(...dayDeletes)
  const setsBefore = new Map(before.sets.map((set) => [set.id, set]))
  for (const set of after.sets) {
    const prev = setsBefore.get(set.id)
    const params = [
      set.id,
      set.entryId,
      set.position,
      set.strength,
      set.unit,
      set.reps,
      set.detail ? JSON.stringify(set.detail) : null,
      asRepsUnit(set.repsUnit),
    ]
    if (!prev) {
      stmts.push({
        text: `INSERT INTO glyco_lift_sets (id, entry_id, position, strength, unit, reps, detail, reps_unit)
          VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
        params,
      })
    } else if (
      prev.position !== set.position ||
      prev.strength !== set.strength ||
      prev.unit !== set.unit ||
      prev.reps !== set.reps ||
      prev.repsUnit !== set.repsUnit ||
      !sameDetail(prev.detail, set.detail)
    ) {
      stmts.push({
        text: `UPDATE glyco_lift_sets
          SET entry_id = $2, position = $3, strength = $4, unit = $5, reps = $6, detail = $7::jsonb, reps_unit = $8
          WHERE id = $1`,
        params,
      })
    }
  }
  return stmts
}

async function loadFrom(ctx: { db: boolean; data: { lifts?: LiftFile } | null; query: StoreQuery }): Promise<LiftFile> {
  if (!ctx.db) {
    if (!ctx.data?.lifts) throw new Error("lifts missing")
    return ctx.data.lifts
  }
  return loadDb(ctx.query)
}

async function edit<T>(
  change: (data: LiftFile) => LiftResult<LiftFile>,
  present: (data: LiftFile) => T,
): Promise<LiftResult<T>> {
  return mutateStore(async (ctx) => {
    const before = await loadFrom(ctx)
    const result = change(before)
    if (!result.ok) return result
    if (ctx.db) await dbTransaction(statements(before, result.data))
    else if (ctx.data) {
      ctx.data.lifts = result.data
      await ctx.writeFile()
    }
    return { ok: true, data: present(result.data) }
  })
}

function newId(): string {
  return randomUUID()
}

export async function getGear(): Promise<{ bars: { id: string; kg: number }[]; plates: { id: string; kg: number }[] }> {
  return mutateStore(async (ctx) => {
    const data = await loadFrom(ctx)
    return { bars: gearList(data.bars), plates: gearList(data.plates) }
  })
}

export async function changeGear(
  kind: "bars" | "plates",
  action: "add" | "update" | "delete",
  kg: number,
  id?: string,
): Promise<LiftResult<{ bars: { id: string; kg: number }[]; plates: { id: string; kg: number }[] }>> {
  return edit(
    (data) => {
      if (action === "add") return addGear(data, kind, kg, newId)
      if (!id) return { ok: false, detail: "找不到這個重量" }
      if (action === "update") return updateGear(data, kind, id, kg)
      return deleteGear(data, kind, id)
    },
    (data) => ({ bars: gearList(data.bars), plates: gearList(data.plates) }),
  )
}

export async function getCatalog(): Promise<Catalog> {
  return mutateStore(async (ctx) => catalogOf(await loadFrom(ctx)))
}

export async function getBoard(day?: string): Promise<LiftResult<Board>> {
  const now = new Date()
  const selected = day ?? taipeiToday(now)
  const problem = checkDay(selected, now)
  if (problem) return { ok: false, detail: problem }
  return mutateStore(async (ctx) => ({ ok: true, data: buildBoard(await loadFrom(ctx), now, selected) }))
}

export async function getHistory(): Promise<HistoryView> {
  return mutateStore(async (ctx) => buildHistory(await loadFrom(ctx)))
}

export async function getExerciseHistory(id: string): Promise<ExerciseHistory | null> {
  return mutateStore(async (ctx) => buildExerciseHistory(await loadFrom(ctx), id))
}

export async function createExercise(
  name: string,
  part: BodyPart,
  kind: Intensity,
): Promise<LiftResult<{ catalog: Catalog; id: string }>> {
  let createdId = ""
  return edit(
    (data) => {
      const before = new Set(data.exercises.map((exercise) => exercise.id))
      const result = addExercise(data, name, part, kind, new Date(), newId)
      if (result.ok) createdId = result.data.exercises.find((exercise) => !before.has(exercise.id))?.id ?? ""
      return result
    },
    (data) => ({ catalog: catalogOf(data), id: createdId }),
  )
}

export async function saveExercise(
  id: string,
  name: string,
  part: BodyPart,
  kind: Intensity,
): Promise<LiftResult<Catalog>> {
  return edit((data) => updateExercise(data, id, name, part, kind), catalogOf)
}

export async function removeExercise(id: string): Promise<LiftResult<Catalog>> {
  return edit((data) => deleteExercise(data, id), catalogOf)
}

export async function createEntry(exerciseId: string, sets: unknown, day?: string): Promise<LiftResult<Board>> {
  const now = new Date()
  const target = day ?? taipeiToday(now)
  const problem = checkDay(target, now)
  if (problem) return { ok: false, detail: problem }
  return edit((data) => {
    const exercise = data.exercises.find((item) => item.id === exerciseId)
    if (!exercise) return { ok: false, detail: "找不到這個動作" }
    const parsed = readSetInputs(sets, exercise.kind)
    if (!parsed.ok) return parsed
    return recordEntry(data, exerciseId, parsed.data, target, now, newId)
  }, (data) => buildBoard(data, now, target))
}

export async function saveFavorite(id: string, favorite: boolean): Promise<LiftResult<{ id: string; favorite: boolean }>> {
  return edit((data) => setExerciseFavorite(data, id, favorite), () => ({ id, favorite }))
}

export async function saveEntry(entryId: string, sets: unknown, day?: string, moveDay?: string): Promise<LiftResult<Board>> {
  const now = new Date()
  const target = day ?? taipeiToday(now)
  const problem = checkDay(target, now)
  if (problem) return { ok: false, detail: problem }
  if (moveDay != null && moveDay !== target) {
    const moved = checkDay(moveDay, now)
    if (moved) return { ok: false, detail: moved }
  }
  return edit((data) => {
    const entry = data.entries.find((item) => item.id === entryId)
    if (!entry) return { ok: false, detail: "找不到這筆紀錄" }
    const exercise = data.exercises.find((item) => item.id === entry.exerciseId)
    if (!exercise) return { ok: false, detail: "找不到這個動作" }
    const parsed = readSetInputs(sets, exercise.kind)
    if (!parsed.ok) return parsed
    return replaceEntry(data, entryId, parsed.data, newId, moveDay ? { day: moveDay, now } : undefined)
  }, (data) => buildBoard(data, now, target))
}

export async function removeDay(day: string): Promise<LiftResult<{ ok: true }>> {
  const problem = checkDay(day, new Date())
  if (problem) return { ok: false, detail: problem }
  return edit((data) => deleteDay(data, day), () => ({ ok: true }))
}

export async function removeEntry(entryId: string, day?: string): Promise<LiftResult<Board>> {
  const now = new Date()
  const target = day ?? taipeiToday(now)
  const problem = checkDay(target, now)
  if (problem) return { ok: false, detail: problem }
  return edit((data) => deleteEntry(data, entryId), (data) => buildBoard(data, now, target))
}

export async function importAssistantLog(body: unknown): Promise<LiftResult<{ ids: string[] }>> {
  const now = new Date()
  const parsed = parseAssistantBody(body, now)
  if (!parsed.ok) return parsed
  let ids: string[] = []
  return edit(
    (data) => {
      const applied = applyAssistantEntries(data, parsed.data, now, newId)
      if (!applied.ok) return applied
      ids = applied.data.ids
      return { ok: true, data: applied.data.file }
    },
    () => ({ ids }),
  )
}

export async function readAssistantLog(from: string, to: string): Promise<LiftResult<AssistantLog>> {
  const problem = checkRange(from, to)
  if (problem) return { ok: false, detail: problem }
  return mutateStore(async (ctx) => ({ ok: true, data: buildAssistantLog(await loadFrom(ctx), from, to) }))
}

export async function listAssistantExercises(): Promise<AssistantExercise[]> {
  return mutateStore(async (ctx) => assistantExercises(await loadFrom(ctx)))
}

export async function deleteAssistantEntry(id: string): Promise<LiftResult<{ ok: true }>> {
  return edit((data) => deleteEntry(data, id), () => ({ ok: true }))
}

export type { SetInput }
