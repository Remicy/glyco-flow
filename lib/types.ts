export type Meal = {
  id: string
  protein: number
  fat: number
  carbs: number
  time: string
  note: string | null
}

export type ExerciseKind = "strength" | "neat" | "other"

export type Exercise = {
  id: string
  kind: ExerciseKind
  time: string
  upperSets: number
  upperFailure: boolean
  lowerSets: number
  lowerFailure: boolean
  durationMin: number
  zone: number | null
}

/** Every tunable number in the replay. Proportions are 0–1, not percents. */
export type Coefficients = {
  liverMaxG: number
  muscleGPerKg: number
  startLiver: number
  startMuscle: number
  warmupHours: number
  minMealsAfterEarliest: number
  fatThresholdG: number
  absorbHoursFat: number
  absorbHoursLean: number
  restLiverFrac: number
  restMuscleFrac: number
  trainedMuscleFrac: number
  trainedWindowH: number
  liverUptakeGPerH: number
  muscleUptakeGPerKgH: number
  proteinGPerG: number
  proteinCarbBelowG: number
  proteinHours: number
  /** Fraction of current liver removed per fasting hour. 0.055 removes 5.5%. */
  liverDecayPerH: number
  failPerSet: number
  failBonus: number
  normalPerSet: number
  lossCap: number
  neatLiverGPerH: number
  z1Liver: number
  z1Muscle: number
  z2Liver: number
  z2Muscle: number
  z3Liver: number
  z3Muscle: number
  z4Liver: number
  z4Muscle: number
  z5Liver: number
  z5Muscle: number
  stepMin: number
  sugMuscleBelow: number
  sugLiverLow: number
  sugLiverMid: number
  sugFull: number
}

export type PublicSettings = {
  bodyWeightKg: number
  skeletalMuscleKg: number
  /** Share of muscle glycogen, 0–1. Normalized with lowerSplit. */
  upperSplit: number
  lowerSplit: number
  configured: boolean
  /** Hourly derived rows in the record list. Missing stored values stay on. */
  showBasalRows: boolean
  coefficients: Coefficients
}

export type CoeffField = {
  key: keyof Coefficients
  label: string
  hint?: string
  min: number
  max: number
  /** When true, 0 is rejected. min/max still apply. */
  aboveZero?: boolean
  integer?: boolean
  step?: string
}
