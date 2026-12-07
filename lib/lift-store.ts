import { randomUUID } from "crypto"
import {
  addBlock,
  addGear,
  addSet,
  buildDayView,
  buildHistory,
  buildMoveHistory,
  checkDay,
  deleteBlock,
  deleteGear,
  deleteSet,
  gearList,
  parseDetail,
  updateGear,
  updateSet,
  type DayView,
  type GearItem,
  type HistoryDay,
  type LiftBlock,
  type LiftDay,
  type LiftFile,
  type LiftMove,
  type LiftResult,
  type LiftSet,
  type MoveHistory,
  type SetInput,
} from "./lift"
import { dbTransaction, mutateStore, type StoreQuery } from "./store"

type GearRow = { id: string; kg: number; position: number }
type MoveRow = { id: string; name: string; created_at: unknown }
type DayRow = { id: string; day: string; created_at: unknown }
type BlockRow = { id: string; day_id: string; move_id: string; position: number }
type SetRow = {
  id: string
  block_id: string
  position: number
  weight_text: string | null
  weight_kg: number | null
  reps: number | null
  note: string | null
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
  const moves = await query<MoveRow>(`SELECT id, name, created_at FROM glyco_lift_moves ORDER BY created_at, id`)
  const days = await query<DayRow>(`SELECT id, day, created_at FROM glyco_lift_days ORDER BY day, id`)
  const blocks = await query<BlockRow>(
    `SELECT id, day_id, move_id, position FROM glyco_lift_blocks ORDER BY position, id`,
  )
  const sets = await query<SetRow>(
    `SELECT id, block_id, position, weight_text, weight_kg, reps, note, detail
     FROM glyco_lift_sets ORDER BY position, id`,
  )
  return {
    gearSeeded: true,
    bars: bars.map(gearFrom),
    plates: plates.map(gearFrom),
    moves: moves.map(moveFrom),
    days: days.map(dayFrom),
    blocks: blocks.map(blockFrom),
    sets: sets.map(setFrom),
  }
}

function gearFrom(row: GearRow): GearItem {
  return { id: String(row.id), kg: Number(row.kg), position: Number(row.position) }
}

function moveFrom(row: MoveRow): LiftMove {
  return { id: String(row.id), name: String(row.name), createdAt: iso(row.created_at) }
}

function dayFrom(row: DayRow): LiftDay {
  return { id: String(row.id), day: String(row.day), createdAt: iso(row.created_at) }
}

function blockFrom(row: BlockRow): LiftBlock {
  return {
    id: String(row.id),
    dayId: String(row.day_id),
    moveId: String(row.move_id),
    position: Number(row.position),
  }
}

function setFrom(row: SetRow): LiftSet {
  const reps = numOrNull(row.reps)
  return {
    id: String(row.id),
    blockId: String(row.block_id),
    position: Number(row.position),
    weightText: row.weight_text == null ? "" : String(row.weight_text),
    weightKg: numOrNull(row.weight_kg),
    reps: reps == null ? null : Math.round(reps),
    note: row.note == null || row.note === "" ? null : String(row.note),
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

function sameDetail(a: LiftSet["detail"], b: LiftSet["detail"]): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

function statements(before: LiftFile, after: LiftFile): Stmt[] {
  const stmts: Stmt[] = []
  const pushMissing = (table: string, beforeIds: string[], afterIds: Set<string>) => {
    for (const id of beforeIds) {
      if (!afterIds.has(id)) stmts.push({ text: `DELETE FROM ${table} WHERE id = $1`, params: [id] })
    }
  }
  pushMissing(
    "glyco_lift_sets",
    before.sets.map((set) => set.id),
    new Set(after.sets.map((set) => set.id)),
  )
  pushMissing(
    "glyco_lift_blocks",
    before.blocks.map((block) => block.id),
    new Set(after.blocks.map((block) => block.id)),
  )
  stmts.push(...syncGear("glyco_lift_bars", before.bars, after.bars))
  stmts.push(...syncGear("glyco_lift_plates", before.plates, after.plates))

  const movesBefore = new Map(before.moves.map((move) => [move.id, move]))
  for (const move of after.moves) {
    const prev = movesBefore.get(move.id)
    if (!prev) {
      stmts.push({
        text: `INSERT INTO glyco_lift_moves (id, name, created_at) VALUES ($1, $2, $3::timestamptz)`,
        params: [move.id, move.name, move.createdAt],
      })
    } else if (prev.name !== move.name) {
      stmts.push({ text: `UPDATE glyco_lift_moves SET name = $2 WHERE id = $1`, params: [move.id, move.name] })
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
  const blocksBefore = new Map(before.blocks.map((block) => [block.id, block]))
  for (const block of after.blocks) {
    const prev = blocksBefore.get(block.id)
    if (!prev) {
      stmts.push({
        text: `INSERT INTO glyco_lift_blocks (id, day_id, move_id, position) VALUES ($1, $2, $3, $4)`,
        params: [block.id, block.dayId, block.moveId, block.position],
      })
    } else if (prev.position !== block.position) {
      stmts.push({
        text: `UPDATE glyco_lift_blocks SET position = $2 WHERE id = $1`,
        params: [block.id, block.position],
      })
    }
  }
  const setsBefore = new Map(before.sets.map((set) => [set.id, set]))
  for (const set of after.sets) {
    const prev = setsBefore.get(set.id)
    const params = [
      set.id,
      set.blockId,
      set.position,
      set.weightText,
      set.weightKg,
      set.reps,
      set.note,
      set.detail ? JSON.stringify(set.detail) : null,
    ]
    if (!prev) {
      stmts.push({
        text: `INSERT INTO glyco_lift_sets (
          id, block_id, position, weight_text, weight_kg, reps, note, detail
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
        params,
      })
    } else if (
      prev.position !== set.position ||
      prev.weightText !== set.weightText ||
      prev.weightKg !== set.weightKg ||
      prev.reps !== set.reps ||
      prev.note !== set.note ||
      !sameDetail(prev.detail, set.detail)
    ) {
      stmts.push({
        text: `UPDATE glyco_lift_sets SET
          block_id = $2, position = $3, weight_text = $4, weight_kg = $5, reps = $6, note = $7, detail = $8::jsonb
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

async function edit(change: (data: LiftFile) => LiftResult<LiftFile>): Promise<LiftResult<LiftFile>> {
  return mutateStore(async (ctx) => {
    const before = await loadFrom(ctx)
    const result = change(before)
    if (!result.ok) return result
    if (ctx.db) await dbTransaction(statements(before, result.data))
    else if (ctx.data) {
      ctx.data.lifts = result.data
      await ctx.writeFile()
    }
    return result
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
  const result = await edit((data) => {
    if (action === "add") return addGear(data, kind, kg, newId)
    if (!id) return { ok: false, detail: "找不到這個重量" }
    if (action === "update") return updateGear(data, kind, id, kg)
    return deleteGear(data, kind, id)
  })
  if (!result.ok) return result
  return { ok: true, data: { bars: gearList(result.data.bars), plates: gearList(result.data.plates) } }
}

export async function getTrainingDay(day: string): Promise<LiftResult<DayView>> {
  const problem = checkDay(day)
  if (problem) return { ok: false, detail: problem }
  return mutateStore(async (ctx) => {
    const data = await loadFrom(ctx)
    return { ok: true, data: buildDayView(data, day) }
  })
}

export async function getTrainingHistory(): Promise<{ days: HistoryDay[]; moves: { id: string; name: string }[] }> {
  return mutateStore(async (ctx) => {
    const data = await loadFrom(ctx)
    return {
      days: buildHistory(data),
      moves: [...data.moves]
        .sort((a, b) => a.name.localeCompare(b.name, "zh-Hant"))
        .map((move) => ({ id: move.id, name: move.name })),
    }
  })
}

export async function getMoveHistory(moveId: string): Promise<MoveHistory | null> {
  return mutateStore(async (ctx) => {
    const data = await loadFrom(ctx)
    return buildMoveHistory(data, moveId)
  })
}

export async function createTrainingBlock(day: string, name: string): Promise<LiftResult<DayView>> {
  const result = await edit((data) => addBlock(data, day, name, new Date(), newId))
  if (!result.ok) return result
  return { ok: true, data: buildDayView(result.data, day) }
}

export async function removeTrainingBlock(blockId: string, day: string): Promise<LiftResult<DayView>> {
  const result = await edit((data) => deleteBlock(data, blockId))
  if (!result.ok) return result
  return { ok: true, data: buildDayView(result.data, day) }
}

export async function createTrainingSet(blockId: string, day: string): Promise<LiftResult<DayView>> {
  const result = await edit((data) => addSet(data, blockId, newId))
  if (!result.ok) return result
  return { ok: true, data: buildDayView(result.data, day) }
}

export async function saveTrainingSet(setId: string, day: string, input: SetInput): Promise<LiftResult<DayView>> {
  const result = await edit((data) => updateSet(data, setId, input))
  if (!result.ok) return result
  return { ok: true, data: buildDayView(result.data, day) }
}

export async function removeTrainingSet(setId: string, day: string): Promise<LiftResult<DayView>> {
  const result = await edit((data) => deleteSet(data, setId))
  if (!result.ok) return result
  return { ok: true, data: buildDayView(result.data, day) }
}

export function readSetInput(body: unknown): LiftResult<SetInput> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, detail: "請給 JSON 物件" }
  const o = body as Record<string, unknown>
  if (typeof o.weightText !== "string") return { ok: false, detail: "重量要是文字" }
  let reps: number | null = null
  if (o.reps != null) {
    if (typeof o.reps !== "number" || !Number.isInteger(o.reps)) return { ok: false, detail: "次數要是整數" }
    reps = o.reps
  }
  let note: string | null = null
  if (o.note != null) {
    if (typeof o.note !== "string") return { ok: false, detail: "備註要是文字" }
    note = o.note.trim() || null
  }
  let detail = null
  if (o.detail != null) {
    detail = parseDetail(o.detail)
    if (!detail) return { ok: false, detail: "詳細記錄的格式不對" }
  }
  return { ok: true, data: { weightText: o.weightText, reps, note, detail } }
}
