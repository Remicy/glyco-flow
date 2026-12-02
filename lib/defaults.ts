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
  absorbBaseH: 2,
  absorbKcalPerH: 250,
  absorbFatRatio: 0.35,
  absorbFatExtraH: 1,
  absorbMinH: 2,
  absorbMaxH: 8,
  restLiverFrac: 0.2,
  restKcalPerKgH: 1.2,
  carbBurnShareMin: 0.3,
  carbBurnShareMax: 0.8,
  baseBurnRemainFrac: 0.6,
  restMuscleUptakeGPerKgH: 0.5,
  trainedWindowH: 48,
  cardioTriggerMin: 30,
  cardioWindowH: 24,
  liverUptakeGPerH: 7,
  muscleUptakeGPerKgH: 1.2,
  proteinGPerG: 0.17,
  proteinCarbBelowG: 20,
  liverDecayPerH: 0.055,
  digestGlucoseThresholdGPerH: 5,
  proteinGlucoseFrac: 0.5,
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
  { key: "absorbBaseH", label: "吸收基礎時數", hint: "熱量為 0 時的時數", min: 0, max: 48, step: "0.1" },
  {
    key: "absorbKcalPerH",
    label: "每多 1 小時的熱量（kcal）",
    hint: "250 代表每 250 kcal 多 1 小時",
    min: 1,
    max: 10000,
    aboveZero: true,
    step: "1",
  },
  frac("absorbFatRatio", "高脂肪熱量比例", "0.35 代表脂肪熱量佔 35% 以上就加時"),
  { key: "absorbFatExtraH", label: "高脂肪額外時數", min: 0, max: 48, step: "0.1" },
  { key: "absorbMinH", label: "吸收最短時數", min: 0, max: 48, step: "0.1" },
  { key: "absorbMaxH", label: "吸收最長時數", min: 0, max: 48, step: "0.1" },
  frac("restLiverFrac", "休息時碳水進肝比例", "0.2 代表 20%"),
  {
    key: "restKcalPerKgH",
    label: "靜態每小時消耗（kcal/kg/h）",
    hint: "不含運動，62kg × 1.2 ≈ 74 kcal/h",
    min: 0,
    max: 10,
    step: "0.1",
  },
  frac("carbBurnShareMin", "消化時燒碳水比例下限", "0.3。一餐的碳水熱量佔比再低，也至少先燒靜態消耗的 30%"),
  frac("carbBurnShareMax", "消化時燒碳水比例上限", "0.8。佔比再高，這一輪也最多先燒 80%"),
  frac("baseBurnRemainFrac", "先燒剩餘碳水的上限", "0.6 代表扣掉進肝之後，每一步最多先燒掉 60%，其餘先留給肌肉"),
  { key: "trainedWindowH", label: "重訓後窗口（小時）", min: 0, max: 24 * 30, step: "1" },
  { key: "cardioTriggerMin", label: "觸發窗口的有氧分鐘數", min: 0, max: 1440, step: "1" },
  { key: "cardioWindowH", label: "有氧後窗口（小時）", min: 0, max: 24 * 30, step: "1" },
  { key: "liverUptakeGPerH", label: "肝糖吸收上限（g/h）", min: 0, max: 100, step: "0.1" },
  {
    key: "restMuscleUptakeGPerKgH",
    label: "休息時肌糖吸收上限（g/kg/h）",
    min: 0,
    max: 10,
    step: "0.1",
  },
  {
    key: "muscleUptakeGPerKgH",
    label: "訓練後肌糖吸收上限（g/kg/h）",
    hint: "文獻範圍約 0.8–1.6。重訓後 48 小時，或夠長的有氧之後",
    min: 0,
    max: 10,
    step: "0.1",
  },
  { key: "proteinGPerG", label: "蛋白質轉肝糖（g 葡萄糖 / g 蛋白質）", min: 0, max: 2, step: "0.01" },
  { key: "proteinCarbBelowG", label: "蛋白質轉換的碳水上限（g，低於此值才轉換）", min: 0, max: 500, step: "1" },
  {
    key: "liverDecayPerH",
    label: "空腹肝糖每小時消耗比例",
    hint: "0.055 代表每小時扣掉當下肝糖的 5.5%",
    min: 0,
    max: 1,
    step: "0.001",
  },
  {
    key: "digestGlucoseThresholdGPerH",
    label: "消化時停掉肝糖消耗的門檻（g/h）",
    hint: "吸收的葡萄糖達到 5 g/h 就不扣。用碳水，加上蛋白質乘上下面的比例，再除以吸收時數。",
    min: 0,
    max: 100,
    step: "0.1",
  },
  frac("proteinGlucoseFrac", "蛋白質折合葡萄糖比例", "0.5 代表每小時吸收的蛋白質先乘 0.5，再跟碳水相加"),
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
  n.absorbBaseH = nonNeg(n.absorbBaseH, fallback.absorbBaseH)
  n.absorbKcalPerH = positive(n.absorbKcalPerH, fallback.absorbKcalPerH)
  n.absorbFatRatio = fracClamp(n.absorbFatRatio, fallback.absorbFatRatio)
  n.absorbFatExtraH = nonNeg(n.absorbFatExtraH, fallback.absorbFatExtraH)
  n.absorbMinH = nonNeg(n.absorbMinH, fallback.absorbMinH)
  n.absorbMaxH = nonNeg(n.absorbMaxH, fallback.absorbMaxH)
  n.restLiverFrac = fracClamp(n.restLiverFrac, fallback.restLiverFrac)
  n.restKcalPerKgH = nonNeg(n.restKcalPerKgH, fallback.restKcalPerKgH)
  n.carbBurnShareMin = fracClamp(n.carbBurnShareMin, fallback.carbBurnShareMin)
  n.carbBurnShareMax = fracClamp(n.carbBurnShareMax, fallback.carbBurnShareMax)
  if (n.carbBurnShareMin > n.carbBurnShareMax) {
    const swap = n.carbBurnShareMin
    n.carbBurnShareMin = n.carbBurnShareMax
    n.carbBurnShareMax = swap
  }
  n.baseBurnRemainFrac = fracClamp(n.baseBurnRemainFrac, fallback.baseBurnRemainFrac)
  n.restMuscleUptakeGPerKgH = nonNeg(n.restMuscleUptakeGPerKgH, fallback.restMuscleUptakeGPerKgH)
  n.trainedWindowH = nonNeg(n.trainedWindowH, fallback.trainedWindowH)
  n.cardioTriggerMin = nonNeg(n.cardioTriggerMin, fallback.cardioTriggerMin)
  n.cardioWindowH = nonNeg(n.cardioWindowH, fallback.cardioWindowH)
  n.liverUptakeGPerH = nonNeg(n.liverUptakeGPerH, fallback.liverUptakeGPerH)
  n.muscleUptakeGPerKgH = nonNeg(n.muscleUptakeGPerKgH, fallback.muscleUptakeGPerKgH)
  n.proteinGPerG = nonNeg(n.proteinGPerG, fallback.proteinGPerG)
  n.proteinCarbBelowG = nonNeg(n.proteinCarbBelowG, fallback.proteinCarbBelowG)
  n.liverDecayPerH = fracClamp(n.liverDecayPerH, fallback.liverDecayPerH)
  n.digestGlucoseThresholdGPerH = nonNeg(n.digestGlucoseThresholdGPerH, fallback.digestGlucoseThresholdGPerH)
  n.proteinGlucoseFrac = fracClamp(n.proteinGlucoseFrac, fallback.proteinGlucoseFrac)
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
  if (typeof src.restLiverFrac === "number" && Math.abs(src.restLiverFrac - 0.3) < 1e-9) {
    out.restLiverFrac = 0.2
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
    showBasalRows: true,
    coefficients: mergeCoefficients({}),
  }
}
