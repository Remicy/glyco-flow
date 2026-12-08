import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "crypto"
import { mkdir, readFile, rename, writeFile } from "fs/promises"
import path from "path"
import { neon, NeonDbError } from "@neondatabase/serverless"
import { DEFAULT_BODY, mergeCoefficients } from "./defaults"
import { DEFAULT_BAR_KG, DEFAULT_EXERCISES, DEFAULT_PLATE_KG, normalizeLiftFile, type LiftFile } from "./lift"
import type { Coefficients, Exercise, Meal, PublicSettings } from "./types"
import type { ExerciseInput, MealInput, SettingsInput } from "./validate"

const DEFAULT_PASSWORD = "1106"
const SESSION_MS = 30 * 24 * 60 * 60 * 1000
const DIR = path.join(process.cwd(), ".data")
const FILE = path.join(DIR, "glyco.json")

type SecretSettings = {
  bodyWeightKg: number
  skeletalMuscleKg: number
  upperSplit: number
  lowerSplit: number
  configured: boolean
  /** Absent on older files. Treated as on. */
  showBasalRows?: boolean
  passwordHash: string
  passwordSalt: string
  coefficients: Partial<Coefficients>
}

type SessionRow = { tokenHash: string; expiresAt: string }

type FileShape = {
  version: 1
  settings: SecretSettings
  meals: Meal[]
  exercises: Exercise[]
  sessions: SessionRow[]
  /** Strength log. Absent on files written before it existed. */
  lifts?: LiftFile
}

type Bag = {
  cache: FileShape | null
  chain: Promise<unknown>
  fileReady: Promise<void> | null
  dbReady: Promise<void> | null
}

const g = globalThis as unknown as { __glyco?: Bag }
if (!g.__glyco) {
  g.__glyco = { cache: null, chain: Promise.resolve(), fileReady: null, dbReady: null }
}
const state = g.__glyco

let sqlClient: ReturnType<typeof neon> | null = null

function usingDb(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim())
}

function db() {
  if (!sqlClient) sqlClient = neon(process.env.DATABASE_URL!.trim())
  return sqlClient
}

async function query<T extends Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const rows = await db().query(text, params)
  return rows as T[]
}

function isDuplicate(err: unknown): boolean {
  return err instanceof NeonDbError && err.code === "23505"
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex")
}

function hashPassword(password: string, salt = randomBytes(16).toString("hex")) {
  const hash = scryptSync(password, salt, 32).toString("hex")
  return { salt, hash }
}

function passwordMatches(password: string, salt: string, hash: string): boolean {
  const got = scryptSync(password, salt, 32)
  const exp = Buffer.from(hash, "hex")
  if (exp.length !== got.length) return false
  return timingSafeEqual(got, exp)
}

function freshSecret(): SecretSettings {
  const { salt, hash } = hashPassword(DEFAULT_PASSWORD)
  return {
    bodyWeightKg: DEFAULT_BODY.bodyWeightKg,
    skeletalMuscleKg: DEFAULT_BODY.skeletalMuscleKg,
    upperSplit: DEFAULT_BODY.upperSplit,
    lowerSplit: DEFAULT_BODY.lowerSplit,
    configured: false,
    showBasalRows: true,
    passwordHash: hash,
    passwordSalt: salt,
    coefficients: {},
  }
}

function toPublic(secret: SecretSettings): PublicSettings {
  return {
    bodyWeightKg: secret.bodyWeightKg,
    skeletalMuscleKg: secret.skeletalMuscleKg,
    upperSplit: secret.upperSplit,
    lowerSplit: secret.lowerSplit,
    configured: secret.configured,
    showBasalRows: secret.showBasalRows !== false,
    coefficients: mergeCoefficients(secret.coefficients),
  }
}

function toIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString()
  const d = new Date(String(value))
  if (Number.isNaN(d.getTime())) throw new Error("bad timestamp")
  return d.toISOString()
}

function locked<T>(fn: () => Promise<T>): Promise<T> {
  const run = state.chain.then(fn, fn)
  state.chain = run.then(
    () => undefined,
    () => undefined,
  )
  return run
}

async function writeAtomic(data: FileShape) {
  await mkdir(DIR, { recursive: true })
  const tmp = `${FILE}.${process.pid}.tmp`
  try {
    await writeFile(tmp, JSON.stringify(data, null, 2), "utf8")
    await rename(tmp, FILE)
    state.cache = data
  } catch (err) {
    state.cache = null
    throw err
  }
}

function freshLiftFile(): LiftFile {
  return normalizeLiftFile(undefined, () => randomUUID()).file
}

function attachLifts(data: FileShape): boolean {
  const normalized = normalizeLiftFile(data.lifts, () => randomUUID())
  data.lifts = normalized.file
  return normalized.changed
}

async function loadFile(): Promise<FileShape> {
  if (state.cache) {
    if (attachLifts(state.cache)) await writeAtomic(state.cache)
    return state.cache
  }
  const raw = await readFile(FILE, "utf8")
  const parsed = JSON.parse(raw) as FileShape
  if (!parsed || parsed.version !== 1 || !parsed.settings) throw new Error("bad data file")
  if (!parsed.meals) parsed.meals = []
  if (!parsed.exercises) parsed.exercises = []
  if (!parsed.sessions) parsed.sessions = []
  const dirty = attachLifts(parsed)
  state.cache = parsed
  if (dirty) await writeAtomic(parsed)
  return parsed
}

function ensureFile(): Promise<void> {
  if (state.fileReady) return state.fileReady
  const pending = locked(async () => {
    await mkdir(DIR, { recursive: true })
    try {
      await readFile(FILE, "utf8")
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err
      await writeAtomic({
        version: 1,
        settings: freshSecret(),
        meals: [],
        exercises: [],
        sessions: [],
        lifts: freshLiftFile(),
      })
    }
  }).catch((err: unknown) => {
    if (state.fileReady === pending) state.fileReady = null
    throw err
  })
  state.fileReady = pending
  return pending
}

async function withStore<T>(fn: (data: FileShape) => Promise<T> | T): Promise<T> {
  await ensureFile()
  return locked(async () => fn(await loadFile()))
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS glyco_settings (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    body_weight_kg DOUBLE PRECISION NOT NULL,
    skeletal_muscle_kg DOUBLE PRECISION NOT NULL,
    upper_split DOUBLE PRECISION NOT NULL,
    lower_split DOUBLE PRECISION NOT NULL,
    configured BOOLEAN NOT NULL DEFAULT FALSE,
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    coefficients JSONB NOT NULL DEFAULT '{}'::jsonb
  )`,
  `ALTER TABLE glyco_settings ADD COLUMN IF NOT EXISTS show_basal_rows BOOLEAN NOT NULL DEFAULT TRUE`,
  `CREATE TABLE IF NOT EXISTS glyco_meals (
    id TEXT PRIMARY KEY,
    protein DOUBLE PRECISION NOT NULL,
    fat DOUBLE PRECISION NOT NULL,
    carbs DOUBLE PRECISION NOT NULL,
    eaten_at TIMESTAMPTZ NOT NULL,
    note TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS glyco_meals_eaten_at_idx ON glyco_meals (eaten_at DESC)`,
  `CREATE TABLE IF NOT EXISTS glyco_exercises (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    performed_at TIMESTAMPTZ NOT NULL,
    upper_sets DOUBLE PRECISION NOT NULL DEFAULT 0,
    upper_failure BOOLEAN NOT NULL DEFAULT FALSE,
    lower_sets DOUBLE PRECISION NOT NULL DEFAULT 0,
    lower_failure BOOLEAN NOT NULL DEFAULT FALSE,
    duration_min DOUBLE PRECISION NOT NULL DEFAULT 0,
    zone INTEGER
  )`,
  `CREATE INDEX IF NOT EXISTS glyco_exercises_performed_at_idx ON glyco_exercises (performed_at DESC)`,
  `CREATE TABLE IF NOT EXISTS glyco_sessions (
    token_hash TEXT PRIMARY KEY,
    expires_at TIMESTAMPTZ NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS glyco_lift_meta (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    seeded BOOLEAN NOT NULL DEFAULT FALSE
  )`,
  `CREATE TABLE IF NOT EXISTS glyco_lift_bars (
    id TEXT PRIMARY KEY,
    kg DOUBLE PRECISION NOT NULL,
    position INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS glyco_lift_plates (
    id TEXT PRIMARY KEY,
    kg DOUBLE PRECISION NOT NULL,
    position INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS glyco_lift_exercises (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    part TEXT NOT NULL,
    kind TEXT NOT NULL,
    favorite BOOLEAN NOT NULL DEFAULT FALSE,
    position INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS glyco_lift_exercises_name_idx ON glyco_lift_exercises (lower(name))`,
  `CREATE TABLE IF NOT EXISTS glyco_lift_days (
    id TEXT PRIMARY KEY,
    day TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE TABLE IF NOT EXISTS glyco_lift_entries (
    id TEXT PRIMARY KEY,
    day_id TEXT NOT NULL REFERENCES glyco_lift_days (id) ON DELETE CASCADE,
    exercise_id TEXT NOT NULL REFERENCES glyco_lift_exercises (id) ON DELETE CASCADE,
    position INTEGER NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS glyco_lift_entries_day_idx ON glyco_lift_entries (day_id)`,
  `CREATE INDEX IF NOT EXISTS glyco_lift_entries_exercise_idx ON glyco_lift_entries (exercise_id)`,
  `CREATE TABLE IF NOT EXISTS glyco_lift_sets (
    id TEXT PRIMARY KEY,
    entry_id TEXT NOT NULL REFERENCES glyco_lift_entries (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    strength TEXT NOT NULL DEFAULT '',
    unit TEXT,
    reps INTEGER,
    reps_unit TEXT NOT NULL DEFAULT '下',
    detail JSONB
  )`,
  `CREATE INDEX IF NOT EXISTS glyco_lift_sets_entry_idx ON glyco_lift_sets (entry_id)`,
  `ALTER TABLE glyco_lift_sets ADD COLUMN IF NOT EXISTS reps_unit TEXT NOT NULL DEFAULT '下'`,
  `ALTER TABLE glyco_lift_exercises ADD COLUMN IF NOT EXISTS favorite BOOLEAN NOT NULL DEFAULT TRUE`,
  `ALTER TABLE glyco_lift_exercises ALTER COLUMN favorite SET DEFAULT FALSE`,
]

async function seedSettings() {
  const { salt, hash } = hashPassword(DEFAULT_PASSWORD)
  try {
    await query(
      `INSERT INTO glyco_settings (
        id, body_weight_kg, skeletal_muscle_kg, upper_split, lower_split,
        configured, password_hash, password_salt, coefficients
      ) VALUES (1, $1, $2, $3, $4, FALSE, $5, $6, '{}'::jsonb)`,
      [
        DEFAULT_BODY.bodyWeightKg,
        DEFAULT_BODY.skeletalMuscleKg,
        DEFAULT_BODY.upperSplit,
        DEFAULT_BODY.lowerSplit,
        hash,
        salt,
      ],
    )
  } catch (err) {
    if (!isDuplicate(err)) throw err
  }
}

async function migrateLiftSchema() {
  const rows = await query<{ old: number }>(
    `SELECT CASE WHEN (
      to_regclass('public.glyco_lift_moves') IS NOT NULL
      OR to_regclass('public.glyco_lift_blocks') IS NOT NULL
      OR EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'glyco_lift_sets' AND column_name = 'note'
      )
      OR EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'glyco_lift_meta' AND column_name = 'gear_seeded'
      )
    ) THEN 1 ELSE 0 END AS old`,
  )
  if (Number(rows[0]?.old) !== 1) return
  const drops = [
    `DROP TABLE IF EXISTS glyco_lift_sets CASCADE`,
    `DROP TABLE IF EXISTS glyco_lift_blocks CASCADE`,
    `DROP TABLE IF EXISTS glyco_lift_entries CASCADE`,
    `DROP TABLE IF EXISTS glyco_lift_days CASCADE`,
    `DROP TABLE IF EXISTS glyco_lift_moves CASCADE`,
    `DROP TABLE IF EXISTS glyco_lift_exercises CASCADE`,
    `DROP TABLE IF EXISTS glyco_lift_bars CASCADE`,
    `DROP TABLE IF EXISTS glyco_lift_plates CASCADE`,
    `DROP TABLE IF EXISTS glyco_lift_meta CASCADE`,
  ]
  for (const statement of drops) await query(statement)
}

async function seedLiftGear() {
  const meta = await query<{ id: number }>(`SELECT id FROM glyco_lift_meta WHERE id = 1`)
  if (meta.length > 0) return
  const bars = await query<{ id: string }>(`SELECT id FROM glyco_lift_bars LIMIT 1`)
  if (bars.length === 0) {
    for (let i = 0; i < DEFAULT_BAR_KG.length; i += 1) {
      await query(`INSERT INTO glyco_lift_bars (id, kg, position) VALUES ($1, $2, $3)`, [
        randomUUID(),
        DEFAULT_BAR_KG[i],
        i,
      ])
    }
  }
  const plates = await query<{ id: string }>(`SELECT id FROM glyco_lift_plates LIMIT 1`)
  if (plates.length === 0) {
    for (let i = 0; i < DEFAULT_PLATE_KG.length; i += 1) {
      await query(`INSERT INTO glyco_lift_plates (id, kg, position) VALUES ($1, $2, $3)`, [
        randomUUID(),
        DEFAULT_PLATE_KG[i],
        i,
      ])
    }
  }
  const exercises = await query<{ id: string }>(`SELECT id FROM glyco_lift_exercises LIMIT 1`)
  if (exercises.length === 0) {
    const createdAt = new Date().toISOString()
    for (let i = 0; i < DEFAULT_EXERCISES.length; i += 1) {
      const item = DEFAULT_EXERCISES[i]
      await query(
        `INSERT INTO glyco_lift_exercises (id, name, part, kind, position, created_at, favorite)
         VALUES ($1, $2, $3, $4, $5, $6::timestamptz, TRUE)`,
        [randomUUID(), item.name, item.part, item.kind, i, createdAt],
      )
    }
  }
  await query(`INSERT INTO glyco_lift_meta (id, seeded) VALUES (1, TRUE) ON CONFLICT (id) DO NOTHING`)
}

function ensureDb(): Promise<void> {
  if (state.dbReady) return state.dbReady
  const pending = (async () => {
    await migrateLiftSchema()
    for (const statement of SCHEMA) await query(statement)
    await seedSettings()
    await seedLiftGear()
  })().catch((err: unknown) => {
    if (state.dbReady === pending) state.dbReady = null
    throw err
  })
  state.dbReady = pending
  return pending
}

async function ensureReady() {
  if (usingDb()) return ensureDb()
  return ensureFile()
}

type SettingsRow = {
  body_weight_kg: number
  skeletal_muscle_kg: number
  upper_split: number
  lower_split: number
  configured: boolean
  password_hash: string
  password_salt: string
  coefficients: unknown
  show_basal_rows?: boolean | null
}

function settingsFromRow(row: SettingsRow): SecretSettings {
  let coefficients = row.coefficients
  if (typeof coefficients === "string") {
    try {
      coefficients = JSON.parse(coefficients) as unknown
    } catch {
      coefficients = {}
    }
  }
  return {
    bodyWeightKg: Number(row.body_weight_kg),
    skeletalMuscleKg: Number(row.skeletal_muscle_kg),
    upperSplit: Number(row.upper_split),
    lowerSplit: Number(row.lower_split),
    configured: Boolean(row.configured),
    showBasalRows: row.show_basal_rows !== false,
    passwordHash: String(row.password_hash),
    passwordSalt: String(row.password_salt),
    coefficients:
      coefficients && typeof coefficients === "object" ? (coefficients as Partial<Coefficients>) : {},
  }
}

const SETTINGS_SQL = `SELECT body_weight_kg, skeletal_muscle_kg, upper_split, lower_split,
  configured, password_hash, password_salt, coefficients, show_basal_rows
  FROM glyco_settings WHERE id = 1`

async function readSecret(): Promise<SecretSettings> {
  await ensureReady()
  if (!usingDb()) {
    return withStore((data) => data.settings)
  }
  let rows = await query<SettingsRow>(SETTINGS_SQL)
  if (rows.length === 0) {
    await seedSettings()
    rows = await query<SettingsRow>(SETTINGS_SQL)
  }
  if (rows.length === 0) throw new Error("settings missing")
  return settingsFromRow(rows[0])
}

function mealFromRow(row: Record<string, unknown>): Meal {
  return {
    id: String(row.id),
    protein: Number(row.protein),
    fat: Number(row.fat),
    carbs: Number(row.carbs),
    time: toIso(row.eaten_at),
    note: row.note == null || row.note === "" ? null : String(row.note),
  }
}

function exerciseFromRow(row: Record<string, unknown>): Exercise {
  const zone = row.zone == null ? null : Number(row.zone)
  const kind = row.kind === "neat" || row.kind === "other" || row.kind === "strength" ? row.kind : "other"
  return {
    id: String(row.id),
    kind,
    time: toIso(row.performed_at),
    upperSets: Number(row.upper_sets),
    upperFailure: Boolean(row.upper_failure),
    lowerSets: Number(row.lower_sets),
    lowerFailure: Boolean(row.lower_failure),
    durationMin: Number(row.duration_min),
    zone: zone == null || Number.isNaN(zone) ? null : zone,
  }
}

function sortMeals(meals: Meal[]): Meal[] {
  return [...meals].sort((a, b) => Date.parse(b.time) - Date.parse(a.time) || b.id.localeCompare(a.id))
}

function sortExercises(exercises: Exercise[]): Exercise[] {
  return [...exercises].sort((a, b) => Date.parse(b.time) - Date.parse(a.time) || b.id.localeCompare(a.id))
}

export async function getSettings(): Promise<PublicSettings> {
  return toPublic(await readSecret())
}

export async function saveSettings(input: SettingsInput): Promise<PublicSettings> {
  await ensureReady()
  const coefficients = mergeCoefficients(input.coefficients)
  if (!usingDb()) {
    return withStore(async (data) => {
      data.settings = {
        ...data.settings,
        bodyWeightKg: input.bodyWeightKg,
        skeletalMuscleKg: input.skeletalMuscleKg,
        upperSplit: input.upperSplit,
        lowerSplit: input.lowerSplit,
        configured: true,
        showBasalRows: input.showBasalRows,
        coefficients,
      }
      await writeAtomic(data)
      return toPublic(data.settings)
    })
  }
  const rows = await query<{ id: number }>(
    `UPDATE glyco_settings SET
      body_weight_kg = $1,
      skeletal_muscle_kg = $2,
      upper_split = $3,
      lower_split = $4,
      configured = TRUE,
      coefficients = $5::jsonb,
      show_basal_rows = $6
    WHERE id = 1
    RETURNING id`,
    [
      input.bodyWeightKg,
      input.skeletalMuscleKg,
      input.upperSplit,
      input.lowerSplit,
      JSON.stringify(coefficients),
      input.showBasalRows,
    ],
  )
  if (rows.length === 0) throw new Error("settings missing")
  return getSettings()
}

export async function verifyPassword(password: string): Promise<boolean> {
  const secret = await readSecret()
  return passwordMatches(password, secret.passwordSalt, secret.passwordHash)
}

export async function changePassword(
  current: string,
  next: string,
): Promise<"ok" | "bad_password" | "weak_password"> {
  if (next.length < 4 || next.length > 200) return "weak_password"
  const secret = await readSecret()
  if (!passwordMatches(current, secret.passwordSalt, secret.passwordHash)) return "bad_password"
  const { salt, hash } = hashPassword(next)
  await ensureReady()
  if (!usingDb()) {
    await withStore(async (data) => {
      data.settings.passwordHash = hash
      data.settings.passwordSalt = salt
      data.sessions = []
      await writeAtomic(data)
    })
    return "ok"
  }
  await query(`UPDATE glyco_settings SET password_hash = $1, password_salt = $2 WHERE id = 1`, [hash, salt])
  await query(`DELETE FROM glyco_sessions`)
  return "ok"
}

export async function createSession(): Promise<string> {
  const token = randomBytes(32).toString("hex")
  const tokenHash = sha256(token)
  const expiresAt = new Date(Date.now() + SESSION_MS).toISOString()
  await ensureReady()
  if (!usingDb()) {
    await withStore(async (data) => {
      const now = Date.now()
      data.sessions = data.sessions.filter((s) => Date.parse(s.expiresAt) > now)
      data.sessions.push({ tokenHash, expiresAt })
      await writeAtomic(data)
    })
    return token
  }
  await query(`DELETE FROM glyco_sessions WHERE expires_at < NOW()`)
  await query(`INSERT INTO glyco_sessions (token_hash, expires_at) VALUES ($1, $2::timestamptz)`, [
    tokenHash,
    expiresAt,
  ])
  return token
}

export async function sessionValid(token: string): Promise<boolean> {
  if (!token || token.length < 32) return false
  const tokenHash = sha256(token)
  await ensureReady()
  if (!usingDb()) {
    return withStore(async (data) => {
      const now = Date.now()
      const before = data.sessions.length
      data.sessions = data.sessions.filter((s) => Date.parse(s.expiresAt) > now)
      const ok = data.sessions.some((s) => s.tokenHash === tokenHash)
      if (data.sessions.length !== before) await writeAtomic(data)
      return ok
    })
  }
  const rows = await query<{ expires_at: unknown }>(
    `SELECT expires_at FROM glyco_sessions WHERE token_hash = $1`,
    [tokenHash],
  )
  if (rows.length === 0) return false
  if (new Date(toIso(rows[0].expires_at)).getTime() < Date.now()) {
    await query(`DELETE FROM glyco_sessions WHERE token_hash = $1`, [tokenHash])
    return false
  }
  return true
}

export async function deleteSession(token: string): Promise<void> {
  if (!token) return
  const tokenHash = sha256(token)
  await ensureReady()
  if (!usingDb()) {
    await withStore(async (data) => {
      data.sessions = data.sessions.filter((s) => s.tokenHash !== tokenHash)
      await writeAtomic(data)
    })
    return
  }
  await query(`DELETE FROM glyco_sessions WHERE token_hash = $1`, [tokenHash])
}

export async function listMeals(since?: number): Promise<Meal[]> {
  await ensureReady()
  if (!usingDb()) {
    return withStore((data) =>
      sortMeals(data.meals.filter((meal) => since === undefined || Date.parse(meal.time) >= since)),
    )
  }
  const rows = await query<Record<string, unknown>>(
    `SELECT id, protein, fat, carbs, eaten_at, note
     FROM glyco_meals
     WHERE ($1::timestamptz IS NULL OR eaten_at >= $1::timestamptz)
     ORDER BY eaten_at DESC, id DESC`,
    [since === undefined ? null : new Date(since).toISOString()],
  )
  return rows.map(mealFromRow)
}

export async function createMeal(input: MealInput): Promise<Meal> {
  const meal: Meal = { id: randomUUID(), ...input }
  await ensureReady()
  if (!usingDb()) {
    return withStore(async (data) => {
      data.meals.push(meal)
      await writeAtomic(data)
      return meal
    })
  }
  await query(
    `INSERT INTO glyco_meals (id, protein, fat, carbs, eaten_at, note)
     VALUES ($1, $2, $3, $4, $5::timestamptz, $6)`,
    [meal.id, meal.protein, meal.fat, meal.carbs, meal.time, meal.note],
  )
  return meal
}

export async function updateMeal(id: string, input: MealInput): Promise<Meal | null> {
  const meal: Meal = { id, ...input }
  await ensureReady()
  if (!usingDb()) {
    return withStore(async (data) => {
      const index = data.meals.findIndex((item) => item.id === id)
      if (index < 0) return null
      data.meals[index] = meal
      await writeAtomic(data)
      return meal
    })
  }
  const rows = await query(
    `UPDATE glyco_meals
     SET protein = $2, fat = $3, carbs = $4, eaten_at = $5::timestamptz, note = $6
     WHERE id = $1
     RETURNING id`,
    [id, meal.protein, meal.fat, meal.carbs, meal.time, meal.note],
  )
  return rows.length > 0 ? meal : null
}

export async function deleteMeal(id: string): Promise<boolean> {
  await ensureReady()
  if (!usingDb()) {
    return withStore(async (data) => {
      const next = data.meals.filter((meal) => meal.id !== id)
      if (next.length === data.meals.length) return false
      data.meals = next
      await writeAtomic(data)
      return true
    })
  }
  const rows = await query(`DELETE FROM glyco_meals WHERE id = $1 RETURNING id`, [id])
  return rows.length > 0
}

export async function listExercises(): Promise<Exercise[]> {
  await ensureReady()
  if (!usingDb()) return withStore((data) => sortExercises(data.exercises))
  const rows = await query<Record<string, unknown>>(
    `SELECT id, kind, performed_at, upper_sets, upper_failure, lower_sets, lower_failure, duration_min, zone
     FROM glyco_exercises
     ORDER BY performed_at DESC, id DESC`,
  )
  return rows.map(exerciseFromRow)
}

export async function createExercise(input: ExerciseInput): Promise<Exercise> {
  const exercise: Exercise = { id: randomUUID(), ...input }
  await ensureReady()
  if (!usingDb()) {
    return withStore(async (data) => {
      data.exercises.push(exercise)
      await writeAtomic(data)
      return exercise
    })
  }
  await query(
    `INSERT INTO glyco_exercises (
      id, kind, performed_at, upper_sets, upper_failure, lower_sets, lower_failure, duration_min, zone
    ) VALUES ($1, $2, $3::timestamptz, $4, $5, $6, $7, $8, $9)`,
    [
      exercise.id,
      exercise.kind,
      exercise.time,
      exercise.upperSets,
      exercise.upperFailure,
      exercise.lowerSets,
      exercise.lowerFailure,
      exercise.durationMin,
      exercise.zone,
    ],
  )
  return exercise
}

export async function updateExercise(id: string, input: ExerciseInput): Promise<Exercise | null> {
  const exercise: Exercise = { id, ...input }
  await ensureReady()
  if (!usingDb()) {
    return withStore(async (data) => {
      const index = data.exercises.findIndex((item) => item.id === id)
      if (index < 0) return null
      data.exercises[index] = exercise
      await writeAtomic(data)
      return exercise
    })
  }
  const rows = await query(
    `UPDATE glyco_exercises SET
      kind = $2, performed_at = $3::timestamptz, upper_sets = $4, upper_failure = $5,
      lower_sets = $6, lower_failure = $7, duration_min = $8, zone = $9
     WHERE id = $1
     RETURNING id`,
    [
      id,
      exercise.kind,
      exercise.time,
      exercise.upperSets,
      exercise.upperFailure,
      exercise.lowerSets,
      exercise.lowerFailure,
      exercise.durationMin,
      exercise.zone,
    ],
  )
  return rows.length > 0 ? exercise : null
}

export async function deleteExercise(id: string): Promise<boolean> {
  await ensureReady()
  if (!usingDb()) {
    return withStore(async (data) => {
      const next = data.exercises.filter((exercise) => exercise.id !== id)
      if (next.length === data.exercises.length) return false
      data.exercises = next
      await writeAtomic(data)
      return true
    })
  }
  const rows = await query(`DELETE FROM glyco_exercises WHERE id = $1 RETURNING id`, [id])
  return rows.length > 0
}

export type StoreQuery = <T extends Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>

export async function mutateStore<T>(
  fn: (ctx: { db: boolean; data: FileShape | null; writeFile: () => Promise<void>; query: StoreQuery }) => Promise<T>,
): Promise<T> {
  await ensureReady()
  return locked(async () => {
    if (!usingDb()) {
      const data = await loadFile()
      return fn({
        db: false,
        data,
        writeFile: () => writeAtomic(data),
        query,
      })
    }
    return fn({ db: true, data: null, writeFile: async () => undefined, query })
  })
}

export async function dbTransaction(statements: { text: string; params?: unknown[] }[]): Promise<void> {
  if (statements.length === 0) return
  const client = db()
  await client.transaction((sql) => statements.map((statement) => sql.query(statement.text, statement.params ?? [])))
}
