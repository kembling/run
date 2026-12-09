import { isMeal, isValidDateKey, isValidServings, parseCustomFood, parseGoals } from "./nutrition";
import type { Goals, LogEntry, NewCustomFood } from "./types";

/**
 * Backup file format (JSON) and its validation. Pure: shared by the
 * /api/backup route and the unit tests.
 *
 * Restore MERGES into the existing database: entries already present
 * (same date, name and created_at) and identical custom foods are skipped,
 * so restoring the same file twice changes nothing.
 */

export const BACKUP_APP = "calorie-tracker";
export const BACKUP_VERSION = 1;
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;
const MAX_ENTRIES = 200_000;
const MAX_FOODS = 5_000;

export type BackupEntry = Omit<LogEntry, "id">;

export interface Backup {
  app: typeof BACKUP_APP;
  version: typeof BACKUP_VERSION;
  exportedAt: string;
  goals: Goals;
  customFoods: NewCustomFood[];
  entries: BackupEntry[];
}

export interface ParsedBackup {
  goals: Goals | null;
  customFoods: NewCustomFood[];
  entries: BackupEntry[];
  /** Rows that failed validation and will not be restored. */
  skipped: number;
}

function parseEntry(raw: unknown): BackupEntry | null {
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (!isValidDateKey(r.date) || !isMeal(r.meal) || !isValidServings(r.servings)) return null;
  if (typeof r.foodId !== "string" || r.foodId.length < 1 || r.foodId.length > 40) return null;
  if (typeof r.createdAt !== "string" || r.createdAt.length > 40 || Number.isNaN(Date.parse(r.createdAt))) return null;
  const food = parseCustomFood(r);
  if (!food.ok) return null;
  return {
    date: r.date,
    meal: r.meal,
    foodId: r.foodId,
    servings: r.servings,
    createdAt: r.createdAt,
    ...food.value,
  };
}

export function parseBackup(input: unknown): { ok: true; value: ParsedBackup } | { ok: false; error: string } {
  if (typeof input !== "object" || input === null) return { ok: false, error: "Not a backup file" };
  const src = input as Record<string, unknown>;
  if (src.app !== BACKUP_APP) return { ok: false, error: "This isn't a Calorie Tracker backup file" };
  if (src.version !== BACKUP_VERSION) return { ok: false, error: `Unsupported backup version: ${String(src.version)}` };
  if (!Array.isArray(src.entries) || !Array.isArray(src.customFoods)) {
    return { ok: false, error: "Backup is missing its entries or custom foods" };
  }
  if (src.entries.length > MAX_ENTRIES || src.customFoods.length > MAX_FOODS) {
    return { ok: false, error: "Backup is too large" };
  }

  let skipped = 0;
  const entries: BackupEntry[] = [];
  for (const raw of src.entries) {
    const e = parseEntry(raw);
    if (e) entries.push(e);
    else skipped++;
  }
  const customFoods: NewCustomFood[] = [];
  for (const raw of src.customFoods) {
    const f = parseCustomFood(raw);
    if (f.ok) customFoods.push(f.value);
    else skipped++;
  }
  const goals = src.goals === undefined ? null : parseGoals(src.goals);
  if (goals && !goals.ok) skipped++;

  return { ok: true, value: { goals: goals?.ok ? goals.value : null, customFoods, entries, skipped } };
}

/** What a restore did (returned by POST /api/backup). */
export interface RestoreResult {
  entriesAdded: number;
  entriesSkipped: number;
  foodsAdded: number;
  foodsSkipped: number;
  goalsRestored: boolean;
  invalid: number;
}
