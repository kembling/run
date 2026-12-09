import type { Goals, LogEntry, Meal, NewCustomFood, Totals } from "./types";

export const DEFAULT_GOALS: Goals = { calories: 2000, protein: 120, carbs: 230, fat: 65 };
export const GOAL_LIMITS: Record<keyof Goals, { min: number; max: number }> = {
  calories: { min: 500, max: 10000 },
  protein: { min: 0, max: 1000 },
  carbs: { min: 0, max: 1500 },
  fat: { min: 0, max: 500 },
};

export const MIN_SERVINGS = 0.25;
export const MAX_SERVINGS = 20;

export const MEALS: { id: Meal; label: string; emoji: string }[] = [
  { id: "breakfast", label: "Breakfast", emoji: "🌅" },
  { id: "lunch", label: "Lunch", emoji: "☀️" },
  { id: "dinner", label: "Dinner", emoji: "🌙" },
  { id: "snacks", label: "Snacks", emoji: "🍿" },
];

export function isMeal(v: unknown): v is Meal {
  return typeof v === "string" && MEALS.some((m) => m.id === v);
}

/** Sensible default meal for the current time of day. */
export function mealForHour(hour: number): Meal {
  if (hour < 11) return "breakfast";
  if (hour < 16) return "lunch";
  if (hour < 21) return "dinner";
  return "snacks";
}

export function sumTotals(entries: LogEntry[]): Totals {
  return entries.reduce<Totals>(
    (t, e) => ({
      calories: t.calories + e.calories * e.servings,
      protein: t.protein + e.protein * e.servings,
      carbs: t.carbs + e.carbs * e.servings,
      fat: t.fat + e.fat * e.servings,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 }
  );
}

/** Format a gram value: whole numbers stay whole, otherwise one decimal. */
export function fmtGrams(n: number): string {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

export function isValidServings(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && n >= MIN_SERVINGS && n <= MAX_SERVINGS;
}

/** Local date as YYYY-MM-DD (not UTC — "today" should match the user's clock). */
export function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function shiftDateKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  return toDateKey(new Date(y, m - 1, d + days));
}

/** Strict YYYY-MM-DD check that also rejects impossible dates like 2026-02-31. */
export function isValidDateKey(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  return toDateKey(new Date(y, m - 1, d)) === s;
}

/** Validate goals; returns the cleaned value or an error message. */
export function parseGoals(input: unknown): { ok: true; value: Goals } | { ok: false; error: string } {
  if (typeof input !== "object" || input === null) return { ok: false, error: "Body must be an object" };
  const src = input as Record<string, unknown>;
  const out = {} as Goals;
  for (const key of Object.keys(GOAL_LIMITS) as (keyof Goals)[]) {
    const v = src[key];
    const { min, max } = GOAL_LIMITS[key];
    if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) {
      return { ok: false, error: `${key} must be a number between ${min} and ${max}` };
    }
    out[key] = Math.round(v);
  }
  return { ok: true, value: out };
}

/** Validate a new custom food; returns the cleaned value or an error message. */
export function parseCustomFood(
  input: unknown
): { ok: true; value: NewCustomFood } | { ok: false; error: string } {
  if (typeof input !== "object" || input === null) return { ok: false, error: "Body must be an object" };
  const src = input as Record<string, unknown>;

  const name = typeof src.name === "string" ? src.name.trim() : "";
  if (name.length < 1 || name.length > 60) return { ok: false, error: "name must be 1–60 characters" };

  const servingSize = typeof src.servingSize === "string" ? src.servingSize.trim() : "";
  if (servingSize.length < 1 || servingSize.length > 40) {
    return { ok: false, error: "servingSize must be 1–40 characters" };
  }

  const emojiRaw = typeof src.emoji === "string" ? src.emoji.trim() : "";
  const emoji = emojiRaw && [...emojiRaw].length <= 4 ? emojiRaw : "🍽️";

  const nums = {} as Pick<NewCustomFood, "calories" | "protein" | "carbs" | "fat">;
  const limits = { calories: 5000, protein: 500, carbs: 500, fat: 500 } as const;
  for (const key of Object.keys(limits) as (keyof typeof limits)[]) {
    const v = src[key];
    if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > limits[key]) {
      return { ok: false, error: `${key} must be a number between 0 and ${limits[key]}` };
    }
    nums[key] = Math.round(v * 10) / 10;
  }

  return { ok: true, value: { name, emoji, servingSize, ...nums } };
}

/** Quote a value for CSV (RFC 4180) and neutralise spreadsheet formula injection. */
export function csvCell(v: string | number): string {
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s) && typeof v === "string") s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
