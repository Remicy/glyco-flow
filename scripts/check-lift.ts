import {
  DEFAULT_EXERCISES,
  LBS_TO_KG,
  addExercise,
  buildBoard,
  buildExerciseHistory,
  buildHistory,
  defaultLiftFile,
  deleteExercise,
  detailFormula,
  detailTotal,
  normalizeLiftFile,
  parseAmount,
  readSetInputs,
  recordEntry,
  setVolumeKg,
  type LiftFile,
} from "../lib/lift"

function assert(cond: boolean, label: string) {
  if (!cond) throw new Error(label)
}

function near(actual: number, expected: number, label: string) {
  if (Math.abs(actual - expected) > 1e-6) throw new Error(`${label}: expected ${expected}, got ${actual}`)
}

const formula = { barKg: 20, rows: [{ kg: 10, count: 2 }, { kg: 2.3, count: 1 }] }
assert(detailFormula(formula) === "20 + (10×2 + 2.3×1)×2 = 64.6 kg", "bar and plate formula")
near(detailTotal(formula), 64.6, "64.6 kg total")
assert(parseAmount("64.6") === 64.6, "plain number")
assert(parseAmount("5號") === null, "rack text is not a weight")
assert(parseAmount("11.3+4.5") === null, "sums stay text")
near(setVolumeKg({ strength: "100", unit: "lbs", reps: 10 }, "weight"), 100 * LBS_TO_KG * 10, "pounds convert")
assert(setVolumeKg({ strength: "5號", unit: "kg", reps: 8 }, "weight") === 0, "unparseable weight is skipped")
assert(setVolumeKg({ strength: "20", unit: "kg", reps: 8 }, "other") === 0, "other type is not volume")

let seq = 0
const id = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`
const at = (day: string) => new Date(`${day}T04:00:00.000Z`)

const fresh = defaultLiftFile(id)
assert(fresh.exercises.length === DEFAULT_EXERCISES.length, "seeded exercise count")
assert(fresh.exercises[0]?.name === "彈力帶輔助引體" && fresh.exercises[0].kind === "other", "first default")
assert(fresh.exercises.find((item) => item.name === "深蹲")?.kind === "weight", "squat is weight")
assert(fresh.exercises.find((item) => item.name === "爬梯機")?.part === "full", "climber is full body")
assert(fresh.bars.map((item) => item.kg).join() === "7,15,20", "default bars")

const replaced = normalizeLiftFile({ gearSeeded: true, moves: [{ name: "舊" }] }, id)
assert(replaced.changed && replaced.file.exercises.length === DEFAULT_EXERCISES.length, "old draft file is replaced")
const kept = normalizeLiftFile({ ...fresh, exercises: [], seeded: true }, id)
assert(!kept.changed && kept.file.exercises.length === 0, "deleting every exercise does not reseed")

let data: LiftFile = { ...fresh, exercises: [], days: [], entries: [], sets: [], seeded: true }
const added = addExercise(data, "深蹲", "lower", "weight", at("2026-12-01"), id)
if (!added.ok) throw new Error(added.detail)
const other = addExercise(added.data, "爬梯機", "full", "other", at("2026-12-01"), id)
if (!other.ok) throw new Error(other.detail)
data = other.data
const squat = data.exercises.find((item) => item.name === "深蹲")
const climber = data.exercises.find((item) => item.name === "爬梯機")
if (!squat || !climber) throw new Error("missing exercises")

const text = readSetInputs([{ strength: "5號", unit: "kg", reps: 8, detail: null }], "weight")
if (!text.ok) throw new Error(text.detail)
assert(text.data[0].strength === "5號", "free text strength is stored")

function log(day: string, exerciseId: string, sets: { strength: string; unit: "kg" | "lbs" | null; reps: number | null; detail: typeof formula | null }[]) {
  const saved = recordEntry(data, exerciseId, sets, at(day), id)
  if (!saved.ok) throw new Error(saved.detail)
  data = saved.data
}

log("2026-11-09", squat.id, [{ strength: "40", unit: "kg", reps: 5, detail: null }])
log("2026-11-10", squat.id, [{ strength: "100", unit: "lbs", reps: 10, detail: null }])
log("2026-12-01", squat.id, [{ strength: "5號", unit: "kg", reps: 8, detail: null }])
log("2026-12-06", squat.id, [
  { strength: "60", unit: "kg", reps: 5, detail: null },
  { strength: "64.6", unit: "kg", reps: 8, detail: formula },
])
log("2026-12-06", climber.id, [{ strength: "無", unit: null, reps: 12, detail: null }])

const beforeToday = buildBoard(data, at("2026-12-07"))
assert(beforeToday.log?.mode === "recent" && beforeToday.log.day === "2026-12-06", "empty today shows the latest past day")
assert(beforeToday.log.entries.length === 2, "that day shows every exercise")
const prefill = beforeToday.previous[squat.id]
assert(prefill?.length === 2 && prefill[0].strength === "60" && prefill[1].strength === "64.6", "prefill copies every set")
assert(prefill[1].detail?.barKg === 20 && prefill[1].reps === 8, "prefill keeps the plate detail")

log("2026-12-07", squat.id, [{ strength: "70", unit: "kg", reps: 3, detail: null }])
const today = buildBoard(data, at("2026-12-07"))
assert(today.log?.mode === "today" && today.log.entries.length === 1 && today.log.entries[0].sets[0].strength === "70", "today hides older days")

const history = buildHistory(data, at("2026-12-07"))
assert(history.stats.week.days === 3, "7 days include today, Dec 6 and Dec 1")
assert(history.stats.month.days === 4, "28 days also include Nov 10")
near(history.stats.week.volumeKg, 60 * 5 + 64.6 * 8 + 70 * 3, "week volume skips 5號 and the other type")
near(history.stats.month.volumeKg, history.stats.week.volumeKg + 100 * LBS_TO_KG * 10, "month adds converted pounds")
assert(history.stats.week.sets.lower === 4 && history.stats.week.sets.full === 1 && history.stats.week.sets.upper === 0, "set counts follow body part")
assert(history.days[0]?.label === "今天" && history.days[0].count === 1, "training days are newest first")
const squatCard = history.exercises.find((item) => item.id === squat.id)
const climberCard = history.exercises.find((item) => item.id === climber.id)
assert(squatCard?.lastDay === "2026-12-07" && squatCard.lastStrength === "70 kg", "last strength uses the latest set")
assert(climberCard && squatCard && history.exercises.indexOf(squatCard) < history.exercises.indexOf(climberCard), "newer training sorts first")

const unused = addExercise(data, "還沒練", "upper", "other", at("2026-12-07"), id)
if (!unused.ok) throw new Error(unused.detail)
const sorted = buildHistory(unused.data, at("2026-12-07"))
assert(sorted.exercises.at(-1)?.name === "還沒練", "never-done exercises sort last")

for (let n = 0; n < 21; n += 1) {
  const day = `2026-10-${String(n + 1).padStart(2, "0")}`
  log(day, squat.id, [{ strength: "50", unit: "kg", reps: 2, detail: null }])
}
const chart = buildExerciseHistory(data, squat.id, at("2026-12-07"))
if (!chart) throw new Error("missing chart")
assert(chart.series.length === 20, "volume chart keeps the latest 20 sessions")
assert(chart.series[0]?.day === "2026-10-07" && chart.series[0].value === 100, "the chart drops the oldest sessions")
assert(chart.series.at(-1)?.day === "2026-12-07" && chart.series.at(-1)?.value === 210, "latest session volume is weight times reps")
const skipped = chart.series.find((point) => point.day === "2026-12-01")
assert(skipped?.value === 0, "an unparseable session still has a point at zero")
const pounds = chart.series.find((point) => point.day === "2026-11-10")
if (!pounds) throw new Error("missing pounds session")
near(pounds.value, 100 * LBS_TO_KG * 10, "session volume converts pounds")
const dec6 = chart.sessions.find((session) => session.day === "2026-12-06")
assert(dec6?.lines.length === 2, "one day stays one session")
const otherHistory = buildExerciseHistory(data, climber.id, at("2026-12-07"))
assert(otherHistory?.series.length === 0 && otherHistory.sessions.length === 1, "other type has a list and no chart")

const removed = deleteExercise(data, climber.id)
if (!removed.ok) throw new Error(removed.detail)
assert(!buildHistory(removed.data, at("2026-12-07")).days.some((day) => day.exercises.some((item) => item.name === "爬梯機")), "deleting an exercise drops its records")

console.log("lift checks passed")
