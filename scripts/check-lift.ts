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
assert(setVolumeKg({ strength: "16", unit: "kg", reps: 20, repsUnit: "秒" }, "weight") === 0, "seconds are left out of volume")
near(setVolumeKg({ strength: "16", unit: "kg", reps: 20, repsUnit: "下" }, "weight"), 320, "rep sets still count")
near(detailTotal({ barKg: 0, rows: [{ kg: 16, count: 1 }] }), 32, "custom plate is doubled")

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
assert(prefill[1].detail?.barKg === 20 && prefill[1].reps === 8, "prefill keeps the plate detail")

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
    assert(badUnit.status === 400, "repsUnit only accepts 下 or 秒")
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
