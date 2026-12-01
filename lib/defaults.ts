import type { Coefficients, CoeffField, PublicSettings } from "./types"

export const DEFAULT_BODY = {
  bodyWeightKg: 70,
  skeletalMuscleKg: 30,
  upperSplit: 0.4,
  lowerSplit: 0.6,
}

export const DEFAULT_COEFFICIENTS: Coefficients = {
  liverMaxG: 90,
  muscleGPerKg: 15,
  startLiver: 0.7,
  startMuscle: 1,
  warmupHours: 24,
  minMealsAfterEarliest: 2,
  fatThresholdG: 10,
  absorbHoursFat: 4,
  absorbHoursLean: 3,
  restLiverFrac: 0.2,
  restMuscleFrac: 0.15,
  trainedMuscleFrac: 0.5,
  trainedWindowH: 48,
  liverUptakeGPerH: 7,
  muscleUptakeGPerKgH: 1.2,
  proteinGPerG: 0.17,
  proteinCarbBelowG: 20,
  proteinHours: 8,
  liverFast1: 0.042,
  liverFast1H: 22,
  liverFast2: 0.017,
  liverFast2H: 46,
  failPerSet: 0.06,
  failBonus: 0.06,
  normalPerSet: 0.03,
  lossCap: 0.5,
  neatLiverGPerH: 1,
  z1Liver: 1,
  z1Muscle: 0,
  z2Liver: 8,
  z2Muscle: 11,
  z3Liver: 17,
  z3Muscle: 36,
  z4Liver: 20,
  z4Muscle: 61,
  z5Liver: 22,
  z5Muscle: 79,
  stepMin: 5,
  sugMuscleBelow: 0.8,
  sugLiverLow: 0.3,
  sugLiverMid: 0.5,
  sugFull: 0.9,
}

const frac = (key: keyof Coefficients, label: string, hint?: string): CoeffField => ({
  key,
  label,
  hint,
  min: 0,
  max: 1,
  step: "0.01",
})

export const COEFFICIENT_FIELDS: CoeffField[] = [
  { key: "liverMaxG", label: "肝糖上限（g）", min: 0, max: 1000, aboveZero: true, step: "1" },
  { key: "muscleGPerKg", label: "每公斤骨骼肌的肌糖上限（g）", min: 0, max: 100, aboveZero: true, step: "0.1" },
  frac("startLiver", "起始肝糖比例", "0.7 代表 70%"),
  frac("startMuscle", "起始肌糖比例", "1 代表 100%"),
  { key: "warmupHours", label: "開始估算前要累積的時數", min: 0, max: 24 * 365, step: "1" },
  { key: "minMealsAfterEarliest", label: "最早一筆之後至少要有的餐數", min: 0, max: 100, integer: true, step: "1" },
  { key: "fatThresholdG", label: "拉長吸收時間的脂肪門檻（g）", min: 0, max: 500, step: "1" },
  { key: "absorbHoursFat", label: "脂肪達標時碳水吸收時數", min: 0, max: 48, aboveZero: true, step: "0.5" },
  { key: "absorbHoursLean", label: "脂肪未達標時碳水吸收時數", min: 0, max: 48, aboveZero: true, step: "0.5" },
  frac("restLiverFrac", "休息時碳水進肝比例", "0.2 代表 20%"),
  frac("restMuscleFrac", "休息時碳水進肌比例", "0.15 代表 15%"),
  frac("trainedMuscleFrac", "重訓後碳水進肌比例", "0.5 代表 50%。進肝比例維持不變"),
  { key: "trainedWindowH", label: "重訓後窗口（小時）", min: 0, max: 24 * 30, step: "1" },
  { key: "liverUptakeGPerH", label: "肝糖吸收上限（g/h）", min: 0, max: 100, step: "0.1" },
  {
    key: "muscleUptakeGPerKgH",
    label: "肌糖吸收上限（g/kg/h）",
    hint: "文獻範圍約 0.8–1.6",
    min: 0,
    max: 10,
    step: "0.1",
  },
  { key: "proteinGPerG", label: "蛋白質轉肝糖（g 葡萄糖 / g 蛋白質）", min: 0, max: 2, step: "0.01" },
  { key: "proteinCarbBelowG", label: "蛋白質轉換的碳水上限（g，低於此值才轉換）", min: 0, max: 500, step: "1" },
  { key: "proteinHours", label: "蛋白質轉換時數", min: 0, max: 48, aboveZero: true, step: "0.5" },
  { key: "liverFast1", label: "空腹肝糖消耗，前段（g/kg/h）", min: 0, max: 1, step: "0.001" },
  { key: "liverFast1H", label: "空腹前段時數", min: 0, max: 240, step: "1" },
  { key: "liverFast2", label: "空腹肝糖消耗，中段（g/kg/h）", min: 0, max: 1, step: "0.001" },
  { key: "liverFast2H", label: "空腹中段結束時數", min: 0, max: 240, step: "1" },
  frac("failPerSet", "力竭時每組消耗比例", "0.06 代表 6%。0 組一定是 0，不加力竭加成"),
  frac("failBonus", "力竭額外消耗比例"),
  frac("normalPerSet", "非力竭每組消耗比例", "0.03 代表 3%"),
  frac("lossCap", "單一肌群單次消耗上限", "0.5 代表最多掉目前存量的 50%"),
  { key: "neatLiverGPerH", label: "NEAT 肝糖消耗（g/h）", min: 0, max: 100, step: "0.1" },
  { key: "z1Liver", label: "Zone 1 肝糖（g/h）", min: 0, max: 500, step: "1" },
  { key: "z1Muscle", label: "Zone 1 肌糖（g/h）", min: 0, max: 500, step: "1" },
  { key: "z2Liver", label: "Zone 2 肝糖（g/h）", min: 0, max: 500, step: "1" },
  { key: "z2Muscle", label: "Zone 2 肌糖（g/h）", min: 0, max: 500, step: "1" },
  { key: "z3Liver", label: "Zone 3 肝糖（g/h）", min: 0, max: 500, step: "1" },
  { key: "z3Muscle", label: "Zone 3 肌糖（g/h）", min: 0, max: 500, step: "1" },
  { key: "z4Liver", label: "Zone 4 肝糖（g/h）", min: 0, max: 500, step: "1" },
  { key: "z4Muscle", label: "Zone 4 肌糖（g/h）", min: 0, max: 500, step: "1" },
  { key: "z5Liver", label: "Zone 5 肝糖（g/h）", min: 0, max: 500, step: "1" },
  { key: "z5Muscle", label: "Zone 5 肌糖（g/h）", min: 0, max: 500, step: "1" },
  { key: "stepMin", label: "模擬步長（分鐘）", min: 1, max: 60, aboveZero: true, step: "1" },
  frac("sugMuscleBelow", "建議門檻：肌糖低於", "0.8 代表 80%"),
  frac("sugLiverLow", "建議門檻：肝糖很低，低於"),
  frac("sugLiverMid", "建議門檻：肝糖偏低，不高於"),
  frac("sugFull", "建議門檻：糖原滿了，高於"),
]

export function coefficientKeys(): (keyof Coefficients)[] {
  return Object.keys(DEFAULT_COEFFICIENTS) as (keyof Coefficients)[]
}

export function sanitizeCoefficients(c: Coefficients): Coefficients {
  const n = { ...c }
  const fallback = DEFAULT_COEFFICIENTS
  const nonNeg = (v: number, d: number) => (Number.isFinite(v) && v >= 0 ? v : d)
  const fracClamp = (v: number, d: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : d)
  const positive = (v: number, d: number) => (Number.isFinite(v) && v > 0 ? v : d)

  n.liverMaxG = nonNeg(n.liverMaxG, fallback.liverMaxG)
  n.muscleGPerKg = nonNeg(n.muscleGPerKg, fallback.muscleGPerKg)
  n.startLiver = fracClamp(n.startLiver, fallback.startLiver)
  n.startMuscle = fracClamp(n.startMuscle, fallback.startMuscle)
  n.warmupHours = nonNeg(n.warmupHours, fallback.warmupHours)
  n.minMealsAfterEarliest = nonNeg(n.minMealsAfterEarliest, fallback.minMealsAfterEarliest)
  n.fatThresholdG = nonNeg(n.fatThresholdG, fallback.fatThresholdG)
  n.absorbHoursFat = positive(n.absorbHoursFat, fallback.absorbHoursFat)
  n.absorbHoursLean = positive(n.absorbHoursLean, fallback.absorbHoursLean)
  n.restLiverFrac = fracClamp(n.restLiverFrac, fallback.restLiverFrac)
  n.restMuscleFrac = fracClamp(n.restMuscleFrac, fallback.restMuscleFrac)
  n.trainedMuscleFrac = fracClamp(n.trainedMuscleFrac, fallback.trainedMuscleFrac)
  n.trainedWindowH = nonNeg(n.trainedWindowH, fallback.trainedWindowH)
  n.liverUptakeGPerH = nonNeg(n.liverUptakeGPerH, fallback.liverUptakeGPerH)
  n.muscleUptakeGPerKgH = nonNeg(n.muscleUptakeGPerKgH, fallback.muscleUptakeGPerKgH)
  n.proteinGPerG = nonNeg(n.proteinGPerG, fallback.proteinGPerG)
  n.proteinCarbBelowG = nonNeg(n.proteinCarbBelowG, fallback.proteinCarbBelowG)
  n.proteinHours = positive(n.proteinHours, fallback.proteinHours)
  n.liverFast1 = nonNeg(n.liverFast1, fallback.liverFast1)
  n.liverFast1H = nonNeg(n.liverFast1H, fallback.liverFast1H)
  n.liverFast2 = nonNeg(n.liverFast2, fallback.liverFast2)
  n.liverFast2H = nonNeg(n.liverFast2H, fallback.liverFast2H)
  n.failPerSet = fracClamp(n.failPerSet, fallback.failPerSet)
  n.failBonus = fracClamp(n.failBonus, fallback.failBonus)
  n.normalPerSet = fracClamp(n.normalPerSet, fallback.normalPerSet)
  n.lossCap = fracClamp(n.lossCap, fallback.lossCap)
  n.neatLiverGPerH = nonNeg(n.neatLiverGPerH, fallback.neatLiverGPerH)
  const zones = [
    "z1Liver",
    "z1Muscle",
    "z2Liver",
    "z2Muscle",
    "z3Liver",
    "z3Muscle",
    "z4Liver",
    "z4Muscle",
    "z5Liver",
    "z5Muscle",
  ] as const
  for (const key of zones) n[key] = nonNeg(n[key], fallback[key])
  const step = Number.isFinite(n.stepMin) ? n.stepMin : fallback.stepMin
  n.stepMin = Math.min(60, Math.max(1, step))
  n.sugMuscleBelow = fracClamp(n.sugMuscleBelow, fallback.sugMuscleBelow)
  n.sugLiverLow = fracClamp(n.sugLiverLow, fallback.sugLiverLow)
  n.sugLiverMid = fracClamp(n.sugLiverMid, fallback.sugLiverMid)
  n.sugFull = fracClamp(n.sugFull, fallback.sugFull)
  return n
}

export function mergeCoefficients(partial: unknown): Coefficients {
  const src = partial && typeof partial === "object" ? (partial as Record<string, unknown>) : {}
  const out: Coefficients = { ...DEFAULT_COEFFICIENTS }
  for (const key of coefficientKeys()) {
    const value = src[key]
    if (typeof value === "number" && Number.isFinite(value)) out[key] = value
  }
  return sanitizeCoefficients(out)
}

export function defaultSettings(): PublicSettings {
  return {
    bodyWeightKg: DEFAULT_BODY.bodyWeightKg,
    skeletalMuscleKg: DEFAULT_BODY.skeletalMuscleKg,
    upperSplit: DEFAULT_BODY.upperSplit,
    lowerSplit: DEFAULT_BODY.lowerSplit,
    configured: false,
    coefficients: mergeCoefficients({}),
  }
}
