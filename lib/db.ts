import "server-only";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { BACKUP_APP, BACKUP_VERSION, type Backup, type ParsedBackup, type RestoreResult } from "./backup";
import { DEMO_CUSTOM_FOODS, DEMO_GOALS, demoEntries } from "./demo-data";
import { getFoodById } from "./foods";
import { DEFAULT_GOALS, toDateKey } from "./nutrition";
import type { DayTotals, Food, Goals, LogEntry, Meal, NewCustomFood } from "./types";
import { currentVisitor, isDemo, isVisitorId } from "./visitor";

/**
 * SQLite access layer. Uses Node's built-in `node:sqlite` (Node >= 22.13),
 * so there are no native modules to compile. The database file defaults to
 * ./data/calories.db (override with CALORIE_DB_PATH, e.g. in tests) and is
 * created and migrated automatically on first use.
 *
 * Demo mode (DEMO_MODE=1) never opens that file. Each visitor gets
 * data/demo/<visitor-id>.db, seeded with sample data on first use and deleted after a
 * day without use; the AI cache and AI usage counts live in data/demo/shared.db.
 */

/** Open connections by file path. Reused across hot reloads in dev; capped for demo mode. */
const globalForDb = globalThis as unknown as { __calorieDbs?: Map<string, DatabaseSync> };
const MAX_OPEN = 32;

function mainPath(): string {
  return process.env.CALORIE_DB_PATH ?? path.join(process.cwd(), "data", "calories.db");
}

export function demoDir(): string {
  return process.env.DEMO_DATA_DIR ?? path.join(process.cwd(), "data", "demo");
}

function visitorPath(visitor: string): string {
  return path.join(demoDir(), `${visitor}.db`);
}

function dbPath(): string {
  if (!isDemo()) return mainPath();
  const visitor = currentVisitor();
  // Fail closed: a demo request without a visitor must never fall back to a real database.
  if (!visitor) throw new Error("Demo mode: no visitor for this request");
  return visitorPath(visitor);
}

/**
 * Ordered schema migrations; PRAGMA user_version records how many have run.
 * Never edit a shipped migration — append a new one.
 */
const MIGRATIONS: string[] = [
  // 1: initial log table
  `CREATE TABLE IF NOT EXISTS log_entries (
     id           INTEGER PRIMARY KEY AUTOINCREMENT,
     date         TEXT    NOT NULL,
     food_id      TEXT    NOT NULL,
     name         TEXT    NOT NULL,
     emoji        TEXT    NOT NULL DEFAULT '',
     serving_size TEXT    NOT NULL,
     servings     REAL    NOT NULL CHECK (servings > 0),
     calories     REAL    NOT NULL,
     protein      REAL    NOT NULL,
     carbs        REAL    NOT NULL,
     fat          REAL    NOT NULL,
     created_at   TEXT    NOT NULL
   );
   CREATE INDEX IF NOT EXISTS idx_log_entries_date ON log_entries(date);`,

  // 2: meals, custom foods, settings
  `ALTER TABLE log_entries ADD COLUMN meal TEXT NOT NULL DEFAULT 'snacks'
     CHECK (meal IN ('breakfast','lunch','dinner','snacks'));
   CREATE TABLE custom_foods (
     id           INTEGER PRIMARY KEY AUTOINCREMENT,
     name         TEXT NOT NULL,
     emoji        TEXT NOT NULL DEFAULT '🍽️',
     serving_size TEXT NOT NULL,
     calories     REAL NOT NULL CHECK (calories >= 0),
     protein      REAL NOT NULL CHECK (protein >= 0),
     carbs        REAL NOT NULL CHECK (carbs >= 0),
     fat          REAL NOT NULL CHECK (fat >= 0),
     created_at   TEXT NOT NULL
   );
   CREATE TABLE settings (
     key   TEXT PRIMARY KEY,
     value TEXT NOT NULL
   );`,

  // 3: cache of successful AI lookups (saves Gemini quota on repeats)
  `CREATE TABLE ai_cache (
     key        TEXT PRIMARY KEY,
     value      TEXT NOT NULL,
     created_at TEXT NOT NULL
   );
   CREATE INDEX IF NOT EXISTS idx_log_entries_dedupe ON log_entries(date, created_at);`,

  // 4: AI lookups per day and per key (demo mode's quota; unused otherwise)
  `CREATE TABLE ai_usage (
     day   TEXT    NOT NULL,
     key   TEXT    NOT NULL,
     count INTEGER NOT NULL,
     PRIMARY KEY (day, key)
   );`,
];

function migrate(db: DatabaseSync) {
  const { user_version: current } = db.prepare("PRAGMA user_version").get() as { user_version: number };
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.exec("BEGIN");
    try {
      db.exec(MIGRATIONS[v]);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
}

function openDbs(): Map<string, DatabaseSync> {
  return (globalForDb.__calorieDbs ??= new Map());
}

function open(file: string, seed?: (db: DatabaseSync) => void): DatabaseSync {
  const dbs = openDbs();
  const cached = dbs.get(file);
  if (cached) {
    // Map order doubles as least-recently-used order.
    dbs.delete(file);
    dbs.set(file, cached);
    return cached;
  }
  while (dbs.size >= MAX_OPEN) closeFile(dbs.keys().next().value!);

  const isNew = file === ":memory:" || !fs.existsSync(file);
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA journal_mode = WAL;");
  migrate(db);
  if (isNew && seed) seed(db);
  dbs.set(file, db);
  return db;
}

function closeFile(file: string) {
  const dbs = openDbs();
  dbs.get(file)?.close();
  dbs.delete(file);
}

/** The current database: your log, or in demo mode this visitor's sample copy. */
export function getDb(): DatabaseSync {
  if (!isDemo()) return open(mainPath());
  const visitor = currentVisitor();
  if (visitor) lastSeen.set(visitor, Date.now());
  const file = dbPath();
  // A new visitor copy is about to be created: enforce the cap now, not at the next sweep.
  if (!openDbs().has(file) && !fs.existsSync(file)) pruneVisitors(Date.now(), true, 1);
  return open(file, seedDemo);
}

/** Shared across visitors in demo mode (AI cache, AI quota); otherwise the main database. */
function getSharedDb(): DatabaseSync {
  return isDemo() ? open(path.join(demoDir(), "shared.db")) : open(mainPath());
}

/** Close every connection (used by tests to release the files). */
export function closeDb() {
  for (const file of [...openDbs().keys()]) closeFile(file);
}

// ---------------------------------------------------------------- demo mode

/** A visitor's sample copy is deleted after this long without a request. */
export const DEMO_IDLE_HOURS = 24;
/** Never keep more visitor copies than this (oldest go first). */
const DEMO_MAX_VISITORS = 500;
const PRUNE_EVERY_MS = 10 * 60_000;

const lastSeen = new Map<string, number>();
let lastPrune = 0;

/** Fill a new visitor database with two weeks of sample meals, custom foods and goals. */
function seedDemo(db: DatabaseSync) {
  const created = new Date().toISOString();
  db.exec("BEGIN");
  try {
    const customIds = DEMO_CUSTOM_FOODS.map((f) =>
      Number(
        db
          .prepare(
            `INSERT INTO custom_foods (name, emoji, serving_size, calories, protein, carbs, fat, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(f.name, f.emoji, f.servingSize, f.calories, f.protein, f.carbs, f.fat, created).lastInsertRowid
      )
    );
    const insert = db.prepare(
      `INSERT INTO log_entries
        (date, meal, food_id, name, emoji, serving_size, servings, calories, protein, carbs, fat, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const e of demoEntries(toDateKey(new Date()))) {
      const food: (NewCustomFood & { id: string }) | undefined =
        "catalog" in e.food
          ? getFoodById(e.food.catalog)
          : { ...DEMO_CUSTOM_FOODS[e.food.custom], id: `${CUSTOM_PREFIX}${customIds[e.food.custom]}` };
      if (!food) continue;
      insert.run(e.date, e.meal, food.id, food.name, food.emoji, food.servingSize, e.servings,
                 food.calories, food.protein, food.carbs, food.fat, e.createdAt);
    }
    db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run(GOALS_KEY, JSON.stringify(DEMO_GOALS));
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

function removeFiles(file: string) {
  closeFile(file);
  for (const f of [file, `${file}-wal`, `${file}-shm`]) {
    try {
      fs.rmSync(f, { force: true });
    } catch {
      /* in use on Windows; the next prune retries */
    }
  }
}

/** Throw away a visitor's sample copy; the next request starts fresh from the sample data. */
export function resetVisitor(visitor: string) {
  if (!isVisitorId(visitor)) return;
  lastSeen.delete(visitor);
  removeFiles(visitorPath(visitor));
}

/**
 * Delete visitor copies idle for DEMO_IDLE_HOURS, and the oldest beyond DEMO_MAX_VISITORS.
 * Cheap to call on every request: it only scans the folder every few minutes.
 * `reserve` leaves room under the cap for copies about to be created.
 */
export function pruneVisitors(now = Date.now(), force = false, reserve = 0) {
  if (!force && now - lastPrune < PRUNE_EVERY_MS) return;
  lastPrune = now;
  let files: string[];
  try {
    files = fs.readdirSync(demoDir());
  } catch {
    return;
  }
  const visitors = files
    .filter((f) => f.endsWith(".db") && isVisitorId(f.slice(0, -3)))
    .map((f) => {
      const id = f.slice(0, -3);
      const file = visitorPath(id);
      const mtimes = [file, `${file}-wal`].map((p) => {
        try {
          return fs.statSync(p).mtimeMs;
        } catch {
          return 0;
        }
      });
      return { id, active: Math.max(lastSeen.get(id) ?? 0, ...mtimes) };
    })
    .sort((a, b) => b.active - a.active); // most recent first
  visitors.forEach((v, i) => {
    if (now - v.active > DEMO_IDLE_HOURS * 3_600_000 || i >= DEMO_MAX_VISITORS - reserve) resetVisitor(v.id);
  });
}

/**
 * Count one AI lookup against every limit, or refuse if any is reached.
 * Keys look like "all", "ip:1.2.3.4", "visitor:<id>"; counts are per UTC day.
 */
export function takeAiQuota(limits: { key: string; max: number }[]): { ok: true } | { ok: false; key: string } {
  const db = getSharedDb();
  const day = new Date().toISOString().slice(0, 10);
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("DELETE FROM ai_usage WHERE day < ?").run(day);
    const read = db.prepare("SELECT count FROM ai_usage WHERE day = ? AND key = ?");
    for (const { key, max } of limits) {
      const row = read.get(day, key) as { count: number } | undefined;
      if ((row?.count ?? 0) >= max) {
        db.exec("ROLLBACK");
        return { ok: false, key };
      }
    }
    const bump = db.prepare(
      `INSERT INTO ai_usage (day, key, count) VALUES (?, ?, 1)
       ON CONFLICT(day, key) DO UPDATE SET count = count + 1`
    );
    for (const { key } of limits) bump.run(day, key);
    db.exec("COMMIT");
    return { ok: true };
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export function aiUsage(key: string): number {
  const day = new Date().toISOString().slice(0, 10);
  const row = getSharedDb().prepare("SELECT count FROM ai_usage WHERE day = ? AND key = ?").get(day, key) as
    | { count: number }
    | undefined;
  return row?.count ?? 0;
}

// ---------------------------------------------------------------- log entries

interface LogRow {
  id: number;
  date: string;
  meal: Meal;
  food_id: string;
  name: string;
  emoji: string;
  serving_size: string;
  servings: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  created_at: string;
}

function toEntry(row: LogRow): LogEntry {
  return {
    id: Number(row.id),
    date: row.date,
    meal: row.meal,
    foodId: row.food_id,
    name: row.name,
    emoji: row.emoji,
    servingSize: row.serving_size,
    servings: row.servings,
    calories: row.calories,
    protein: row.protein,
    carbs: row.carbs,
    fat: row.fat,
    createdAt: row.created_at,
  };
}

export function listEntries(date: string): LogEntry[] {
  const rows = getDb()
    .prepare("SELECT * FROM log_entries WHERE date = ? ORDER BY created_at ASC, id ASC")
    .all(date) as unknown as LogRow[];
  return rows.map(toEntry);
}

/** Every entry, oldest first (for CSV export). */
export function listAllEntries(): LogEntry[] {
  const rows = getDb()
    .prepare("SELECT * FROM log_entries ORDER BY date ASC, created_at ASC, id ASC")
    .all() as unknown as LogRow[];
  return rows.map(toEntry);
}

export function addEntry(date: string, food: Food, servings: number, meal: Meal): LogEntry {
  const result = getDb()
    .prepare(
      `INSERT INTO log_entries
        (date, meal, food_id, name, emoji, serving_size, servings, calories, protein, carbs, fat, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      date,
      meal,
      food.id,
      food.name,
      food.emoji,
      food.servingSize,
      servings,
      food.calories,
      food.protein,
      food.carbs,
      food.fat,
      new Date().toISOString()
    );
  return getEntry(Number(result.lastInsertRowid))!;
}

/**
 * Log several foods at once, atomically (all rows or none). Used for AI results,
 * where foods aren't in the catalog: each row stores the food's nutrition snapshot.
 */
export function addEntries(
  date: string,
  meal: Meal,
  items: { food: Food; servings: number }[]
): LogEntry[] {
  const db = getDb();
  db.exec("BEGIN");
  try {
    const ids = items.map(({ food, servings }) => {
      const r = db
        .prepare(
          `INSERT INTO log_entries
            (date, meal, food_id, name, emoji, serving_size, servings, calories, protein, carbs, fat, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(date, meal, food.id, food.name, food.emoji, food.servingSize, servings,
             food.calories, food.protein, food.carbs, food.fat, new Date().toISOString());
      return Number(r.lastInsertRowid);
    });
    db.exec("COMMIT");
    return ids.map((id) => getEntry(id)!);
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export function getEntry(id: number): LogEntry | undefined {
  const row = getDb().prepare("SELECT * FROM log_entries WHERE id = ?").get(id) as unknown as
    | LogRow
    | undefined;
  return row ? toEntry(row) : undefined;
}

export function updateEntry(id: number, patch: { servings?: number; meal?: Meal }): LogEntry | undefined {
  const db = getDb();
  if (patch.servings !== undefined) db.prepare("UPDATE log_entries SET servings = ? WHERE id = ?").run(patch.servings, id);
  if (patch.meal !== undefined) db.prepare("UPDATE log_entries SET meal = ? WHERE id = ?").run(patch.meal, id);
  return getEntry(id);
}

export function deleteEntry(id: number): boolean {
  const result = getDb().prepare("DELETE FROM log_entries WHERE id = ?").run(id);
  return Number(result.changes) > 0;
}

/** Per-day totals for every date in [from, to] that has entries. */
export function dailyTotals(from: string, to: string): DayTotals[] {
  const rows = getDb()
    .prepare(
      `SELECT date,
              COUNT(*)                 AS entries,
              SUM(calories * servings) AS calories,
              SUM(protein  * servings) AS protein,
              SUM(carbs    * servings) AS carbs,
              SUM(fat      * servings) AS fat
         FROM log_entries
        WHERE date BETWEEN ? AND ?
        GROUP BY date
        ORDER BY date`
    )
    .all(from, to) as unknown as DayTotals[];
  return rows.map((r) => ({ ...r, entries: Number(r.entries) }));
}

// ---------------------------------------------------------------- custom foods

interface CustomFoodRow {
  id: number;
  name: string;
  emoji: string;
  serving_size: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

export const CUSTOM_PREFIX = "custom-";

function toFood(row: CustomFoodRow): Food {
  return {
    id: `${CUSTOM_PREFIX}${row.id}`,
    name: row.name,
    emoji: row.emoji,
    category: "Custom",
    servingSize: row.serving_size,
    calories: row.calories,
    protein: row.protein,
    carbs: row.carbs,
    fat: row.fat,
    custom: true,
  };
}

export function listCustomFoods(): Food[] {
  const rows = getDb().prepare("SELECT * FROM custom_foods ORDER BY name COLLATE NOCASE").all() as unknown as
    CustomFoodRow[];
  return rows.map(toFood);
}

/** Accepts "custom-12" style ids. */
export function getCustomFood(foodId: string): Food | undefined {
  if (!foodId.startsWith(CUSTOM_PREFIX)) return undefined;
  const id = Number(foodId.slice(CUSTOM_PREFIX.length));
  if (!Number.isInteger(id)) return undefined;
  const row = getDb().prepare("SELECT * FROM custom_foods WHERE id = ?").get(id) as unknown as
    | CustomFoodRow
    | undefined;
  return row ? toFood(row) : undefined;
}

/** An existing custom food with the same name, serving size and calories (case-insensitive). */
export function findCustomFood(food: NewCustomFood): Food | undefined {
  const row = getDb()
    .prepare(
      `SELECT * FROM custom_foods
        WHERE name = ? COLLATE NOCASE AND serving_size = ? COLLATE NOCASE AND calories = ?
        LIMIT 1`
    )
    .get(food.name, food.servingSize, food.calories) as unknown as CustomFoodRow | undefined;
  return row ? toFood(row) : undefined;
}

export function addCustomFood(food: NewCustomFood): Food {
  const result = getDb()
    .prepare(
      `INSERT INTO custom_foods (name, emoji, serving_size, calories, protein, carbs, fat, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      food.name,
      food.emoji,
      food.servingSize,
      food.calories,
      food.protein,
      food.carbs,
      food.fat,
      new Date().toISOString()
    );
  return getCustomFood(`${CUSTOM_PREFIX}${Number(result.lastInsertRowid)}`)!;
}

/** Edit a custom food. Past log entries keep their snapshot; only future adds use the new values. */
export function updateCustomFood(foodId: string, food: NewCustomFood): Food | undefined {
  if (!getCustomFood(foodId)) return undefined;
  const id = Number(foodId.slice(CUSTOM_PREFIX.length));
  getDb()
    .prepare(
      `UPDATE custom_foods
          SET name = ?, emoji = ?, serving_size = ?, calories = ?, protein = ?, carbs = ?, fat = ?
        WHERE id = ?`
    )
    .run(food.name, food.emoji, food.servingSize, food.calories, food.protein, food.carbs, food.fat, id);
  return getCustomFood(foodId);
}

/** Deleting a custom food keeps past log entries (they hold a snapshot). */
export function deleteCustomFood(foodId: string): boolean {
  if (!foodId.startsWith(CUSTOM_PREFIX)) return false;
  const id = Number(foodId.slice(CUSTOM_PREFIX.length));
  const result = getDb().prepare("DELETE FROM custom_foods WHERE id = ?").run(id);
  return Number(result.changes) > 0;
}

// ---------------------------------------------------------------- settings

const GOALS_KEY = "goals";

export function getGoals(): Goals {
  const row = getDb().prepare("SELECT value FROM settings WHERE key = ?").get(GOALS_KEY) as
    | { value: string }
    | undefined;
  if (!row) return { ...DEFAULT_GOALS };
  try {
    return { ...DEFAULT_GOALS, ...(JSON.parse(row.value) as Partial<Goals>) };
  } catch {
    return { ...DEFAULT_GOALS };
  }
}

export function saveGoals(goals: Goals): Goals {
  getDb()
    .prepare(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    )
    .run(GOALS_KEY, JSON.stringify(goals));
  return getGoals();
}

// ---------------------------------------------------------------- AI lookup cache

/** Cached AI results older than this are ignored and pruned. */
export const AI_CACHE_DAYS = 30;

function cacheCutoff(): string {
  return new Date(Date.now() - AI_CACHE_DAYS * 86_400_000).toISOString();
}

export function getAiCache<T>(key: string): T | undefined {
  const row = getSharedDb()
    .prepare("SELECT value FROM ai_cache WHERE key = ? AND created_at >= ?")
    .get(key, cacheCutoff()) as { value: string } | undefined;
  if (!row) return undefined;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return undefined;
  }
}

export function putAiCache(key: string, value: unknown) {
  const db = getSharedDb();
  db.prepare("DELETE FROM ai_cache WHERE created_at < ?").run(cacheCutoff());
  db.prepare(
    `INSERT INTO ai_cache (key, value, created_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, created_at = excluded.created_at`
  ).run(key, JSON.stringify(value), new Date().toISOString());
}

// ---------------------------------------------------------------- backup / restore

export function exportBackup(): Backup {
  return {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    goals: getGoals(),
    customFoods: listCustomFoods().map(({ name, emoji, servingSize, calories, protein, carbs, fat }) => ({
      name, emoji, servingSize, calories, protein, carbs, fat,
    })),
    entries: listAllEntries().map(({ id: _id, ...rest }) => rest),
  };
}

/**
 * Merge a parsed backup into the database in one transaction. Never deletes:
 * entries that already exist (same date, name and created_at) and identical
 * custom foods are skipped, so restoring twice is harmless.
 */
export function restoreBackup(backup: ParsedBackup): RestoreResult {
  const db = getDb();
  const result: RestoreResult = {
    entriesAdded: 0, entriesSkipped: 0, foodsAdded: 0, foodsSkipped: 0, goalsRestored: false, invalid: backup.skipped,
  };
  const exists = db.prepare("SELECT 1 FROM log_entries WHERE date = ? AND created_at = ? AND name = ? LIMIT 1");
  const insert = db.prepare(
    `INSERT INTO log_entries
      (date, meal, food_id, name, emoji, serving_size, servings, calories, protein, carbs, fat, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  db.exec("BEGIN");
  try {
    for (const e of backup.entries) {
      if (exists.get(e.date, e.createdAt, e.name)) {
        result.entriesSkipped++;
        continue;
      }
      insert.run(e.date, e.meal, e.foodId, e.name, e.emoji, e.servingSize, e.servings,
                 e.calories, e.protein, e.carbs, e.fat, e.createdAt);
      result.entriesAdded++;
    }
    for (const f of backup.customFoods) {
      if (findCustomFood(f)) {
        result.foodsSkipped++;
        continue;
      }
      addCustomFood(f);
      result.foodsAdded++;
    }
    if (backup.goals) {
      saveGoals(backup.goals);
      result.goalsRestored = true;
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  return result;
}
