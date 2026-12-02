import { mergeCoefficients } from "./defaults"
import { addCalendarDays, dayKey } from "./time"
import type { Coefficients, Exercise, Meal, PublicSettings } from "./types"

/**
 * Glycogen replay. Nothing is stored: every page load walks the log again.
 *
 * Time advances in steps of `stepMin` (default 5 minutes) from the earliest
 * entry to `now`. A step is cut when a strength session falls inside it, so
 * the loss lands on the logged minute.
 *
 * Inside each slice, in order:
 * 1. Carbs and protein-derived glucose share one absorption window:
 *    2h + kcal/250, plus 1h when fat is at least 35% of kcal, clamped to 2–8h.
 *    Inside that window the carbs are conserved: 20% to the liver (plus any
 *    protein glucose), then a resting burn, then muscle, then a higher burn
 *    up to that meal's remaining expenditure, and whatever is still left
 *    becomes fat. Each meal burns its carb-kcal share of one shared hourly
 *    expenditure, clamped to 30–80%, and the first burn cannot take more
 *    than 60% of the carbs left after the liver. Caps drop only what cannot fit.
 * 2. Resting liver output keeps a fraction (1 - liverDecayPerH) ^ hours
 *    of the liver the step started with. While meals are absorbing, that
 *    rate is scaled by how much glucose is coming in: carbs per hour plus
 *    proteinGlucoseFrac times protein per hour. At or above
 *    digestGlucoseThresholdGPerH the decay pauses. Fat alone does not.
 * 3. NEAT and zone work subtract across their duration.
 * 4. Pools clamp to [0, max].
 * Strength sessions between slices subtract a percent of that pool's current
 * glycogen. Zero sets remove nothing, even if 力竭 is checked.
 */

const HOUR = 3_600_000

export const SUGGEST = {
  train: "訓練後48小時內，趁機補充碳水和蛋白質。",
  liverLow: "肝糖很低，建議盡快補充優質碳水。",
  liverMid: "肝糖偏低，注意補充優質碳水。",
  full: "糖原滿了，建議活動一下，下餐可以低碳。",
  ok: "水位正常，營養均衡正常吃飯即可。",
} as const

export type SuggestionCode = "train" | "liverLow" | "liverMid" | "full" | "ok" | "needData"

export type Suggestion = { code: SuggestionCode; text: string }

export type PoolEffect = { liver: number; muscle: number }

export type MealEffect = PoolEffect & {
  absorbHours: number
  /** Carbs oxidized while this meal was absorbing, including the extra burn. */
  burnG: number
  /** Carbs that did not fit in liver, burn, or muscle. */
  fatG: number
  /** Protein glucose that actually entered the liver. Not part of the carb total. */
  liverProteinG: number
}

/** Resting liver grams over the clock hour that ends at `at` (negative or zero). */
export type RestingHour = { at: number; liver: number; digesting: boolean }

/** Grams each record added (meals) or removed (exercise). Resting liver output is `resting`, not mixed into meals. */
export type SimEffects = {
  meals: Record<string, MealEffect>
  exercises: Record<string, PoolEffect>
  resting: RestingHour[]
  /** Carbs stored as fat, summed by Taipei calendar day. Not shown as its own list. */
  toFatByDay: Record<string, number>
}

/** Pool grams at one moment of the replay. `muscle` is upper plus lower. */
export type LevelSample = { at: number; liver: number; muscle: number }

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
  effects: SimEffects
  /**
   * Meal liver/muscle once every absorption window open at `now` has finished.
   * Record chips use this. Pools, the chart, suggestions, exercise chips and
   * basal rows stay on the real `now`.
   */
  mealChips: Record<string, MealEffect>
  /** Levels from the last 24 hours, on the sim's own steps (default 5 minutes). */
  series: LevelSample[]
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

function emptyEffects(): SimEffects {
  return { meals: {}, exercises: {}, resting: [], toFatByDay: {} }
}

/** Next UTC hour boundary strictly after `t`. Taipei hours land on the same instants. */
function nextClockHour(t: number): number {
  const rem = t % HOUR
  return rem === 0 ? t + HOUR : t - rem + HOUR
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
    effects: emptyEffects(),
    mealChips: {},
    series: [],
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

/** One absorption window for carbs and for protein-derived glucose. */
export function absorbHoursOf(meal: Pick<Meal, "protein" | "fat" | "carbs">, c: Coefficients): number {
  const protein = Math.max(0, meal.protein)
  const carbs = Math.max(0, meal.carbs)
  const fat = Math.max(0, meal.fat)
  const kcal = 4 * protein + 4 * carbs + 9 * fat
  const per = c.absorbKcalPerH > 0 ? c.absorbKcalPerH : 250
  let hours = c.absorbBaseH + (kcal > 0 ? kcal / per : 0)
  if (kcal > 0 && (fat * 9) / kcal >= c.absorbFatRatio) hours += c.absorbFatExtraH
  let lo = Number.isFinite(c.absorbMinH) ? c.absorbMinH : 2
  let hi = Number.isFinite(c.absorbMaxH) ? c.absorbMaxH : 8
  if (lo > hi) {
    const swap = lo
    lo = hi
    hi = swap
  }
  if (!Number.isFinite(hours)) hours = lo
  return Math.min(hi, Math.max(lo, hours))
}

/** Carb-kcal share of one meal, clamped to the burn-fraction settings. */
function carbBurnShare(meal: Pick<Meal, "protein" | "fat" | "carbs">, c: Coefficients): number {
  const carbs = Math.max(0, meal.carbs)
  const kcal = 4 * Math.max(0, meal.protein) + 4 * carbs + 9 * Math.max(0, meal.fat)
  let lo = Number.isFinite(c.carbBurnShareMin) ? c.carbBurnShareMin : 0.3
  let hi = Number.isFinite(c.carbBurnShareMax) ? c.carbBurnShareMax : 0.8
  if (lo > hi) {
    const swap = lo
    lo = hi
    hi = swap
  }
  const raw = kcal > 0 ? (4 * carbs) / kcal : lo
  if (!Number.isFinite(raw)) return lo
  return Math.min(hi, Math.max(lo, raw))
}

export type MealSettlement = {
  mealId: string
  at: number
  name: string
  /** Liver grams from this meal's carbs, after the protein glucose is taken out. */
  liverCarbG: number
  muscleG: number
  burnG: number
  fatG: number
  proteinLiverG: number
}

/** Finished meals only. Still-open windows are omitted. Not stored. */
export function mealSettlements(meals: Meal[], effects: Record<string, MealEffect>, now: number): MealSettlement[] {
  const out: MealSettlement[] = []
  for (const meal of meals) {
    const effect = effects[meal.id]
    if (!effect) continue
    const at = Date.parse(meal.time)
    if (!Number.isFinite(at)) continue
    const end = at + effect.absorbHours * HOUR
    if (end > now) continue
    const note = meal.note?.trim()
    out.push({
      mealId: meal.id,
      at: end,
      name: note ? note : "飲食",
      liverCarbG: effect.liver - effect.liverProteinG,
      muscleG: effect.muscle,
      burnG: effect.burnG,
      fatG: effect.fatG,
      proteinLiverG: effect.liverProteinG,
    })
  }
  return out
}

/** Glycogen plus its bound water, kilograms. Four grams of mass per gram of glycogen. */
export function glycogenWaterKg(liverG: number, muscleG: number): number {
  const grams = Math.max(0, liverG) + Math.max(0, muscleG)
  return (grams * 4) / 1000
}

/** Carb-to-fat grams on the Taipei day of `now` and the previous six days. */
export function recentFatGrams(toFatByDay: Record<string, number>, now: number, days = 7): number {
  if (!(days > 0) || !Number.isFinite(now)) return 0
  const today = dayKey(new Date(now).toISOString())
  let sum = 0
  for (let ago = 0; ago < days; ago += 1) {
    const grams = toFatByDay[addCalendarDays(today, -ago)]
    if (grams > 0) sum += grams
  }
  return sum
}

export function formatAbsorbHours(hours: number): string {
  const rounded = Number.isFinite(hours) ? Math.round(hours * 10) / 10 : 0
  return `消化 ${rounded.toFixed(1)} 小時`
}

function absorptionWindows(meal: TimedMeal, c: Coefficients): Array<[number, number]> {
  return [[meal.at, meal.at + absorbHoursOf(meal, c) * HOUR]]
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

/** Share of liver removed over `hours` at a continuous rate of `k` per hour. */
function decayFraction(hours: number, k: number): number {
  if (!(hours > 0) || !(k > 0)) return 0
  const keep = Math.pow(Math.max(0, 1 - k), hours)
  return Number.isFinite(keep) ? 1 - keep : 1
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

function inTrainingWindow(
  ex: { kind: string; at: number; durationMin?: number },
  t: number,
  c: Coefficients,
): boolean {
  if (!(ex.at <= t)) return false
  const age = t - ex.at
  if (ex.kind === "strength") return age <= c.trainedWindowH * HOUR
  if (ex.kind === "other" && (ex.durationMin ?? 0) > c.cardioTriggerMin) {
    return age <= c.cardioWindowH * HOUR
  }
  return false
}

function trainedAt(exercises: TimedExercise[], t: number, c: Coefficients): boolean {
  return exercises.some((ex) => inTrainingWindow(ex, t, c))
}

export function pickSuggestion(input: {
  liver: number
  liverMax: number
  muscle: number
  muscleMax: number
  exercises: Array<{ kind: string; at: number; durationMin?: number }>
  now: number
  coefficients: Coefficients
}): Suggestion {
  const c = input.coefficients
  const liverPct = input.liverMax > 0 ? input.liver / input.liverMax : 0
  const musclePct = input.muscleMax > 0 ? input.muscle / input.muscleMax : 0
  const recent = input.exercises.some((ex) => inTrainingWindow(ex, input.now, c))
  if (recent && musclePct < c.sugMuscleBelow) return { code: "train", text: SUGGEST.train }
  if (liverPct < c.sugLiverLow) return { code: "liverLow", text: SUGGEST.liverLow }
  if (liverPct <= c.sugLiverMid) return { code: "liverMid", text: SUGGEST.liverMid }
  if (liverPct > c.sugFull && musclePct > c.sugFull) return { code: "full", text: SUGGEST.full }
  return { code: "ok", text: SUGGEST.ok }
}

function replay(
  meals: TimedMeal[],
  exercises: TimedExercise[],
  c: Coefficients,
  caps: Caps,
  now: number,
): { pools: Pools; effects: SimEffects; series: LevelSample[] } {
  const start = Math.min(...meals.map((m) => m.at), ...exercises.map((e) => e.at))
  const state: Pools = {
    liver: caps.liverMax * c.startLiver,
    upper: caps.upperMax * c.startMuscle,
    lower: caps.lowerMax * c.startMuscle,
  }
  const effects = emptyEffects()
  const resting = new Map<number, { loss: number; fastingMs: number }>()
  const creditResting = (g0: number, g1: number, pieceLoss: number, countsAsFasting: boolean) => {
    if (!(g1 > g0)) return
    const span = g1 - g0
    let h = nextClockHour(g0)
    while (h - HOUR < g1) {
      const seg0 = Math.max(g0, h - HOUR)
      const seg1 = Math.min(g1, h)
      if (seg1 > seg0 && h <= now) {
        const row = resting.get(h) ?? { loss: 0, fastingMs: 0 }
        const share = (seg1 - seg0) / span
        row.loss += pieceLoss * share
        if (countsAsFasting) row.fastingMs += seg1 - seg0
        resting.set(h, row)
      }
      h += HOUR
    }
  }
  const windowStart = now - 24 * HOUR
  const series: LevelSample[] = []
  const sample = (at: number) => {
    if (!Number.isFinite(at) || at < windowStart || at > now) return
    const muscle = state.upper + state.lower
    const last = series[series.length - 1]
    if (last && Math.abs(last.at - at) < 0.5) {
      last.at = at
      last.liver = state.liver
      last.muscle = muscle
      return
    }
    series.push({ at, liver: state.liver, muscle })
  }
  for (const meal of meals) {
    if (meal.at < start || meal.at > now) continue
    effects.meals[meal.id] = {
      liver: 0,
      muscle: 0,
      absorbHours: absorbHoursOf(meal, c),
      burnG: 0,
      fatG: 0,
      liverProteinG: 0,
    }
  }
  for (const ex of exercises) {
    if (ex.at < start || ex.at > now) continue
    effects.exercises[ex.id] = { liver: 0, muscle: 0 }
  }

  const windows: Array<[number, number]> = []
  for (const meal of meals) {
    for (const window of absorptionWindows(meal, c)) windows.push(window)
  }

  const applyStrength = (ex: TimedExercise) => {
    const lostUpper = state.upper * lossFraction(ex.upperSets, ex.upperFailure, c)
    const lostLower = state.lower * lossFraction(ex.lowerSets, ex.lowerFailure, c)
    state.upper -= lostUpper
    state.lower -= lostLower
    clampPools(state, caps)
    const bucket = effects.exercises[ex.id]
    if (bucket) bucket.muscle -= lostUpper + lostLower
  }

  const integrate = (t0: number, t1: number) => {
    if (!(t1 > t0)) return
    const liverAtStart = state.liver
    const dtH = (t1 - t0) / HOUR
    const mid = t0 + (t1 - t0) / 2
    const gaps = fastingPieces(t0, t1, windows)
    let fastingH = 0
    for (const [g0, g1] of gaps) fastingH += (g1 - g0) / HOUR
    const digestH = Math.max(0, dtH - fastingH)
    const slices: Array<{ id: string; carb: number; liverCarb: number; liverProtein: number; burnFrac: number }> = []
    for (const meal of meals) {
      const windowH = absorbHoursOf(meal, c)
      const ovH = overlap(t0, t1, meal.at, meal.at + windowH * HOUR) / HOUR
      let mealCarb = 0
      let mealProtein = 0
      if (ovH > 0 && windowH > 0) {
        if (meal.carbs > 0) mealCarb = meal.carbs * (ovH / windowH)
        if (meal.carbs < c.proteinCarbBelowG && meal.protein > 0) {
          mealProtein = meal.protein * c.proteinGPerG * (ovH / windowH)
        }
      }
      if (mealCarb > 0 || mealProtein > 0) {
        slices.push({
          id: meal.id,
          carb: mealCarb,
          liverCarb: mealCarb * c.restLiverFrac,
          liverProtein: mealProtein,
          burnFrac: carbBurnShare(meal, c),
        })
      }
    }
    let desiredLiver = 0
    for (const slice of slices) desiredLiver += slice.liverCarb + slice.liverProtein
    const roomL = Math.max(0, caps.liverMax - state.liver)
    const takeL = Math.min(desiredLiver, c.liverUptakeGPerH * digestH, roomL)
    const liverScale = desiredLiver > 0 ? takeL / desiredLiver : 0
    const remain = slices.map((slice) => Math.max(0, slice.carb - slice.liverCarb * liverScale))
    let remainSum = 0
    for (const grams of remain) remainSum += grams
    for (const slice of slices) {
      const bucket = effects.meals[slice.id]
      if (bucket) {
        bucket.liver += (slice.liverCarb + slice.liverProtein) * liverScale
        bucket.liverProteinG += slice.liverProtein * liverScale
      }
    }
    const gramPerHour = (caps.weight * Math.max(0, c.restKcalPerKgH)) / 4
    const gramBudget = gramPerHour * digestH
    const baseBurned = remain.map((grams, i) => {
      if (!(remainSum > 0) || !(grams > 0)) return 0
      const wanted = gramBudget * (grams / remainSum) * slices[i].burnFrac
      const cap = Math.max(0, c.baseBurnRemainFrac) * grams
      return Math.min(grams, wanted, cap)
    })
    const afterBurn = remain.map((grams, i) => Math.max(0, grams - baseBurned[i]))
    let afterSum = 0
    for (const grams of afterBurn) afterSum += grams
    const gapU = Math.max(0, caps.upperMax - state.upper)
    const gapL = Math.max(0, caps.lowerMax - state.lower)
    const gap = gapU + gapL
    const muscleRate = trainedAt(exercises, mid, c) ? c.muscleUptakeGPerKgH : c.restMuscleUptakeGPerKgH
    const takeM = Math.min(afterSum, caps.weight * Math.max(0, muscleRate) * digestH, gap)
    const still = afterBurn.map((grams) => {
      const stored = afterSum > 0 ? takeM * (grams / afterSum) : 0
      return Math.max(0, grams - stored)
    })
    const extraBurned = still.map((grams, i) => {
      if (!(grams > 0) || !(remainSum > 0)) return 0
      const cap = gramBudget * (remain[i] / remainSum) * Math.max(0, 1 - slices[i].burnFrac)
      return Math.min(grams, cap)
    })
    const day = dayKey(new Date(t0).toISOString())
    for (let i = 0; i < slices.length; i += 1) {
      const bucket = effects.meals[slices[i].id]
      if (!bucket) continue
      const fat = Math.max(0, still[i] - extraBurned[i])
      bucket.burnG += baseBurned[i] + extraBurned[i]
      bucket.fatG += fat
      bucket.muscle += afterSum > 0 ? takeM * (afterBurn[i] / afterSum) : 0
      if (fat > 0) effects.toFatByDay[day] = (effects.toFatByDay[day] ?? 0) + fat
    }
    let addU = 0
    let addL = 0
    if (takeM > 0 && gap > 0) {
      addU = takeM * (gapU / gap)
      addL = takeM * (gapL / gap)
    }

    let liverLoss = 0
    const decayCuts = [t0, t1]
    for (const meal of meals) {
      const windowEnd = meal.at + absorbHoursOf(meal, c) * HOUR
      if (meal.at > t0 && meal.at < t1) decayCuts.push(meal.at)
      if (windowEnd > t0 && windowEnd < t1) decayCuts.push(windowEnd)
    }
    decayCuts.sort((a, b) => a - b)
    for (let cut = 0; cut < decayCuts.length - 1; cut += 1) {
      const g0 = decayCuts[cut]
      const g1 = decayCuts[cut + 1]
      if (!(g1 > g0)) continue
      const mid = g0 + (g1 - g0) / 2
      let glucosePerH = 0
      let digesting = false
      for (const meal of meals) {
        const windowH = absorbHoursOf(meal, c)
        const windowEnd = meal.at + windowH * HOUR
        if (!(windowH > 0) || mid < meal.at || mid >= windowEnd) continue
        digesting = true
        glucosePerH += Math.max(0, meal.carbs) / windowH
        glucosePerH += Math.max(0, c.proteinGlucoseFrac) * (Math.max(0, meal.protein) / windowH)
      }
      const threshold = c.digestGlucoseThresholdGPerH
      let scale = 1
      if (digesting) {
        if (glucosePerH > 0 && !(threshold > 0)) scale = 0
        else if (threshold > 0) scale = Math.max(0, 1 - glucosePerH / threshold)
      }
      const pieceH = (g1 - g0) / HOUR
      const pieceLoss = liverAtStart * decayFraction(pieceH, c.liverDecayPerH * scale)
      liverLoss += pieceLoss
      if (pieceLoss > 0) creditResting(g0, g1, pieceLoss, !digesting)
    }
    let muscleLoss = 0
    for (const ex of exercises) {
      if (ex.kind === "strength") continue
      const dur = ex.durationMin * 60 * 1000
      const ovH = overlap(t0, t1, ex.at, ex.at + dur) / HOUR
      if (ovH <= 0) continue
      const bucket = effects.exercises[ex.id]
      if (ex.kind === "neat") {
        const loss = c.neatLiverGPerH * ovH
        liverLoss += loss
        if (bucket) bucket.liver -= loss
      } else if (ex.kind === "other") {
        const z = zoneRates(ex.zone, c)
        const lossL = z.liver * ovH
        const lossM = z.muscle * ovH
        liverLoss += lossL
        muscleLoss += lossM
        if (bucket) {
          bucket.liver -= lossL
          bucket.muscle -= lossM
        }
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
  if (start >= windowStart) sample(start)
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
      sample(queue[i].at)
      i += 1
      continue
    }
    if (t >= now) break
    let tEnd = Math.min(t + stepMs, now)
    if (i < queue.length && queue[i].at < tEnd) tEnd = queue[i].at
    if (!(tEnd > t)) break
    if (t < windowStart && tEnd >= windowStart) sample(windowStart)
    integrate(t, tEnd)
    sample(tEnd)
    t = tEnd
  }
  const hours: RestingHour[] = []
  for (let h = nextClockHour(start); h <= now; h += HOUR) {
    const row = resting.get(h) ?? { loss: 0, fastingMs: 0 }
    const fastingH = row.fastingMs / HOUR
    const potential = caps.liverMax * decayFraction(fastingH, c.liverDecayPerH)
    const digesting = fastingH <= 0 || (caps.liverMax > 0 && potential < 0.5)
    hours.push({ at: h, liver: -row.loss, digesting })
  }
  effects.resting = hours
  return { pools: state, effects, series }
}

/** Latest moment a meal logged by `now` is still absorbing. */
function absorptionHorizon(meals: TimedMeal[], c: Coefficients, now: number): number {
  let end = now
  for (const meal of meals) {
    const at = meal.at + absorbHoursOf(meal, c) * HOUR
    if (at > end) end = at
  }
  return end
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
  const replayed = replay(meals, exercises, c, caps, input.now)
  const state = replayed.pools
  const muscle = state.upper + state.lower
  const horizon = absorptionHorizon(meals, c, input.now)
  const mealChips =
    horizon > input.now ? replay(meals, exercises, c, caps, horizon).effects.meals : replayed.effects.meals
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
    effects: replayed.effects,
    mealChips,
    series: replayed.series,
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
