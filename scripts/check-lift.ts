import {
  addBlock,
  addSet,
  buildMoveHistory,
  detailFormula,
  detailTotal,
  parseWeightKg,
  sessionBest,
  updateSet,
  type LiftFile,
} from "../lib/lift"

function assert(cond: boolean, label: string) {
  if (!cond) throw new Error(label)
}

function near(actual: number, expected: number, label: string) {
  if (Math.abs(actual - expected) > 1e-9) throw new Error(`${label}: expected ${expected}, got ${actual}`)
}

const formula = { barKg: 20, rows: [{ kg: 10, count: 2 }, { kg: 2.3, count: 1 }] }
assert(detailFormula(formula) === "20 + (10×2 + 2.3×1)×2 = 64.6 kg", "bar and plate formula")
near(detailTotal(formula), 64.6, "64.6 kg total")
assert(detailFormula({ barKg: 20, rows: [] }) === "20 kg", "bar only")
assert(parseWeightKg("64.6") === 64.6, "plain number")
assert(parseWeightKg("5號") === null, "rack text is not a weight")
assert(parseWeightKg("") === null, "empty weight")
assert(parseWeightKg("11.3+4.5") === null, "sums stay text")

const empty: LiftFile = {
  gearSeeded: true,
  bars: [],
  plates: [],
  moves: [],
  days: [],
  blocks: [],
  sets: [],
}
let seq = 0
const id = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`
const now = new Date("2026-12-07T04:00:00.000Z")
const first = addBlock(empty, "2026-12-06", "引體向上", now, id)
if (!first.ok) throw new Error(first.detail)
const setId = first.data.sets[0]?.id
if (!setId) throw new Error("missing set")
const noted = updateSet(first.data, setId, { weightText: "5號", reps: 8, note: "上斜", detail: null })
if (!noted.ok) throw new Error(noted.detail)
assert(sessionBest(noted.data.sets)?.unit === "reps", "text weight charts reps")
assert(sessionBest(noted.data.sets)?.value === 8, "best reps")
const again = addBlock(noted.data, "2026-12-07", "引體向上", now, id)
if (!again.ok) throw new Error(again.detail)
const secondDay = again.data.days.find((day) => day.day === "2026-12-07")
const secondBlock = again.data.blocks.find((block) => block.dayId === secondDay?.id)
const copied = again.data.sets.filter((set) => set.blockId === secondBlock?.id)
assert(copied.length === 1 && copied[0].weightText === "5號" && copied[0].reps === 8 && copied[0].note === "上斜", "new day prefills the last sets")
const history = buildMoveHistory(again.data, again.data.moves[0].id, now)
assert(history?.unit === "reps", "bodyweight history uses reps")
assert(history?.series.length === 2 && history.series.every((point) => point.value === 8), "both days chart 8 reps")

const loaded = updateSet(again.data, copied[0].id, { weightText: "64.6", reps: 5, note: null, detail: formula })
if (!loaded.ok) throw new Error(loaded.detail)
const mixed = buildMoveHistory(loaded.data, loaded.data.moves[0].id, now)
assert(mixed?.unit === "kg", "a numeric field switches the chart to kilograms")
assert(mixed?.series.length === 1 && mixed.series[0].value === 64.6, "text days drop off the kilogram line")

const extra = addSet(loaded.data, copied[0].blockId, id)
if (!extra.ok) throw new Error(extra.detail)
const prefilled = extra.data.sets.find((set) => set.blockId === copied[0].blockId && set.id !== copied[0].id)
assert(prefilled?.weightText === "64.6" && prefilled.detail?.barKg === 20, "new set copies the detail")

console.log("lift checks passed")
