import { COEFFICIENT_FIELDS, coefficientKeys, defaultSettings, mergeCoefficients } from "../lib/defaults"
import { parseSettings } from "../lib/validate"
import { absorbHoursOf, formatAbsorbHours, pickSuggestion, simulate, SUGGEST, type SimResult } from "../lib/sim"
import { fromTaipeiInput, toTaipeiInput } from "../lib/time"
import type { Exercise, Meal, PublicSettings } from "../lib/types"

const T0 = Date.UTC(2026, 0, 1)
const H = 3_600_000

function near(actual: number, expected: number, eps: number, label: string) {
  if (!(Math.abs(actual - expected) <= eps)) {
    throw new Error(`${label}: expected ${expected}, got ${actual}`)
  }
}

function assert(cond: boolean, label: string) {
  if (!cond) throw new Error(label)
}

let seq = 0
function meal(at: number, partial: Partial<Meal> = {}): Meal {
  seq += 1
  return {
    id: partial.id ?? `m${seq}`,
    protein: partial.protein ?? 0,
    fat: partial.fat ?? 0,
    carbs: partial.carbs ?? 0,
    note: partial.note ?? null,
    time: new Date(at).toISOString(),
  }
}

function ex(at: number, partial: Partial<Exercise> & Pick<Exercise, "kind">): Exercise {
  seq += 1
  return {
    id: partial.id ?? `e${seq}`,
    kind: partial.kind,
    time: new Date(at).toISOString(),
    upperSets: partial.upperSets ?? 0,
    upperFailure: partial.upperFailure ?? false,
    lowerSets: partial.lowerSets ?? 0,
    lowerFailure: partial.lowerFailure ?? false,
    durationMin: partial.durationMin ?? 0,
    zone: partial.zone ?? null,
  }
}

function settings(partial: Partial<PublicSettings> = {}): PublicSettings {
  const base = defaultSettings()
  return { ...base, ...partial, coefficients: partial.coefficients ?? base.coefficients }
}

const DECAY = 0.055

function hoursOf(partial: Partial<Meal>): number {
  return absorbHoursOf(
    { protein: partial.protein ?? 0, fat: partial.fat ?? 0, carbs: partial.carbs ?? 0 },
    defaultSettings().coefficients,
  )
}

/** Liver left after `hours` of fasting plus a constant gram-per-hour drain, on 5-minute steps. */
function drained(start: number, hours: number, extraPerHour = 0, k = DECAY): number {
  const steps = Math.round(hours * 12)
  const dt = 1 / 12
  const keep = Math.pow(1 - k, dt)
  let liver = start
  for (let i = 0; i < steps; i += 1) liver = Math.max(0, liver * keep - extraPerHour * dt)
  return liver
}

function run(partial: {
  meals?: Meal[]
  exercises?: Exercise[]
  settings?: PublicSettings
  now: number
  force?: boolean
}): SimResult {
  return simulate({
    meals: partial.meals ?? [],
    exercises: partial.exercises ?? [],
    settings: partial.settings ?? settings(),
    now: partial.now,
    force: partial.force,
  })
}

function checkBasalSetting() {
  const current = defaultSettings().coefficients
  const base = {
    bodyWeightKg: 70,
    skeletalMuscleKg: 30,
    upperSplit: 0.4,
    lowerSplit: 0.6,
    coefficients: current,
  }
  const omitted = parseSettings(base, current)
  assert(omitted.ok && omitted.value.showBasalRows === true, "missing basal flag defaults on")
  const off = parseSettings({ ...base, showBasalRows: false }, current)
  assert(off.ok && off.value.showBasalRows === false, "basal flag can be turned off")
  const on = parseSettings({ ...base, showBasalRows: true }, current)
  assert(on.ok && on.value.showBasalRows === true, "basal flag stays on")
  const bad = parseSettings({ ...base, showBasalRows: "yes" }, current)
  assert(!bad.ok, "basal flag must be boolean")
  assert(defaultSettings().showBasalRows === true, "default settings show basal rows")
}

function checkFields() {
  const have = new Set(COEFFICIENT_FIELDS.map((field) => field.key))
  const keys = coefficientKeys()
  for (const key of keys) {
    if (!have.has(key)) throw new Error(`missing coefficient field ${key}`)
  }
  assert(have.size === keys.length, "coefficient field count")
}

function checkTime() {
  const noon = fromTaipeiInput("2026-12-01T12:30")
  assert(noon === "2026-12-01T04:30:00.000Z", "taipei noon")
  assert(toTaipeiInput(new Date(noon!)) === "2026-12-01T12:30", "round trip noon")
  const midnight = fromTaipeiInput("2026-12-01T00:00")
  assert(midnight === "2026-11-30T16:00:00.000Z", "taipei midnight")
  assert(toTaipeiInput(new Date(midnight!)) === "2026-12-01T00:00", "round trip midnight")
}

function checkReadiness() {
  assert(!run({ now: T0 + 48 * H }).ready, "empty")
  assert(!run({ meals: [meal(T0)], now: T0 + 25 * H }).ready, "no meal after earliest")
  assert(
    !run({ meals: [meal(T0), meal(T0 + H)], now: T0 + 25 * H }).ready,
    "only one meal after earliest",
  )
  const ready = run({ meals: [meal(T0), meal(T0 + H), meal(T0 + 2 * H)], now: T0 + 25 * H })
  assert(ready.ready, "two meals after earliest and 25h")
  assert(
    !run({ meals: [meal(T0), meal(T0 + H), meal(T0 + 2 * H)], now: T0 + 24 * H }).ready,
    "exactly 24h is not enough",
  )
  assert(
    run({ meals: [meal(T0), meal(T0 + H), meal(T0 + 2 * H)], now: T0 + 24 * H + 1 }).ready,
    "just over 24h",
  )
  assert(
    run({
      exercises: [ex(T0, { kind: "neat", durationMin: 10 })],
      meals: [meal(T0 + H), meal(T0 + 2 * H)],
      now: T0 + 25 * H,
    }).ready,
    "exercise can be the earliest entry",
  )
  const hidden = run({ meals: [meal(T0, { carbs: 90 })], now: T0 + 3 * H })
  assert(!hidden.ready && hidden.liver === 0, "short history stays hidden")
  const forced = run({ meals: [meal(T0, { carbs: 90 })], now: T0 + hoursOf({ carbs: 90 }) * H, force: true })
  near(forced.liver, 81, 1e-2, "forced 90g carbs send 18g into the liver")
  near(forced.muscle, forced.muscleMax, 1e-6, "full muscle drops uptake")
}

function checkInstant() {
  const none = run({
    exercises: [ex(T0, { kind: "strength", upperSets: 0, upperFailure: true, lowerSets: 0, lowerFailure: true })],
    now: T0,
    force: true,
  })
  near(none.upper, none.upperMax, 1e-6, "zero sets ignore failure")
  near(none.lower, none.lowerMax, 1e-6, "zero sets ignore failure lower")

  const capped = run({
    exercises: [ex(T0, { kind: "strength", upperSets: 20 })],
    now: T0,
    force: true,
  })
  near(capped.upper, capped.upperMax * 0.5, 1e-6, "loss cap 50%")

  const fail = run({
    exercises: [ex(T0, { kind: "strength", upperSets: 10, upperFailure: true })],
    now: T0,
    force: true,
  })
  near(fail.upper, fail.upperMax * 0.5, 1e-6, "failure formula caps at 50%")

  const normal = run({
    exercises: [ex(T0, { kind: "strength", upperSets: 4 })],
    now: T0,
    force: true,
  })
  near(normal.upper, normal.upperMax * 0.88, 1e-6, "4 sets without failure")

  const atNow = run({
    meals: [meal(T0)],
    exercises: [ex(T0 + H, { kind: "strength", upperSets: 10, upperFailure: true })],
    now: T0 + H,
    force: true,
  })
  near(atNow.upper, atNow.upperMax * 0.5, 1e-6, "strength at exactly now")
}

function checkMeals() {
  const capped = run({
    meals: [meal(T0, { carbs: 150 }), meal(T0, { carbs: 150 })],
    now: T0 + 3 * H,
    force: true,
  })
  near(capped.liver, 84, 1e-3, "two meals share one liver cap")

  const settled = run({ meals: [meal(T0, { carbs: 62.5 })], now: T0 + 4 * H, force: true })
  near(settled.liver, 75.5 * (1 - DECAY), 1e-2, "one fasting hour after a 3h window decays 5.5%")

  const protein = run({
    meals: [meal(T0, { protein: 100 })],
    now: T0 + hoursOf({ protein: 100 }) * H,
    force: true,
  })
  near(protein.liver, 80, 1e-2, "protein glucose finishes with the meal window")

  const blocked = run({
    meals: [meal(T0, { protein: 100, carbs: 20 })],
    now: T0 + hoursOf({ protein: 100, carbs: 20 }) * H,
    force: true,
  })
  near(blocked.liver, 67, 1e-2, "20g carbs blocks protein")

  const both = run({
    meals: [meal(T0, { protein: 100, carbs: 19 })],
    now: T0 + hoursOf({ protein: 100, carbs: 19 }) * H,
    force: true,
  })
  near(both.liver, 63 + 3.8 + 17, 1e-2, "19g carbs still converts protein across the same window")

  const open = run({
    meals: [meal(T0, { carbs: 100 })],
    exercises: [ex(T0, { kind: "strength", lowerSets: 10, lowerFailure: true })],
    now: T0 + hoursOf({ carbs: 100 }) * H,
    force: true,
  })
  const openHours = hoursOf({ carbs: 100 })
  const openBurn = ((70 * 1.2 * 0.7) / 4) * openHours
  near(open.liver, 83, 0.05, "trained meal still sends 20% to the liver")
  near(open.upper, open.upperMax, 1e-3, "full upper pool gets nothing")
  near(open.lower, open.lowerMax * 0.5 + (100 - 20 - openBurn), 0.2, "leftover carbs refill the open lower pool")
}

function checkActivity() {
  const neat = run({
    exercises: [ex(T0, { kind: "neat", durationMin: 90 })],
    now: T0 + 1.5 * H,
    force: true,
  })
  near(neat.liver, drained(63, 1.5, 1), 1e-3, "NEAT liver plus proportional rest")
  near(neat.muscle, neat.muscleMax, 1e-6, "NEAT ignores muscle")

  const zone = run({
    exercises: [ex(T0, { kind: "other", durationMin: 120, zone: 2 })],
    meals: [meal(T0 + 2 * H, { carbs: 100 })],
    now: T0 + (2 + hoursOf({ carbs: 100 })) * H,
    force: true,
  })
  near(zone.liver, drained(63, 2, 8) + 20, 0.2, "zone 2 then 20% of the meal reaches the liver")
  near(zone.upper, zone.upperMax, 0.05, "40min-plus cardio refills the upper gap")
  near(zone.lower, zone.lowerMax, 0.05, "40min-plus cardio refills the lower gap")

  const empty = run({
    exercises: [ex(T0, { kind: "other", durationMin: 600, zone: 5 })],
    now: T0 + 10 * H,
    force: true,
  })
  near(empty.liver, 0, 1e-6, "zone 5 liver floor")
  near(empty.upper, 0, 1e-6, "zone 5 upper floor")
  near(empty.lower, 0, 1e-6, "zone 5 lower floor")
}

function checkFastAndFull() {
  const coeffs = { ...defaultSettings().coefficients, startLiver: 1 }
  const fullLiver = settings({ coefficients: coeffs })
  const anchor = [ex(T0, { kind: "strength" as const })]
  const half = run({ exercises: anchor, settings: fullLiver, now: T0 + 12 * H, force: true })
  near(half.liver, 90 * Math.pow(1 - DECAY, 12), 1e-6, "12h proportional decay")
  near(half.liver, 45, 1, "12h fasting is about 45g")
  const day = run({ exercises: anchor, settings: fullLiver, now: T0 + 24 * H, force: true })
  near(day.liver, 90 * Math.pow(1 - DECAY, 24), 1e-6, "24h proportional decay")
  near(day.liver, 23, 1, "24h fasting is about 23g")
  const longer = run({ exercises: anchor, settings: fullLiver, now: T0 + 80 * H, force: true })
  assert(longer.liver >= 0, "decay never goes negative")
  assert(longer.liver < day.liver, "decay keeps falling")
  assert(longer.liver < 1, "a long fast approaches zero")
  const tail = longer.effects.resting[longer.effects.resting.length - 1]
  assert(!!tail && !tail.digesting, "a depleted fasting hour is not labeled as digestion")
  assert(Math.abs(tail.liver) < 0.5, "that hour rounds to zero grams")
  const heavy = run({
    exercises: anchor,
    settings: settings({ bodyWeightKg: 140, coefficients: coeffs }),
    now: T0 + 12 * H,
    force: true,
  })
  near(heavy.liver, half.liver, 1e-6, "body weight does not change resting decay")
  const merged = mergeCoefficients({
    liverFast1: 0.9,
    liverFast1H: 1,
    liverFast2: 0.2,
    liverFast2H: 2,
    fatThresholdG: 1,
    absorbHoursFat: 1,
    absorbHoursLean: 1,
    proteinHours: 1,
  })
  assert(merged.liverDecayPerH === DECAY, "old fasting keys do not change the decay rate")
  assert(!("liverFast1" in merged), "old fasting key is dropped")
  assert(merged.absorbBaseH === 2 && merged.absorbKcalPerH === 250, "missing absorption keys use defaults")
  assert(merged.absorbMinH === 2 && merged.absorbMaxH === 8, "missing clamp keys use defaults")
  assert(merged.restLiverFrac === 0.2, "missing liver share stays at 20%")
  assert(merged.restKcalPerKgH === 1.2 && merged.carbBurnFrac === 0.7, "missing burn keys use defaults")
  assert(merged.restMuscleUptakeGPerKgH === 0.5, "missing rest muscle cap uses the default")
  assert(merged.cardioTriggerMin === 30 && merged.cardioWindowH === 24, "missing cardio window uses the defaults")
  assert(!("restMuscleFrac" in merged) && !("trainedMuscleFrac" in merged), "old muscle-share keys are dropped")
  assert(!("fullMuscleLiverFrac" in merged), "old full-muscle liver share is dropped")
  assert(mergeCoefficients({ restLiverFrac: 0.3 }).restLiverFrac === 0.2, "stored 0.3 liver share migrates back to 0.2")
  assert(mergeCoefficients({ restLiverFrac: 0.25 }).restLiverFrac === 0.25, "a custom liver share stays")
  assert(mergeCoefficients({ restLiverFrac: 0.2 }).restLiverFrac === 0.2, "an explicit 0.2 stays 0.2")
  const saved = parseSettings(
    {
      bodyWeightKg: 70,
      skeletalMuscleKg: 30,
      upperSplit: 0.4,
      lowerSplit: 0.6,
      coefficients: { ...defaultSettings().coefficients, restLiverFrac: 0.3 },
    },
    defaultSettings().coefficients,
  )
  assert(saved.ok && saved.value.coefficients.restLiverFrac === 0.2, "saving the migrated 0.3 liver share stores 0.2")
  assert(!("proteinHours" in merged) && !("absorbHoursLean" in merged), "old absorption keys are dropped")

  const meals: Meal[] = []
  for (let hour = 0; hour <= 24; hour += 3) meals.push(meal(T0 + hour * H, { carbs: 500 }))
  const full = run({ meals, now: T0 + 25 * H })
  assert(full.ready, "fed history is ready")
  near(full.liver, full.liverMax, 1e-3, "continuous meals fill the liver")
  near(full.muscle, full.muscleMax, 1e-6, "muscle stays full without training")
  assert(full.suggestion.code === "full", "full suggestion")
  assert(full.suggestion.text === SUGGEST.full, "full copy")
}

function checkRestingHours() {
  const quiet = run({
    meals: [meal(T0, { carbs: 62.5 })],
    now: T0 + 6 * H,
    force: true,
  })
  const byHour = new Map(quiet.effects.resting.map((hour) => [hour.at, hour]))
  for (const hour of [1, 2, 3]) {
    const row = byHour.get(T0 + hour * H)
    assert(!!row && row.digesting, `absorbing hour ${hour} stays visible as digestion`)
    near(row?.liver ?? 1, 0, 1e-9, `absorbing hour ${hour} removes nothing`)
  }
  let liver = 75.5
  for (const hour of [4, 5, 6]) {
    const row = byHour.get(T0 + hour * H)
    assert(row !== undefined && !row.digesting, `fasting hour ${hour} is a real depletion`)
    near(row.liver, -(liver * DECAY), 1e-6, `fasting hour ${hour}`)
    liver *= 1 - DECAY
  }
  assert(quiet.effects.resting.every((hour) => hour.at <= T0 + 6 * H), "no basal row after now")

  const partial = run({
    meals: [meal(T0, { carbs: 62.5 })],
    now: T0 + 5.5 * H,
    force: true,
  })
  const partialHours = partial.effects.resting.map((hour) => hour.at)
  assert(partialHours.includes(T0 + 4 * H) && partialHours.includes(T0 + 5 * H), "completed hours stay")
  assert(!partialHours.includes(T0 + 6 * H), "the open hour is not a row yet")

  const neat = ex(T0 + 4 * H, { kind: "neat", durationMin: 60 })
  const moving = run({
    meals: [meal(T0, { carbs: 62.5 })],
    exercises: [neat],
    now: T0 + 6 * H,
    force: true,
  })
  const quietHour = byHour.get(T0 + 5 * H)
  const movingHour = moving.effects.resting.find((hour) => hour.at === T0 + 5 * H)
  assert(!!movingHour && !movingHour.digesting, "NEAT hour is still a fasting hour")
  assert(Math.abs((movingHour?.liver ?? 0) - (quietHour?.liver ?? 0)) < 0.5, "NEAT is not folded into the basal chip")
  near(moving.effects.exercises[neat.id]?.liver ?? 0, -1, 1e-6, "NEAT keeps its own liver loss")

  const hidden = run({ meals: [meal(T0, { carbs: 40 })], now: T0 + 3 * H })
  assert(hidden.effects.resting.length === 0, "short history has no basal rows")
}

function checkSuggestions() {
  const c = defaultSettings().coefficients
  const base = { liverMax: 90, muscleMax: 450, now: 100, coefficients: c, exercises: [] as { kind: string; at: number }[] }
  const recent = [{ kind: "strength", at: 100 - H }]
  assert(pickSuggestion({ ...base, liver: 10, muscle: 300, exercises: recent }).code === "train", "train first")
  assert(pickSuggestion({ ...base, liver: 10, muscle: 360, exercises: recent }).code === "liverLow", "80% muscle skips train")
  assert(pickSuggestion({ ...base, liver: 26.9, muscle: 450 }).code === "liverLow", "under 30")
  assert(pickSuggestion({ ...base, liver: 27, muscle: 450 }).code === "liverMid", "exactly 30")
  assert(pickSuggestion({ ...base, liver: 45, muscle: 450 }).code === "liverMid", "exactly 50")
  assert(pickSuggestion({ ...base, liver: 45.1, muscle: 300 }).code === "ok", "above mid")
  assert(pickSuggestion({ ...base, liver: 81, muscle: 405 }).code === "ok", "exactly 90 is not full")
  assert(pickSuggestion({ ...base, liver: 81.1, muscle: 405.1 }).code === "full", "above 90")
  assert(
    pickSuggestion({ ...base, liver: 10, muscle: 100, exercises: [{ kind: "strength", at: 100 - 48 * H }] }).code === "train",
    "exactly 48h still counts",
  )
  assert(
    pickSuggestion({ ...base, liver: 10, muscle: 100, exercises: [{ kind: "strength", at: 100 - 48 * H - 1 }] }).code === "liverLow",
    "just past 48h",
  )
  const stair = { kind: "other", at: 100 - H, durationMin: 40 }
  assert(pickSuggestion({ ...base, liver: 10, muscle: 100, exercises: [stair] }).code === "train", "40min cardio counts as training")
  assert(
    pickSuggestion({ ...base, liver: 10, muscle: 100, exercises: [{ ...stair, at: 100 - 24 * H }] }).code === "train",
    "cardio at exactly 24h still counts",
  )
  assert(
    pickSuggestion({ ...base, liver: 10, muscle: 100, exercises: [{ ...stair, at: 100 - 24 * H - 1 }] }).code === "liverLow",
    "cardio just past 24h",
  )
  assert(
    pickSuggestion({ ...base, liver: 10, muscle: 100, exercises: [{ ...stair, durationMin: 30 }] }).code === "liverLow",
    "30min cardio does not open the window",
  )
  assert(
    pickSuggestion({ ...base, liver: 10, muscle: 100, exercises: [{ kind: "neat", at: 100 - H, durationMin: 90 }] }).code === "liverLow",
    "NEAT does not count as training",
  )
  assert(pickSuggestion({ ...base, liver: 70, muscle: 400 }).text === SUGGEST.ok, "steady copy")
  assert(SUGGEST.ok === "水位正常，營養均衡正常吃飯即可。", "ok wording")
  assert(SUGGEST.train === "訓練後48小時內，趁機補充碳水和蛋白質。", "train wording")
  assert(SUGGEST.liverMid === "肝糖偏低，注意補充優質碳水。", "liver mid wording")
  assert(SUGGEST.liverLow === "肝糖很低，建議盡快補充優質碳水。", "liver low wording")
  assert(SUGGEST.full === "糖原滿了，建議活動一下，下餐可以低碳。", "full wording")
}

function checkEffects() {
  const plain = run({
    meals: [meal(T0, { id: "carb", carbs: 90 })],
    now: T0 + hoursOf({ carbs: 90 }) * H,
    force: true,
  })
  near(plain.effects.meals.carb.liver, 18, 0.05, "full muscle still stores 20% of the carbs in the liver")
  near(plain.effects.meals.carb.muscle, 0, 1e-6, "full muscle takes no meal")
  near(plain.effects.meals.carb.absorbHours, 3.44, 1e-9, "90g carb window")

  const lowFat = run({
    meals: [meal(T0, { id: "kcal", carbs: 150 })],
    now: T0 + hoursOf({ carbs: 150 }) * H,
    force: true,
  })
  near(lowFat.effects.meals.kcal.absorbHours, 4.4, 1e-9, "600 kcal low-fat window")

  const lean = run({ meals: [meal(T0, { id: "lean", carbs: 62.5 })], now: T0 + 4 * H, force: true })
  near(lean.effects.meals.lean.liver, 12.5, 0.05, "fasting hour is not part of the meal")
  near(lean.liver, 75.5 * (1 - DECAY), 0.05, "pool still includes the fasting hour")

  const shared = run({
    meals: [meal(T0, { id: "a", carbs: 150 }), meal(T0, { id: "b", carbs: 150 })],
    now: T0 + 3 * H,
    force: true,
  })
  near(shared.effects.meals.a.liver, 10.5, 1e-3, "shared liver cap split a")
  near(shared.effects.meals.b.liver, 10.5, 1e-3, "shared liver cap split b")

  const protein = run({
    meals: [meal(T0, { id: "pro", protein: 100 })],
    now: T0 + hoursOf({ protein: 100 }) * H,
    force: true,
  })
  near(protein.effects.meals.pro.liver, 17, 1e-2, "protein glucose credited to the meal")
  near(protein.effects.meals.pro.absorbHours, 3.6, 1e-9, "protein uses the meal window, not 8h")
  const earlyProtein = run({ meals: [meal(T0, { id: "pro", protein: 100 })], now: T0 + 1.8 * H, force: true })
  near(earlyProtein.effects.meals.pro.liver, 8.5, 1e-2, "protein glucose is spread across the meal window")

  const neat = run({
    exercises: [ex(T0, { id: "neat", kind: "neat", durationMin: 90 })],
    now: T0 + 1.5 * H,
    force: true,
  })
  near(neat.effects.exercises.neat.liver, -1.5, 1e-6, "NEAT liver loss")
  near(neat.effects.exercises.neat.muscle, 0, 1e-9, "NEAT muscle stays zero")

  const sets = run({
    exercises: [ex(T0, { id: "lift", kind: "strength", upperSets: 4 })],
    now: T0,
    force: true,
  })
  near(sets.effects.exercises.lift.muscle, -(sets.upperMax * 0.12), 1e-6, "strength muscle loss")
  near(sets.effects.exercises.lift.liver, 0, 1e-9, "strength does not touch liver")

  const zone = run({
    exercises: [ex(T0, { id: "z2", kind: "other", durationMin: 30, zone: 2 })],
    now: T0 + 0.5 * H,
    force: true,
  })
  near(zone.effects.exercises.z2.liver, -4, 1e-6, "zone 2 liver")
  near(zone.effects.exercises.z2.muscle, -5.5, 1e-6, "zone 2 muscle")

  const hidden = run({ meals: [meal(T0, { id: "early", carbs: 90 })], now: T0 + 3 * H })
  assert(!hidden.ready && Object.keys(hidden.effects.meals).length === 0, "short history has no effects")

  const half = hoursOf({ carbs: 90 }) / 2
  const cut = run({ meals: [meal(T0, { id: "half", carbs: 90 })], now: T0 + half * H, force: true })
  near(cut.effects.meals.half.liver, 9, 0.05, "only the elapsed half of the window counts")
  near(cut.effects.meals.half.absorbHours, 3.44, 1e-9, "assigned window stays 3.44h")
}

function checkMealChips() {
  const logged = meal(T0, { id: "fresh", carbs: 90 })
  const just = run({ meals: [logged], now: T0, force: true })
  const done = run({ meals: [logged], now: T0 + hoursOf({ carbs: 90 }) * H, force: true })
  near(just.liver, 63, 1e-6, "a meal logged now does not move the liver bubble")
  near(just.effects.meals.fresh.liver, 0, 1e-9, "elapsed credit is still zero at the logged minute")
  near(just.mealChips.fresh.liver, done.effects.meals.fresh.liver, 1e-6, "chip matches the finished window")
  near(just.mealChips.fresh.muscle, done.effects.meals.fresh.muscle, 1e-6, "muscle chip matches the finished window")
  near(done.liver, 81, 0.05, "after the window the bubble includes the meal")
  near(just.mealChips.fresh.absorbHours, done.effects.meals.fresh.absorbHours, 1e-9, "digest hours stay on the chip")
  assert(just.series.every((sample) => sample.at <= T0), "projection does not extend the chart")
  assert(just.effects.resting.length === 0, "projection does not add basal rows")

  const walk = ex(T0, { id: "walk", kind: "neat", durationMin: 30 })
  const moving = run({
    meals: [meal(T0, { id: "eat", carbs: 90 })],
    exercises: [walk],
    now: T0 + 0.25 * H,
    force: true,
  })
  const finished = run({
    meals: [meal(T0, { id: "eat", carbs: 90 })],
    exercises: [walk],
    now: T0 + hoursOf({ carbs: 90 }) * H,
    force: true,
  })
  near(moving.effects.exercises.walk.liver, -0.25, 1e-6, "exercise chip stays on elapsed time")
  near(finished.effects.exercises.walk.liver, -0.5, 1e-6, "exercise chip grows only as time passes")
  near(moving.mealChips.eat.liver, finished.mealChips.eat.liver, 1e-6, "open meal chip is still the final total")
  assert(Math.abs(moving.liver - finished.liver) > 1, "bubble stays on the current liver")
}

function checkShares() {
  const hours60 = hoursOf({ carbs: 60 })
  const light = settings({
    bodyWeightKg: 62,
    coefficients: { ...defaultSettings().coefficients, startMuscle: 0 },
  })
  const rest = run({
    meals: [meal(T0, { id: "rest", carbs: 60 })],
    settings: light,
    now: T0 + hours60 * H,
    force: true,
  })
  const burn60 = ((62 * 1.2 * 0.7) / 4) * hours60
  const chip = rest.effects.meals.rest
  near(chip.liver, 12, 0.2, "60g carbs at rest send about 12g to the liver")
  near(chip.burnG, burn60, 0.2, "62kg burns about 39g over the 60g meal")
  near(chip.muscle, 60 - 12 - burn60, 0.2, "60g carbs at rest leave about 9g for muscle")
  near(chip.fatG, 0, 1e-6, "60g carbs at rest store no fat")
  near(chip.liver + chip.burnG + chip.muscle + chip.fatG, 60, 0.05, "60g meal conserves its carbs")
  near(hours60, 3, 0.1, "60g digestion is about 3 hours")

  const openLiver = settings({ coefficients: { ...defaultSettings().coefficients, startLiver: 0 } })
  const bigger = run({
    meals: [meal(T0, { id: "big", carbs: 139 })],
    settings: openLiver,
    now: T0 + hoursOf({ carbs: 139 }) * H,
    force: true,
  })
  near(bigger.effects.meals.big.liver, 27.8, 0.4, "139g sends about 28g to the liver")
  assert(
    bigger.effects.meals.big.liver <= 7 * hoursOf({ carbs: 139 }) + 0.05,
    "139g liver credit stays under the 7g/h ceiling",
  )

  const feast = run({
    meals: [meal(T0, { id: "feast", carbs: 280 })],
    settings: settings({ coefficients: { ...defaultSettings().coefficients, startMuscle: 0.99 } }),
    now: T0 + hoursOf({ carbs: 280 }) * H,
    force: true,
  })
  assert(feast.effects.meals.feast.fatG > 0, "a 280g meal with a nearly full muscle stores some fat")

  const emptyPools = settings({
    coefficients: { ...defaultSettings().coefficients, startLiver: 0, startMuscle: 0 },
  })
  const hugeHours = 8
  const quiet = run({
    meals: [meal(T0, { id: "huge", carbs: 600 })],
    settings: emptyPools,
    now: T0 + hugeHours * H,
    force: true,
  })
  const lifting = run({
    meals: [meal(T0, { id: "huge", carbs: 600 })],
    exercises: [ex(T0, { kind: "strength" })],
    settings: emptyPools,
    now: T0 + hugeHours * H,
    force: true,
  })
  near(quiet.effects.meals.huge.muscle, 70 * 0.5 * hugeHours, 1, "rest muscle cap is 0.5 g/kg/h")
  assert(
    lifting.effects.meals.huge.muscle > quiet.effects.meals.huge.muscle + 50,
    "training window raises the muscle cap to 1.2 g/kg/h",
  )

  const pair = run({
    meals: [meal(T0, { id: "a", carbs: 60 }), meal(T0, { id: "b", carbs: 60 })],
    settings: light,
    now: T0 + hours60 * H,
    force: true,
  })
  near(pair.effects.meals.a.burnG, burn60 / 2, 0.3, "shared burn splits evenly across two equal meals")
  near(pair.effects.meals.a.burnG + pair.effects.meals.b.burnG, burn60, 0.3, "two meals share one burn budget")
}

function checkAbsorbFormula() {
  const c = defaultSettings().coefficients
  const whey = { protein: 24, fat: 1.5, carbs: 3 }
  const wheyHours = absorbHoursOf(whey, c)
  near(wheyHours, 2.486, 1e-9, "whey 24p/1.5f/3c is about 2.5h")
  assert(formatAbsorbHours(wheyHours) === "消化 2.5 小時", "whey chip rounds to 2.5")
  const wheyRun = run({ meals: [meal(T0, { id: "whey", ...whey })], now: T0 + 4 * H, force: true })
  near(wheyRun.effects.meals.whey.absorbHours, wheyHours, 1e-9, "record uses the whey window")
  const wheyHoursByEnd = new Map(wheyRun.effects.resting.map((hour) => [hour.at, hour]))
  assert(wheyHoursByEnd.get(T0 + H)?.digesting === true, "whey hour 1 is digesting")
  assert(wheyHoursByEnd.get(T0 + 2 * H)?.digesting === true, "whey hour 2 is digesting")
  assert(wheyHoursByEnd.get(T0 + 4 * H)?.digesting === false, "whey hour 4 is fasting")

  const lowFat = absorbHoursOf({ protein: 0, fat: 0, carbs: 150 }, c)
  near(lowFat, 4.4, 1e-9, "600 kcal low-fat meal is 4.4h")
  assert(formatAbsorbHours(lowFat) === "消化 4.4 小時", "600 kcal chip")

  const highFat = absorbHoursOf({ protein: 0, fat: 80, carbs: 320 }, c)
  near(highFat, 8, 1e-9, "2000 kcal high-fat meal caps at 8h")
  assert(formatAbsorbHours(highFat) === "消化 8.0 小時", "capped chip keeps one decimal")

  const borderline = absorbHoursOf({ protein: 0, fat: 7, carbs: 29.25 }, c)
  near(borderline, 3.72, 1e-9, "fat share of exactly 35% adds an hour")
  const empty = absorbHoursOf({ protein: 0, fat: 0, carbs: 0 }, c)
  near(empty, 2, 1e-9, "zero kcal meal stays at the 2h floor")

  const stale = {
    ...c,
    proteinHours: 8,
    absorbHoursLean: 3,
    absorbHoursFat: 4,
    fatThresholdG: 10,
  }
  near(absorbHoursOf(whey, stale), wheyHours, 1e-9, "old absorption keys do not change the window")
}

function checkSeries() {
  const result = run({
    meals: [meal(T0, { carbs: 40 }), meal(T0 + H), meal(T0 + 2 * H)],
    now: T0 + 30 * H,
  })
  assert(result.ready, "series history ready")
  assert(result.series.length > 200, "about 5-minute samples across a day")
  const first = result.series[0]
  const last = result.series[result.series.length - 1]
  assert(first.at >= T0 + 6 * H - 1, "series stays inside the last 24 hours")
  near(last.at, T0 + 30 * H, 1, "series ends at now")
  near(last.liver, result.liver, 1e-6, "last liver sample matches the pool")
  near(last.muscle, result.muscle, 1e-6, "last muscle sample matches the pool")
  let maxGap = 0
  for (let i = 1; i < result.series.length; i += 1) {
    maxGap = Math.max(maxGap, result.series[i].at - result.series[i - 1].at)
  }
  assert(maxGap <= 5 * 60 * 1000 + 1, "samples are no farther apart than one sim step")
  const hidden = run({ meals: [meal(T0, { carbs: 40 })], now: T0 + 3 * H })
  assert(hidden.series.length === 0, "short history has no series")
}

function checkIntegratedAdvice() {
  const result = run({ meals: [meal(T0), meal(T0 + H), meal(T0 + 2 * H)], now: T0 + 25 * H })
  assert(result.ready, "advice history ready")
  near(result.liver, 63 * Math.pow(1 - DECAY, 21), 1e-2, "21h fast after three empty meals")
  assert(result.suggestion.code === "liverLow", "low liver advice")
  assert(result.suggestion.text === SUGGEST.liverLow, "low liver copy")
}

checkBasalSetting()
checkFields()
checkTime()
checkReadiness()
checkInstant()
checkMeals()
checkActivity()
checkFastAndFull()
checkSuggestions()
checkEffects()
checkMealChips()
checkShares()
checkAbsorbFormula()
checkRestingHours()
checkSeries()
checkIntegratedAdvice()
console.log("sim checks passed")
