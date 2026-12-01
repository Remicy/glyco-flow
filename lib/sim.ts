import { mergeCoefficients } from "./defaults"
import type { Coefficients, Exercise, Meal, PublicSettings } from "./types"

/**
 * Glycogen replay. Nothing is stored: every page load walks the log again.
 *
 * Time advances in steps of `stepMin` (default 5 minutes) from the earliest
 * entry to `now`. A step is cut when a strength session falls inside it, so
 * the loss lands on the logged minute.
 *
 * Inside each slice, in order:
 * 1. Carbs and protein-derived glucose are absorbed. Caps and full pools
 *    drop the excess; it is not moved anywhere else.
 * 2. Resting liver output runs only outside meal-absorption windows, using
 *    the clock since the latest window end.
 * 3. NEAT and zone work subtract across their duration.
 * 4. Pools clamp to [0, max].
 * Strength sessions between slices subtract a percent of that pool's current
 * glycogen. Zero sets remove nothing, even if 力竭 is checked.
 */

const HOUR = 3_600_000

export const SUGGEST = {
  train: "訓練後48小時內，接下來要吃足碳水和蛋白質。",
  liverLow: "肝糖很低，建議吃一份正常的碳水。",
  liverMid: "肝糖偏低，下一餐記得有碳水。",
  full: "糖原滿了，建議活動一下，下餐可以低碳。",
  ok: "水位正常，照平常吃。",
} as const

export type SuggestionCode = "train" | "liverLow" | "liverMid" | "full" | "ok" | "needData"

export type Suggestion = { code: SuggestionCode; text: string }

export type SimResult = {
  ready: boolean
  liver: number
  upper: number
  lower: number
  liverMax: number
  upperMax: number
  lowerMax: number
  muscle: number
  muscleMax: number
  suggestion: Suggestion
}

type TimedMeal = Meal & { at: number }
type TimedExercise = Exercise & { at: number }

type Pools = { liver: number; upper: number; lower: number }

type Caps = {
  liverMax: number
  upperMax: number
  lowerMax: number
  muscleMax: number
  uR: number
  lR: number
  weight: number
}

function explainNeed(c: Coefficients): string {
  const hours = trim(c.warmupHours)
  const meals = trim(c.minMealsAfterEarliest)
  return `最早一筆紀錄要早於現在超過 ${hours} 小時，而且在那之後至少有 ${meals} 餐，才會開始估算。`
}

function trim(n: number): string {
  if (Number.isInteger(n)) return String(n)
  return String(Math.round(n * 100) / 100)
}

function emptyResult(c: Coefficients, caps: Caps | null): SimResult {
  return {
    ready: false,
    liver: 0,
    upper: 0,
    lower: 0,
    liverMax: caps?.liverMax ?? c.liverMaxG,
    upperMax: caps?.upperMax ?? 0,
    lowerMax: caps?.lowerMax ?? 0,
    muscle: 0,
    muscleMax: caps?.muscleMax ?? 0,
    suggestion: { code: "needData", text: explainNeed(c) },
  }
}

function stamp<T extends { time: string }>(items: T[], now: number): Array<T & { at: number }> {
  const out: Array<T & { at: number }> = []
  for (const item of items) {
    const at = Date.parse(item.time)
    if (!Number.isNaN(at) && at <= now) out.push({ ...item, at })
  }
  return out
}

export function isReady(meals: Meal[], exercises: Exercise[], now: number, c: Coefficients): boolean {
  const timedMeals = stamp(meals, now)
  const timedExercises = stamp(exercises, now)
  if (timedMeals.length + timedExercises.length === 0) return false
  const earliest = Math.min(...timedMeals.map((m) => m.at), ...timedExercises.map((e) => e.at))
  if (!(now - earliest > c.warmupHours * HOUR)) return false
  const after = timedMeals.filter((m) => m.at > earliest).length
  return after >= c.minMealsAfterEarliest
}

function capacities(settings: PublicSettings, c: Coefficients): Caps {
  const u = Math.max(0, settings.upperSplit)
  const l = Math.max(0, settings.lowerSplit)
  const sum = u + l
  const uR = sum > 0 ? u / sum : 0.4
  const lR = sum > 0 ? l / sum : 0.6
  const muscleMax = Math.max(0, settings.skeletalMuscleKg) * Math.max(0, c.muscleGPerKg)
  return {
    liverMax: Math.max(0, c.liverMaxG),
    upperMax: muscleMax * uR,
    lowerMax: muscleMax * lR,
    muscleMax,
    uR,
    lR,
    weight: Math.max(0, settings.bodyWeightKg),
  }
}

function overlap(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0))
}

function carbHours(meal: TimedMeal, c: Coefficients): number {
  return meal.fat >= c.fatThresholdG ? c.absorbHoursFat : c.absorbHoursLean
}

function absorptionWindows(meal: TimedMeal, c: Coefficients): Array<[number, number]> {
  const windows: Array<[number, number]> = [[meal.at, meal.at + carbHours(meal, c) * HOUR]]
  if (meal.carbs < c.proteinCarbBelowG && meal.protein > 0) {
    windows.push([meal.at, meal.at + c.proteinHours * HOUR])
  }
  return windows
}

function fastingPieces(a0: number, a1: number, windows: Array<[number, number]>): Array<[number, number]> {
  const parts: Array<[number, number]> = []
  for (const [b0, b1] of windows) {
    const s = Math.max(a0, b0)
    const e = Math.min(a1, b1)
    if (e > s) parts.push([s, e])
  }
  parts.sort((x, y) => x[0] - y[0] || x[1] - y[1])
  const merged: Array<[number, number]> = []
  for (const [s, e] of parts) {
    const last = merged[merged.length - 1]
    if (!last || s > last[1]) merged.push([s, e])
    else if (e > last[1]) last[1] = e
  }
  const gaps: Array<[number, number]> = []
  let cursor = a0
  for (const [s, e] of merged) {
    if (s > cursor) gaps.push([cursor, s])
    cursor = Math.max(cursor, e)
  }
  if (cursor < a1) gaps.push([cursor, a1])
  return gaps
}

function lastEndAt(ends: number[], t: number): number | null {
  let lo = 0
  let hi = ends.length - 1
  let ans = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (ends[mid] <= t) {
      ans = mid
      lo = mid + 1
    } else hi = mid - 1
  }
  return ans < 0 ? null : ends[ans]
}

function depletionPerHour(hoursSince: number, c: Coefficients, weight: number): number {
  if (hoursSince < c.liverFast1H) return c.liverFast1 * weight
  if (hoursSince < c.liverFast2H) return c.liverFast2 * weight
  return 0
}

function zoneRates(zone: number | null, c: Coefficients): { liver: number; muscle: number } {
  switch (zone) {
    case 1:
      return { liver: c.z1Liver, muscle: c.z1Muscle }
    case 2:
      return { liver: c.z2Liver, muscle: c.z2Muscle }
    case 3:
      return { liver: c.z3Liver, muscle: c.z3Muscle }
    case 4:
      return { liver: c.z4Liver, muscle: c.z4Muscle }
    case 5:
      return { liver: c.z5Liver, muscle: c.z5Muscle }
    default:
      return { liver: 0, muscle: 0 }
  }
}

function lossFraction(sets: number, failure: boolean, c: Coefficients): number {
  if (!(sets > 0)) return 0
  const raw = failure ? sets * c.failPerSet + c.failBonus : sets * c.normalPerSet
  if (!Number.isFinite(raw) || raw <= 0) return 0
  return Math.min(c.lossCap, raw)
}

function clampPools(state: Pools, caps: Caps) {
  state.liver = Math.min(caps.liverMax, Math.max(0, state.liver))
  state.upper = Math.min(caps.upperMax, Math.max(0, state.upper))
  state.lower = Math.min(caps.lowerMax, Math.max(0, state.lower))
}

function trainedAt(exercises: TimedExercise[], t: number, c: Coefficients): boolean {
  const windowMs = c.trainedWindowH * HOUR
  return exercises.some((ex) => ex.kind === "strength" && ex.at <= t && t - ex.at <= windowMs)
}

export function pickSuggestion(input: {
  liver: number
  liverMax: number
  muscle: number
  muscleMax: number
  exercises: Array<{ kind: string; at: number }>
  now: number
  coefficients: Coefficients
}): Suggestion {
  const c = input.coefficients
  const liverPct = input.liverMax > 0 ? input.liver / input.liverMax : 0
  const musclePct = input.muscleMax > 0 ? input.muscle / input.muscleMax : 0
  const recent = input.exercises.some(
    (ex) => ex.kind === "strength" && ex.at <= input.now && input.now - ex.at <= c.trainedWindowH * HOUR,
  )
  if (recent && musclePct < c.sugMuscleBelow) return { code: "train", text: SUGGEST.train }
  if (liverPct < c.sugLiverLow) return { code: "liverLow", text: SUGGEST.liverLow }
  if (liverPct <= c.sugLiverMid) return { code: "liverMid", text: SUGGEST.liverMid }
  if (liverPct > c.sugFull && musclePct > c.sugFull) return { code: "full", text: SUGGEST.full }
  return { code: "ok", text: SUGGEST.ok }
}

function replay(meals: TimedMeal[], exercises: TimedExercise[], c: Coefficients, caps: Caps, now: number): Pools {
  const start = Math.min(...meals.map((m) => m.at), ...exercises.map((e) => e.at))
  const state: Pools = {
    liver: caps.liverMax * c.startLiver,
    upper: caps.upperMax * c.startMuscle,
    lower: caps.lowerMax * c.startMuscle,
  }

  const windows: Array<[number, number]> = []
  const ends: number[] = []
  for (const meal of meals) {
    for (const window of absorptionWindows(meal, c)) {
      windows.push(window)
      ends.push(window[1])
    }
  }
  ends.sort((a, b) => a - b)

  const applyStrength = (ex: TimedExercise) => {
    state.upper -= state.upper * lossFraction(ex.upperSets, ex.upperFailure, c)
    state.lower -= state.lower * lossFraction(ex.lowerSets, ex.lowerFailure, c)
    clampPools(state, caps)
  }

  const integrate = (t0: number, t1: number) => {
    if (!(t1 > t0)) return
    const dtH = (t1 - t0) / HOUR
    const mid = t0 + (t1 - t0) / 2
    let carbGrams = 0
    let proteinGlucose = 0
    for (const meal of meals) {
      const windowH = carbHours(meal, c)
      const ovH = overlap(t0, t1, meal.at, meal.at + windowH * HOUR) / HOUR
      if (ovH > 0 && meal.carbs > 0) carbGrams += meal.carbs * (ovH / windowH)
      if (meal.carbs < c.proteinCarbBelowG && meal.protein > 0) {
        const ovP = overlap(t0, t1, meal.at, meal.at + c.proteinHours * HOUR) / HOUR
        if (ovP > 0) proteinGlucose += meal.protein * c.proteinGPerG * (ovP / c.proteinHours)
      }
    }
    const muscleFrac = trainedAt(exercises, mid, c) ? c.trainedMuscleFrac : c.restMuscleFrac
    const desiredLiver = carbGrams * c.restLiverFrac + proteinGlucose
    const desiredMuscle = carbGrams * muscleFrac
    const roomL = Math.max(0, caps.liverMax - state.liver)
    const gapU = Math.max(0, caps.upperMax - state.upper)
    const gapL = Math.max(0, caps.lowerMax - state.lower)
    const takeL = Math.min(desiredLiver, c.liverUptakeGPerH * dtH, roomL)
    const gap = gapU + gapL
    const takeM = Math.min(desiredMuscle, c.muscleUptakeGPerKgH * caps.weight * dtH, gap)
    let addU = 0
    let addL = 0
    if (takeM > 0 && gap > 0) {
      addU = takeM * (gapU / gap)
      addL = takeM * (gapL / gap)
    }

    let liverLoss = 0
    for (const [g0, g1] of fastingPieces(t0, t1, windows)) {
      const end = lastEndAt(ends, g0)
      if (end === null) continue
      const hoursSince = (g0 - end) / HOUR
      liverLoss += depletionPerHour(hoursSince, c, caps.weight) * ((g1 - g0) / HOUR)
    }
    let muscleLoss = 0
    for (const ex of exercises) {
      if (ex.kind === "strength") continue
      const dur = ex.durationMin * 60 * 1000
      const ovH = overlap(t0, t1, ex.at, ex.at + dur) / HOUR
      if (ovH <= 0) continue
      if (ex.kind === "neat") liverLoss += c.neatLiverGPerH * ovH
      else if (ex.kind === "other") {
        const z = zoneRates(ex.zone, c)
        liverLoss += z.liver * ovH
        muscleLoss += z.muscle * ovH
      }
    }

    state.liver = state.liver + takeL - liverLoss
    state.upper = state.upper + addU - muscleLoss * caps.uR
    state.lower = state.lower + addL - muscleLoss * caps.lR
    clampPools(state, caps)
  }

  const strengths = exercises
    .filter((ex) => ex.kind === "strength" && ex.at >= start && ex.at <= now)
    .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
  for (const ex of strengths) {
    if (ex.at === start) applyStrength(ex)
  }
  const queue = strengths.filter((ex) => ex.at > start)
  const stepMs = c.stepMin * 60 * 1000
  const maxIter = Math.ceil(Math.max(0, now - start) / stepMs) + queue.length + 8
  let t = start
  let i = 0
  let guard = 0
  while (t < now || i < queue.length) {
    if (++guard > maxIter) break
    if (i < queue.length && queue[i].at === t) {
      applyStrength(queue[i])
      i += 1
      continue
    }
    if (t >= now) break
    let tEnd = Math.min(t + stepMs, now)
    if (i < queue.length && queue[i].at < tEnd) tEnd = queue[i].at
    if (!(tEnd > t)) break
    integrate(t, tEnd)
    t = tEnd
  }
  return state
}

export function simulate(input: {
  meals: Meal[]
  exercises: Exercise[]
  settings: PublicSettings
  now: number
  /** Compute even when the history is still too short to show. */
  force?: boolean
}): SimResult {
  const c = mergeCoefficients(input.settings.coefficients)
  const caps = capacities(input.settings, c)
  const meals = stamp(input.meals, input.now)
  const exercises = stamp(input.exercises, input.now)
  const ready = isReady(input.meals, input.exercises, input.now, c)
  if (meals.length + exercises.length === 0 || (!ready && !input.force)) {
    return emptyResult(c, caps)
  }
  const state = replay(meals, exercises, c, caps, input.now)
  const muscle = state.upper + state.lower
  return {
    ready,
    liver: state.liver,
    upper: state.upper,
    lower: state.lower,
    liverMax: caps.liverMax,
    upperMax: caps.upperMax,
    lowerMax: caps.lowerMax,
    muscle,
    muscleMax: caps.muscleMax,
    suggestion: ready
      ? pickSuggestion({
          liver: state.liver,
          liverMax: caps.liverMax,
          muscle,
          muscleMax: caps.muscleMax,
          exercises,
          now: input.now,
          coefficients: c,
        })
      : { code: "needData", text: explainNeed(c) },
  }
}
