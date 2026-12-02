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
  /** Hours before the kcal term. Default 2. */
  absorbBaseH: number
  /** Kcal that add one hour. Default 250. */
  absorbKcalPerH: number
  /** Fat-kcal share that adds extra hours. Default 0.35. */
  absorbFatRatio: number
  /** Hours added when the fat share clears the threshold. Default 1. */
  absorbFatExtraH: number
  /** Clamp for the absorption window. Defaults 2 and 8. */
  absorbMinH: number
  absorbMaxH: number
  restLiverFrac: number
  /** Resting kcal per kg per hour, exercise not included. Default 1.2. */
  restKcalPerKgH: number
  /** Lowest carb-kcal share used as that meal's burn fraction. Default 0.3. */
  carbBurnShareMin: number
  /** Highest carb-kcal share used as that meal's burn fraction. Default 0.8. */
  carbBurnShareMax: number
  /** Base burn cannot take more than this share of carbs left after the liver. Default 0.6. */
  baseBurnRemainFrac: number
  /** Muscle uptake at rest, g per kg per hour. Default 0.5. */
  restMuscleUptakeGPerKgH: number
  trainedWindowH: number
  /** Cardio longer than this opens the post-cardio muscle window. Default 30. */
  cardioTriggerMin: number
  /** Hours after a long cardio session that use the trained muscle uptake rate. Default 24. */
  cardioWindowH: number
  liverUptakeGPerH: number
  muscleUptakeGPerKgH: number
  proteinGPerG: number
  proteinCarbBelowG: number
  /** Fraction of current liver removed per fasting hour. 0.055 removes 5.5%. */
  liverDecayPerH: number
  /** Absorbed glucose, in g/h, that fully pauses liver decay. Default 5. */
  digestGlucoseThresholdGPerH: number
  /** Protein absorption counted toward that glucose rate. Default 0.5. */
  proteinGlucoseFrac: number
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
