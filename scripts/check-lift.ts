import {
  DEFAULT_EXERCISES,
  LBS_TO_KG,
  addExercise,
  applyAssistantEntries,
  buildBoard,
  buildExerciseHistory,
  buildHistory,
  defaultLiftFile,
  deleteDay,
  deleteExercise,
  asRepsUnit,
  detailFormula,
  detailTotal,
  formatDetailLoad,
  formatLastStrength,
  formatSetLine,
  pickPreviousSets,
  normalizeLiftFile,
  parseAmount,
  readSetInputs,
  recordEntry,
  replaceEntry,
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
assert(setVolumeKg({ strength: "16", unit: "kg", reps: 20, repsUnit: "秒" }, "weight") === 0, "seconds are left out of volume")
near(setVolumeKg({ strength: "16", unit: "kg", reps: 20, repsUnit: "下" }, "weight"), 320, "rep sets still count")
near(detailTotal({ barKg: 0, rows: [{ kg: 16, count: 1 }] }), 32, "custom plate is doubled")
assert(
  formatDetailLoad({ barKg: 20, rows: [{ kg: 2.3, count: 1 }, { kg: 1.1, count: 2 }] }) ===
    "20 kg 空槓 + ( 2.3 kg + 1.1 kg + 1.1 kg ) x 2",
  "bar and plates expand in entered order",
)
assert(formatDetailLoad({ barKg: 0, rows: [{ kg: 6, count: 1 }] }) === "6 kg x 2", "no bar lists the plate once per side")
assert(formatDetailLoad({ barKg: 15, rows: [] }) === "15 kg 空槓", "bar without plates")
assert(
  formatDetailLoad({ barKg: 0, rows: [{ kg: 1.1, count: 2 }] }) === "( 1.1 kg + 1.1 kg ) x 2",
  "a repeated plate is expanded with plus",
)
assert(formatDetailLoad({ barKg: 0, rows: [{ kg: 0, count: 2 }, { kg: 5, count: 0 }] }) === null, "empty load is omitted")
assert(formatSetLine({ strength: "無", unit: null, reps: 12, repsUnit: "下" }, "other") === "12 下", "other with 無 shows reps only")
assert(formatSetLine({ strength: "  ", unit: null, reps: 12, repsUnit: "秒" }, "other") === "12 秒", "blank other strength shows reps only")
assert(formatSetLine({ strength: "無", unit: null, reps: 3, repsUnit: "分" }, "other") === "3 分", "minutes keep their suffix")
assert(formatSetLine({ strength: "紅", unit: null, reps: 8, repsUnit: "下" }, "other") === "紅 × 8 下", "named other strength stays")
assert(formatSetLine({ strength: "60", unit: "kg", reps: 5, repsUnit: "下" }, "weight") === "60 kg × 5 下", "weight lines keep the unit")
assert(formatLastStrength({ strength: "彈力帶", unit: null, reps: 12, repsUnit: "下" }, "other") === "彈力帶 · 12 下", "other last line joins reps with a dot")
assert(formatLastStrength({ strength: "彈力帶", unit: null, reps: 30, repsUnit: "秒" }, "other") === "彈力帶 · 30 秒", "other last line keeps seconds")
assert(formatLastStrength({ strength: "彈力帶", unit: null, reps: 2, repsUnit: "分" }, "other") === "彈力帶 · 2 分", "other last line keeps minutes")
assert(formatLastStrength({ strength: "無", unit: null, reps: 12, repsUnit: "下" }, "other") === "12 下", "other last line drops 無")
assert(formatLastStrength({ strength: "  ", unit: null, reps: 12, repsUnit: "下" }, "other") === "12 下", "other last line drops a blank strength")
assert(formatLastStrength({ strength: "48", unit: "kg", reps: 10, repsUnit: "下" }, "weight") === "48 kg · 10 下", "weight last line joins reps with a dot")
assert(pickPreviousSets([{ day: "2026-06-02", sets: ["later"] }, { day: "2026-06-01", sets: ["earlier"] }], "2026-06-02")?.[0] === "earlier", "previous prefers the latest day before the record")
assert(pickPreviousSets([{ day: "2026-06-02", sets: ["same"] }], "2026-06-02")?.[0] === "same", "previous falls back to the latest entry")
assert(pickPreviousSets([{ day: "2026-07-01", sets: ["after"] }], "2026-06-02")?.[0] === "after", "previous uses a later entry when nothing is earlier")
assert(pickPreviousSets([{ day: "2026-06-01", sets: [] }], "2026-06-02") == null, "an exercise with no sets stays empty")
assert(setVolumeKg({ strength: "20", unit: "kg", reps: 5, repsUnit: "分" }, "weight") === 0, "minutes are left out of volume")
assert(asRepsUnit("分") === "分" && asRepsUnit("次") === "下", "only 下, 秒, and 分 survive")

let seq = 0
const id = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`
const at = (day: string) => new Date(`${day}T04:00:00.000Z`)

const fresh = defaultLiftFile(id)
assert(fresh.exercises.length === DEFAULT_EXERCISES.length, "seeded exercise count")
assert(fresh.exercises[0]?.name === "彈力帶輔助引體" && fresh.exercises[0].kind === "other", "first default")
assert(fresh.exercises.find((item) => item.name === "深蹲")?.kind === "weight", "squat is weight")
assert(fresh.exercises.find((item) => item.name === "爬梯機")?.part === "full", "climber is full body")
assert(fresh.bars.map((item) => item.kg).join() === "7,15,20", "default bars")
const keptMinutes = normalizeLiftFile(
  {
    ...fresh,
    sets: [
      {
        id: "m",
        entryId: "e",
        position: 0,
        strength: "無",
        unit: null,
        reps: 3,
        repsUnit: "分",
        detail: null,
      },
    ],
  },
  id,
)
assert(!keptMinutes.changed && keptMinutes.file.sets[0]?.repsUnit === "分", "分 is not rewritten to 下")
const parsedMinutes = readSetInputs([{ strength: "無", reps: 3, repsUnit: "分" }], "other")
assert(parsedMinutes.ok && parsedMinutes.data[0]?.repsUnit === "分", "reading a set keeps 分")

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
  const saved = recordEntry(data, exerciseId, sets, day, at(day), id)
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
assert(prefill[1].detail?.barKg === 20 && prefill[1].reps === 8 && prefill[1].repsUnit === "下", "prefill keeps the plate detail")
const detailed = beforeToday.log.entries.find((entry) => entry.exerciseId === squat.id)?.sets.find((set) => set.detail)
assert(detailed?.detailLine === "20 kg 空槓 + ( 10 kg + 10 kg + 2.3 kg ) x 2", "a saved detail renders under the set")
const detailCard = buildHistory(data, at("2026-12-06")).exercises.find((item) => item.id === squat.id)
assert(
  detailCard?.lastStrength === "64.6 kg · 8 下" && detailCard.lastDetail === "20 kg 空槓 + ( 10 kg + 10 kg + 2.3 kg ) x 2",
  "the move card uses the last set's plate load",
)
assert(buildHistory(data, at("2026-12-06")).exercises.find((item) => item.id === climber.id)?.lastDetail == null, "a set without detail adds nothing")

log("2026-12-07", squat.id, [{ strength: "70", unit: "kg", reps: 3, detail: null }])
const today = buildBoard(data, at("2026-12-07"))
assert(today.log?.mode === "today" && today.log.entries.length === 1 && today.log.entries[0].sets[0].strength === "70", "today hides older days")
const picked = buildBoard(data, at("2026-12-07"), "2026-12-06")
assert(picked.day === "2026-12-06" && picked.log?.mode === "day" && picked.log.entries.length === 2, "a chosen past date shows that date")
const emptyPast = buildBoard(data, at("2026-12-07"), "2026-01-01")
assert(emptyPast.log == null && emptyPast.day === "2026-01-01", "an empty past date does not fall back")
const future = recordEntry(data, squat.id, [{ strength: "1", unit: "kg", reps: 1, detail: null }], "2026-12-08", at("2026-12-07"), id)
assert(!future.ok, "future dates are rejected")

const history = buildHistory(data, at("2026-12-07"))
assert(history.stats.week.days === 3, "7 days include today, Dec 6 and Dec 1")
assert(history.stats.month.days === 4, "28 days also include Nov 10")
near(history.stats.week.volumeKg, 60 * 5 + 64.6 * 8 + 70 * 3, "week volume skips 5號 and the other type")
near(history.stats.month.volumeKg, history.stats.week.volumeKg + 100 * LBS_TO_KG * 10, "month adds converted pounds")
assert(history.stats.week.sets.lower === 4 && history.stats.week.sets.full === 1 && history.stats.week.sets.upper === 0, "set counts follow body part")
assert(history.days[0]?.label === "今天" && history.days[0].count === 1, "training days are newest first")
const squatCard = history.exercises.find((item) => item.id === squat.id)
const climberCard = history.exercises.find((item) => item.id === climber.id)
assert(squatCard?.lastDay === "2026-12-07" && squatCard.lastStrength === "70 kg · 3 下" && squatCard.lastDetail == null, "last strength uses the latest set")
assert(climberCard?.lastStrength === "12 下", "other with no strength shows the reps")
assert(climberCard && squatCard && history.exercises.indexOf(squatCard) < history.exercises.indexOf(climberCard), "newer training sorts first")

const unused = addExercise(data, "還沒練", "upper", "other", at("2026-12-07"), id)
if (!unused.ok) throw new Error(unused.detail)
const sorted = buildHistory(unused.data, at("2026-12-07"))
assert(sorted.exercises.at(-1)?.name === "還沒練", "never-done exercises sort last")
const dayGone = deleteDay(data, "2026-12-06")
if (!dayGone.ok) throw new Error(dayGone.detail)
assert(!dayGone.data.days.some((item) => item.day === "2026-12-06"), "deleting a day removes that day")
assert(dayGone.data.days.some((item) => item.day === "2026-12-07"), "deleting a day leaves the other days")
assert(dayGone.data.exercises.some((item) => item.id === squat.id) && dayGone.data.exercises.some((item) => item.id === climber.id), "deleting a day keeps the exercises")
assert(!dayGone.data.entries.some((entry) => data.days.find((item) => item.id === entry.dayId)?.day === "2026-12-06"), "deleting a day removes its entries")
const missingDay = deleteDay(dayGone.data, "2026-12-06")
assert(!missingDay.ok, "deleting a missing day does nothing")

for (let n = 0; n < 21; n += 1) {
  const day = `2026-10-${String(n + 1).padStart(2, "0")}`
  log(day, squat.id, [{ strength: "50", unit: "kg", reps: 2, detail: null }])
}
const chart = buildExerciseHistory(data, squat.id, at("2026-12-07"))
if (!chart) throw new Error("missing chart")
assert(chart.chart.toggle && chart.chart.volume.length === 20, "volume chart keeps the latest 20 sessions")
assert(chart.chart.volume[0]?.day === "2026-10-07" && chart.chart.volume[0].value === 100, "the chart drops the oldest sessions")
assert(chart.chart.volume.at(-1)?.day === "2026-12-07" && chart.chart.volume.at(-1)?.value === 210, "latest session volume is weight times reps")
const skipped = chart.chart.volume.find((point) => point.day === "2026-12-01")
assert(skipped?.value === 0, "an unparseable session still has a volume point at zero")
const pounds = chart.chart.volume.find((point) => point.day === "2026-11-10")
if (!pounds) throw new Error("missing pounds session")
near(pounds.value, 100 * LBS_TO_KG * 10, "session volume converts pounds")
assert(chart.chart.weight[0]?.day === "2026-10-07" && chart.chart.weight[0].value === 50, "max weight uses the heaviest numeric set")
assert(chart.chart.weight[0]?.mark === "2", "tied max-weight points are labeled with reps")
assert(!chart.chart.weight.some((point) => point.day === "2026-12-01"), "non-numeric strength is left off the weight chart")
assert(chart.chart.weight.at(-1)?.value === 70 && chart.chart.weight.at(-1)?.mark == null, "a new max weight has no tie label")
const dec6 = chart.sessions.find((session) => session.day === "2026-12-06")
assert(dec6?.lines.length === 2 && dec6.entries.length === 1, "one day stays one session")
const otherHistory = buildExerciseHistory(data, climber.id, at("2026-12-07"))
assert(otherHistory?.chart.count.length === 1 && otherHistory.chart.count[0]?.value === 12, "other type with reps charts max reps")
assert(otherHistory.chart.countAxis === "次" && otherHistory.chart.weight.length === 0, "rep exercises use the reps axis")

const farmer = addExercise(data, "農夫走路", "full", "weight", at("2026-12-07"), id)
if (!farmer.ok) throw new Error(farmer.detail)
const carry = recordEntry(
  farmer.data,
  farmer.data.exercises.find((item) => item.name === "農夫走路")?.id ?? "",
  [{ strength: "16", unit: "kg", reps: 20, repsUnit: "秒", detail: null }],
  "2026-12-03",
  at("2026-12-03"),
  id,
)
if (!carry.ok) throw new Error(carry.detail)
const carryStats = buildHistory(carry.data, at("2026-12-07"))
assert(carryStats.stats.week.sets.full === 2, "timed sets still count as sets")
near(carryStats.stats.week.volumeKg, history.stats.week.volumeKg, "timed sets do not add volume")
const carryChart = buildExerciseHistory(carry.data, farmer.data.exercises.find((item) => item.name === "農夫走路")?.id ?? "", at("2026-12-07"))
assert(carryChart?.chart.toggle === false && carryChart.chart.weight[0]?.value === 16, "mostly seconds charts max weight only")

const hang = addExercise(carry.data, "正手懸吊", "upper", "other", at("2026-12-07"), id)
if (!hang.ok) throw new Error(hang.detail)
const hung = recordEntry(
  hang.data,
  hang.data.exercises.find((item) => item.name === "正手懸吊")?.id ?? "",
  [
    { strength: "無", unit: null, reps: 30, repsUnit: "秒", detail: null },
    { strength: "無", unit: null, reps: 12, repsUnit: "下", detail: null },
  ],
  "2026-12-04",
  at("2026-12-04"),
  id,
)
if (!hung.ok) throw new Error(hung.detail)
const hungAgain = recordEntry(
  hung.data,
  hang.data.exercises.find((item) => item.name === "正手懸吊")?.id ?? "",
  [{ strength: "無", unit: null, reps: 40, repsUnit: "秒", detail: null }],
  "2026-12-05",
  at("2026-12-05"),
  id,
)
if (!hungAgain.ok) throw new Error(hungAgain.detail)
const hangChart = buildExerciseHistory(hungAgain.data, hang.data.exercises.find((item) => item.name === "正手懸吊")?.id ?? "", at("2026-12-07"))
assert(hangChart?.chart.countAxis === "秒" && hangChart.chart.count.map((point) => point.value).join() === "30,40", "mostly seconds charts max seconds and skips rep-only sets")

const minuteMove = addExercise(hungAgain.data, "平板支撐", "full", "other", at("2026-12-07"), id)
if (!minuteMove.ok) throw new Error(minuteMove.detail)
const plankId = minuteMove.data.exercises.find((item) => item.name === "平板支撐")?.id ?? ""
const planked = recordEntry(
  minuteMove.data,
  plankId,
  [
    { strength: "無", unit: null, reps: 2, repsUnit: "分", detail: null },
    { strength: "", unit: null, reps: 4, repsUnit: "分", detail: null },
  ],
  "2026-12-02",
  at("2026-12-02"),
  id,
)
if (!planked.ok) throw new Error(planked.detail)
const plankChart = buildExerciseHistory(planked.data, plankId, at("2026-12-07"))
assert(plankChart?.chart.countAxis === "分" && plankChart.chart.count[0]?.value === 4, "mostly minutes charts the longest minute set")
assert(plankChart.sessions[0]?.lines.join(" | ") === "2 分 | 4 分", "minute sets omit empty strength")
const tieRepsMove = addExercise(planked.data, "反向划船", "upper", "other", at("2026-12-07"), id)
if (!tieRepsMove.ok) throw new Error(tieRepsMove.detail)
const tieRepsId = tieRepsMove.data.exercises.find((item) => item.name === "反向划船")?.id ?? ""
const tieDown = recordEntry(
  tieRepsMove.data,
  tieRepsId,
  [
    { strength: "無", unit: null, reps: 9, repsUnit: "下", detail: null },
    { strength: "無", unit: null, reps: 50, repsUnit: "秒", detail: null },
  ],
  "2026-11-20",
  at("2026-11-20"),
  id,
)
if (!tieDown.ok) throw new Error(tieDown.detail)
const tieDownChart = buildExerciseHistory(tieDown.data, tieRepsId, at("2026-12-07"))
assert(tieDownChart?.chart.countAxis === "次", "a tie between 下 and 秒 charts reps")
const tieSeconds = addExercise(tieDown.data, "側平板", "full", "other", at("2026-12-07"), id)
if (!tieSeconds.ok) throw new Error(tieSeconds.detail)
const sideId = tieSeconds.data.exercises.find((item) => item.name === "側平板")?.id ?? ""
const sided = recordEntry(
  tieSeconds.data,
  sideId,
  [
    { strength: "無", unit: null, reps: 20, repsUnit: "秒", detail: null },
    { strength: "無", unit: null, reps: 5, repsUnit: "分", detail: null },
  ],
  "2026-12-02",
  at("2026-12-02"),
  id,
)
if (!sided.ok) throw new Error(sided.detail)
assert(buildExerciseHistory(sided.data, sideId, at("2026-12-07"))?.chart.countAxis === "秒", "a tie between 秒 and 分 charts seconds")

const favoriteBase = defaultLiftFile(id)
assert(favoriteBase.exercises.every((item) => item.favorite), "seeded exercises start as favorites")
const stripped = {
  ...favoriteBase,
  exercises: favoriteBase.exercises.map((exercise) => {
    const copy = { ...exercise }
    delete (copy as { favorite?: boolean }).favorite
    return copy
  }),
} as LiftFile
const migratedFavorites = normalizeLiftFile(stripped, id)
assert(migratedFavorites.changed && migratedFavorites.file.exercises.every((item) => item.favorite), "missing favorites become true")
const keptFalse = normalizeLiftFile(
  {
    ...migratedFavorites.file,
    exercises: migratedFavorites.file.exercises.map((item, index) => (index === 0 ? { ...item, favorite: false } : item)),
  },
  id,
)
assert(!keptFalse.changed && keptFalse.file.exercises[0]?.favorite === false, "an explicit false favorite stays false")
const addedFav = addExercise(favoriteBase, "新的引體", "upper", "other", at("2026-12-07"), id)
if (!addedFav.ok) throw new Error(addedFav.detail)
assert(addedFav.data.exercises.find((item) => item.name === "新的引體")?.favorite === false, "a new exercise is not a favorite")
const menu = buildBoard(addedFav.data, at("2026-12-07")).exercises.filter((item) => item.favorite)
assert(menu.every((item) => item.name !== "新的引體") && menu.some((item) => item.name === "深蹲"), "the dropdown keeps only favorites")
const assisted = applyAssistantEntries(
  favoriteBase,
  [{ date: "2026-12-01", exercise: "助手新動作", part: "upper", kind: "other", sets: [{ strength: "無", unit: null, reps: 4, repsUnit: "下" }] }],
  at("2026-12-07"),
  id,
)
if (!assisted.ok) throw new Error(assisted.detail)
assert(assisted.data.file.exercises.find((item) => item.name === "助手新動作")?.favorite === false, "the assistant creates a non-favorite")
assert(assisted.data.file.exercises.find((item) => item.name === "深蹲")?.favorite === true, "an existing exercise keeps its favorite")
const squatId = favoriteBase.exercises.find((item) => item.name === "深蹲")?.id ?? ""
const loggedMove = recordEntry(
  favoriteBase,
  squatId,
  [{ strength: "50", unit: "kg", reps: 5, repsUnit: "下", detail: null }],
  "2026-12-06",
  at("2026-12-06"),
  id,
)
if (!loggedMove.ok) throw new Error(loggedMove.detail)
const moved = replaceEntry(
  loggedMove.data,
  loggedMove.data.entries[0]?.id ?? "",
  [{ strength: "50", unit: "kg", reps: 5, repsUnit: "下", detail: null }],
  id,
  { day: "2026-11-20", now: at("2026-12-07") },
)
if (!moved.ok) throw new Error(moved.detail)
assert(!moved.data.days.some((day) => day.day === "2026-12-06"), "an emptied day is removed")
const movedHistory = buildHistory(moved.data, at("2026-12-07"))
assert(movedHistory.days.some((day) => day.day === "2026-11-20"), "history follows the new date")
assert(movedHistory.stats.week.days === 0 && movedHistory.stats.month.sets.lower === 1, "stats follow the new date")
const blockedMove = replaceEntry(
  loggedMove.data,
  loggedMove.data.entries[0]?.id ?? "",
  [{ strength: "50", unit: "kg", reps: 5, repsUnit: "下", detail: null }],
  id,
  { day: "2026-12-08", now: at("2026-12-07") },
)
assert(!blockedMove.ok && loggedMove.data.days.some((day) => day.day === "2026-12-06"), "a record cannot move to a future date")

const removed = deleteExercise(data, climber.id)
if (!removed.ok) throw new Error(removed.detail)
assert(!buildHistory(removed.data, at("2026-12-07")).days.some((day) => day.exercises.some((item) => item.name === "爬梯機")), "deleting an exercise drops its records")

const DEV_KEY = "dev-lift-key"

async function apiChecks() {
  if (process.env.DATABASE_URL) throw new Error("refusing to run lift API checks against a database")
  process.env.MEAL_API_KEY = DEV_KEY
  const { POST, GET } = await import("../app/api/training/log/route")
  const { GET: listExercises } = await import("../app/api/training/log/exercises/route")
  const { DELETE } = await import("../app/api/training/log/[id]/route")
  const { getCatalog, removeExercise } = await import("../lib/lift-store")

  const auth = { authorization: `Bearer ${DEV_KEY}`, "content-type": "application/json" }
  const post = (body: unknown, key = DEV_KEY) =>
    POST(
      new Request("http://local/api/training/log", {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
    )
  const created: string[] = []
  let createdName = ""
  try {
    const denied = await post({ date: "2020-01-02", exercise: "深蹲", sets: [{ strength: "60", unit: "kg", reps: 5 }] }, "wrong-key")
    assert(denied.status === 401, "wrong key is rejected")

    const missing = await post({ date: "2020-01-02", exercise: "沒有這個動作", sets: [{ strength: "5號", unit: null, reps: 8 }] })
    const missingBody = (await missing.json()) as { detail?: string }
    assert(missing.status === 400 && missingBody.detail?.includes("深蹲") && missingBody.detail.includes("現有動作"), "unknown exercise lists names")

    const one = await post({
      date: "2020-01-02",
      exercise: "深蹲",
      sets: [
        { strength: "60", unit: "kg", reps: 5 },
        { strength: "5號", unit: "kg", reps: 8 },
      ],
    })
    const oneBody = (await one.json()) as { ids?: string[] }
    assert(one.status === 201 && oneBody.ids?.length === 1, "one entry returns its id")
    created.push(...(oneBody.ids ?? []))

    createdName = "助手測試動作"
    const batch = await post([
      { date: "2020-01-03", exercise: "深蹲", sets: [{ strength: "100", unit: "lbs", reps: 10 }] },
      {
        date: "2020-01-03",
        exercise: createdName,
        part: "上半身",
        type: "其他",
        sets: [{ strength: "無", unit: null, reps: 12 }],
      },
    ])
    const batchBody = (await batch.json()) as { ids?: string[]; detail?: string }
    assert(batch.status === 201 && batchBody.ids?.length === 2, "a batch returns every id")
    created.push(...(batchBody.ids ?? []))

    const partial = await post([
      { date: "2020-01-15", exercise: "深蹲", sets: [{ strength: "40", unit: "kg", reps: 5 }] },
      { date: "2020-01-15", exercise: "仍然沒有", sets: [{ strength: "1", unit: "kg", reps: 1 }] },
    ])
    assert(partial.status === 400, "a bad batch item rejects the whole batch")

    const futureRes = await post({ date: "2099-01-01", exercise: "深蹲", sets: [{ strength: "60", unit: "kg", reps: 5 }] })
    assert(futureRes.status === 400, "the API rejects a future date")

    const badUnit = await post({ date: "2020-01-04", exercise: "深蹲", sets: [{ strength: "20", unit: "kg", reps: 5, repsUnit: "次" }] })
    assert(badUnit.status === 400, "repsUnit rejects anything except 下, 秒, and 分")
    const minutes = await post({
      date: "2020-01-05",
      exercise: createdName,
      sets: [{ strength: "無", unit: null, reps: 6, repsUnit: "分" }],
    })
    const minutesBody = (await minutes.json()) as { ids?: string[] }
    assert(minutes.status === 201 && minutesBody.ids?.length === 1, "分 is accepted")
    created.push(...(minutesBody.ids ?? []))
    const minuteRead = await GET(new Request("http://local/api/training/log?from=2020-01-05&to=2020-01-05", { headers: auth }))
    const minuteReadBody = (await minuteRead.json()) as { days: { entries: { volumeKg: number; sets: { repsUnit?: string }[] }[] }[] }
    assert(minuteReadBody.days[0]?.entries[0]?.sets[0]?.repsUnit === "分", "read returns 分")
    assert(minuteReadBody.days[0]?.entries[0]?.volumeKg === 0, "minute sets are left out of API volume")
    const timed = await post({ date: "2020-01-04", exercise: "農夫走路", sets: [{ strength: "16", unit: "kg", reps: 20, repsUnit: "秒" }] })
    const timedBody = (await timed.json()) as { ids?: string[] }
    assert(timed.status === 201 && timedBody.ids?.length === 1, "a timed set is stored")
    created.push(...(timedBody.ids ?? []))
    const timedRead = await GET(new Request("http://local/api/training/log?from=2020-01-04&to=2020-01-04", { headers: auth }))
    const timedReadBody = (await timedRead.json()) as { days: { entries: { volumeKg: number; sets: { repsUnit?: string }[] }[] }[] }
    assert(timedReadBody.days[0]?.entries[0]?.sets[0]?.repsUnit === "秒", "read returns repsUnit")
    assert(timedReadBody.days[0]?.entries[0]?.volumeKg === 0, "timed sets are left out of API volume")

    const read = await GET(
      new Request("http://local/api/training/log?from=2020-01-02&to=2020-01-03", { headers: auth }),
    )
    const readBody = (await read.json()) as {
      days: { date: string; entries: { exercise: string; part: string; type: string; volumeKg: number; sets: { strength: string; repsUnit?: string }[] }[] }[]
    }
    assert(read.status === 200 && readBody.days.map((day) => day.date).join() === "2020-01-02,2020-01-03", "from and to are inclusive")
    const squatDay = readBody.days[0].entries[0]
    near(squatDay.volumeKg, 300, "text strength is left out of volume")
    assert(squatDay.sets[0]?.repsUnit === "下", "omitted repsUnit defaults to 下")
    assert(squatDay.part === "下半身" && squatDay.type === "重量" && squatDay.sets[1].strength === "5號", "read body uses the exercise labels")
    const poundsDay = readBody.days[1].entries.find((entry) => entry.exercise === "深蹲")
    if (!poundsDay) throw new Error("missing pounds entry")
    near(poundsDay.volumeKg, 100 * LBS_TO_KG * 10, "read volume converts pounds")
    const otherDay = readBody.days[1].entries.find((entry) => entry.exercise === createdName)
    assert(otherDay?.type === "其他" && otherDay.volumeKg === 0 && otherDay.part === "上半身", "other type volume stays zero")

    const skipped = await GET(
      new Request("http://local/api/training/log?from=2020-01-15&to=2020-01-15", { headers: auth }),
    )
    const skippedBody = (await skipped.json()) as { days: unknown[] }
    assert(skipped.status === 200 && skippedBody.days.length === 0, "a failed batch writes nothing")

    const listed = await listExercises(new Request("http://local/api/training/log/exercises", { headers: auth }))
    const listedBody = (await listed.json()) as { exercises: { name: string; part: string; type: string }[] }
    const added = listedBody.exercises.find((item) => item.name === createdName)
    assert(listed.status === 200 && added?.part === "上半身" && added.type === "其他", "exercise list returns name, part, and type")
    assert(listedBody.exercises.some((item) => item.name === "深蹲"), "seeded exercises are listed")

    const removed = await DELETE(new Request("http://local/api/training/log/" + created[0], { method: "DELETE", headers: auth }), {
      params: Promise.resolve({ id: created[0] }),
    })
    const removedBody = (await removed.json()) as { ok?: boolean }
    assert(removed.status === 200 && removedBody.ok === true, "delete returns ok")
    created.shift()
    const after = await GET(
      new Request("http://local/api/training/log?from=2020-01-02&to=2020-01-02", { headers: auth }),
    )
    const afterBody = (await after.json()) as { days: unknown[] }
    assert(afterBody.days.length === 0, "a deleted entry leaves that day")
  } finally {
    for (const id of created) {
      await DELETE(new Request("http://local/api/training/log/" + id, { method: "DELETE", headers: auth }), {
        params: Promise.resolve({ id }),
      })
    }
    if (createdName) {
      const catalog = await getCatalog()
      const extra = catalog.exercises.find((item) => item.name === createdName)
      if (extra) await removeExercise(extra.id)
    }
  }
}

void apiChecks()
  .then(() => console.log("lift checks passed"))
  .catch((err: unknown) => {
    console.error(err)
    process.exit(1)
  })
