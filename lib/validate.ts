import { COEFFICIENT_FIELDS } from "./defaults"
import type { Coefficients, ExerciseKind } from "./types"

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string; detail: string }

function fail(detail: string): ParseResult<never> {
  return { ok: false, error: "invalid_body", detail }
}

function num(v: unknown): number | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return null
  return v
}

function objectOf(body: unknown): Record<string, unknown> | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null
  return body as Record<string, unknown>
}

const FUTURE_SKEW_MS = 2 * 60 * 1000

function parseTime(value: unknown, mode: "create" | "replace"): ParseResult<string> {
  if (value === undefined || value === null || value === "") {
    if (mode === "create") return { ok: true, value: new Date().toISOString() }
    return fail("time 要是 ISO 8601")
  }
  if (typeof value !== "string") return fail("time 要是 ISO 8601")
  const t = Date.parse(value)
  if (Number.isNaN(t)) return fail("time 要是 ISO 8601")
  if (t > Date.now() + FUTURE_SKEW_MS) return { ok: false, error: "future_time", detail: "不能登記未來的時間" }
  return { ok: true, value: new Date(t).toISOString() }
}

function parseNote(value: unknown): ParseResult<string | null> {
  if (value === undefined || value === null) return { ok: true, value: null }
  if (typeof value !== "string") return fail("備註要是文字")
  const note = value.trim()
  if (note.length > 500) return fail("備註最多 500 字")
  return { ok: true, value: note || null }
}

export type MealInput = {
  protein: number
  fat: number
  carbs: number
  time: string
  note: string | null
}

export function parseMeal(body: unknown, mode: "create" | "replace"): ParseResult<MealInput> {
  const o = objectOf(body)
  if (!o) return fail("請給 JSON 物件")
  const protein = num(o.protein)
  const fat = num(o.fat)
  const carbs = num(o.carbs)
  if (
    protein === null ||
    fat === null ||
    carbs === null ||
    protein < 0 ||
    fat < 0 ||
    carbs < 0 ||
    protein > 5000 ||
    fat > 5000 ||
    carbs > 5000
  ) {
    return fail("蛋白質、脂肪、碳水要是 0 到 5000 的數字")
  }
  const time = parseTime(o.time, mode)
  if (!time.ok) return time
  const note = parseNote(o.note)
  if (!note.ok) return note
  return { ok: true, value: { protein, fat, carbs, time: time.value, note: note.value } }
}

export type ExerciseInput = {
  kind: ExerciseKind
  time: string
  upperSets: number
  upperFailure: boolean
  lowerSets: number
  lowerFailure: boolean
  durationMin: number
  zone: number | null
}

function setsOf(v: unknown): number | null {
  const n = num(v)
  if (n === null || n < 0 || n > 500) return null
  return n
}

function minutesOf(v: unknown): number | null {
  const n = num(v)
  if (n === null || n <= 0 || n > 1440) return null
  return n
}

export function parseExercise(body: unknown, mode: "create" | "replace"): ParseResult<ExerciseInput> {
  const o = objectOf(body)
  if (!o) return fail("請給 JSON 物件")
  if (o.kind !== "strength" && o.kind !== "neat" && o.kind !== "other") {
    return fail("kind 要是 strength、neat 或 other")
  }
  const time = parseTime(o.time, mode)
  if (!time.ok) return time
  if (o.kind === "strength") {
    const upperSets = setsOf(o.upperSets)
    const lowerSets = setsOf(o.lowerSets)
    if (upperSets === null || lowerSets === null) return fail("組數要是 0 到 500 的數字")
    if (typeof o.upperFailure !== "boolean" || typeof o.lowerFailure !== "boolean") {
      return fail("力竭要是 true 或 false")
    }
    return {
      ok: true,
      value: {
        kind: "strength",
        time: time.value,
        upperSets,
        upperFailure: o.upperFailure,
        lowerSets,
        lowerFailure: o.lowerFailure,
        durationMin: 0,
        zone: null,
      },
    }
  }
  const durationMin = minutesOf(o.durationMin)
  if (durationMin === null) return fail("分鐘要大於 0，而且不超過 1440")
  if (o.kind === "neat") {
    return {
      ok: true,
      value: {
        kind: "neat",
        time: time.value,
        upperSets: 0,
        upperFailure: false,
        lowerSets: 0,
        lowerFailure: false,
        durationMin,
        zone: null,
      },
    }
  }
  if (typeof o.zone !== "number" || !Number.isInteger(o.zone) || o.zone < 1 || o.zone > 5) {
    return fail("zone 要是 1 到 5 的整數")
  }
  return {
    ok: true,
    value: {
      kind: "other",
      time: time.value,
      upperSets: 0,
      upperFailure: false,
      lowerSets: 0,
      lowerFailure: false,
      durationMin,
      zone: o.zone,
    },
  }
}

export type SettingsInput = {
  bodyWeightKg: number
  skeletalMuscleKg: number
  upperSplit: number
  lowerSplit: number
  showBasalRows: boolean
  coefficients: Coefficients
}

export function parseSettings(body: unknown, current: Coefficients): ParseResult<SettingsInput> {
  const o = objectOf(body)
  if (!o) return fail("請給 JSON 物件")
  const bodyWeightKg = num(o.bodyWeightKg)
  const skeletalMuscleKg = num(o.skeletalMuscleKg)
  const upperSplit = num(o.upperSplit)
  const lowerSplit = num(o.lowerSplit)
  if (bodyWeightKg === null || bodyWeightKg <= 0 || bodyWeightKg > 500) {
    return fail("體重要大於 0，而且不超過 500")
  }
  if (skeletalMuscleKg === null || skeletalMuscleKg <= 0 || skeletalMuscleKg > 200) {
    return fail("骨骼肌量要大於 0，而且不超過 200")
  }
  if (
    upperSplit === null ||
    lowerSplit === null ||
    upperSplit < 0 ||
    lowerSplit < 0 ||
    upperSplit > 1 ||
    lowerSplit > 1 ||
    upperSplit + lowerSplit <= 0
  ) {
    return fail("上下半身比例要介於 0 和 1，例如 0.4 和 0.6")
  }
  const sum = upperSplit + lowerSplit
  const coeffBody = o.coefficients
  const src =
    coeffBody && typeof coeffBody === "object" && !Array.isArray(coeffBody)
      ? (coeffBody as Record<string, unknown>)
      : null
  if (!src) return fail("係數要是物件")
  const coefficients = { ...current }
  for (const field of COEFFICIENT_FIELDS) {
    if (!(field.key in src)) continue
    const value = num(src[field.key])
    if (value === null) return fail(`「${field.label}」要是數字`)
    if (field.integer && !Number.isInteger(value)) return fail(`「${field.label}」要是整數`)
    if (value < field.min || value > field.max) {
      return fail(`「${field.label}」要介於 ${field.min} 和 ${field.max}`)
    }
    if (field.aboveZero && !(value > 0)) return fail(`「${field.label}」要大於 0`)
    coefficients[field.key] = value
  }
  if (Math.abs(coefficients.restLiverFrac - 0.3) < 1e-9) coefficients.restLiverFrac = 0.2
  let showBasalRows = true
  if ("showBasalRows" in o && o.showBasalRows !== undefined) {
    if (typeof o.showBasalRows !== "boolean") return fail("「在紀錄顯示基礎消耗」要是 true 或 false")
    showBasalRows = o.showBasalRows
  }
  return {
    ok: true,
    value: {
      bodyWeightKg,
      skeletalMuscleKg,
      upperSplit: upperSplit / sum,
      lowerSplit: lowerSplit / sum,
      showBasalRows,
      coefficients,
    },
  }
}

export function parsePasswordChange(body: unknown): ParseResult<{ currentPassword: string; newPassword: string }> {
  const o = objectOf(body)
  if (!o) return fail("請給 JSON 物件")
  if (typeof o.currentPassword !== "string" || typeof o.newPassword !== "string") return fail("密碼要是文字")
  if (!o.currentPassword) return fail("請輸入目前密碼")
  if (o.newPassword.length < 4 || o.newPassword.length > 200) {
    return { ok: false, error: "weak_password", detail: "新密碼至少 4 碼" }
  }
  return { ok: true, value: { currentPassword: o.currentPassword, newPassword: o.newPassword } }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function isId(value: string): boolean {
  return UUID.test(value)
}
