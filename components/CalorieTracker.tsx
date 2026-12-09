"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, type AiSource, type BatchItem } from "@/lib/api";
import { FOODS } from "@/lib/foods";
import { DEFAULT_GOALS, mealForHour, sumTotals, toDateKey } from "@/lib/nutrition";
import type { Food, Goals, LogEntry, Meal, NewCustomFood } from "@/lib/types";
import DailySummary from "./DailySummary";
import DateNav from "./DateNav";
import AddFoodPanel from "./AddFoodPanel";
import DailyLog from "./DailyLog";
import HistoryChart from "./HistoryChart";
import GoalsDialog from "./GoalsDialog";
import CustomFoodDialog from "./CustomFoodDialog";
import DataDialog from "./DataDialog";
import ThemeToggle from "./ThemeToggle";
import DemoBanner from "./DemoBanner";
import type { DemoStatus } from "@/app/api/demo/route";

const byName = (a: Food, b: Food) => a.name.localeCompare(b.name);

/** Calorie goal from the first version, which kept it in localStorage. Migrated to SQLite once. */
const LEGACY_GOAL_KEY = "calorie-tracker:goal";

/**
 * Top-level client component. Owns all state:
 *  - which day is shown, and which meal new items go into
 *  - that day's log entries, custom foods and goals (source of truth = SQLite via /api)
 * Log mutations are optimistic: the UI updates immediately, then reconciles
 * with the server response (or rolls back on error).
 */
export default function CalorieTracker() {
  const [date, setDate] = useState<string | null>(null); // null until mounted (avoids SSR/client date mismatch)
  const [meal, setMeal] = useState<Meal>("breakfast");
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [customFoods, setCustomFoods] = useState<Food[]>([]);
  const [goals, setGoals] = useState<Goals>(DEFAULT_GOALS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [dataOpen, setDataOpen] = useState(false);
  /** Bumped after a backup restore so every view reloads from the server. */
  const [dataVersion, setDataVersion] = useState(0);
  /** Custom-food dialog: create (with a prefilled name) or edit an existing food. */
  const [customDialog, setCustomDialog] = useState<{ mode: "create"; name: string } | { mode: "edit"; food: Food } | null>(null);
  const tempId = useRef(-1);
  const entriesRef = useRef(entries);
  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);

  const fail = useCallback((e: unknown) => setError((e as Error).message), []);

  // Initialise on the client: date, default meal, goals (with one-time localStorage migration), custom foods.
  useEffect(() => {
    const now = new Date();
    setDate(toDateKey(now));
    setMeal(mealForHour(now.getHours()));

    api
      .getGoals()
      .then(async (g) => {
        const legacy = Number(localStorage.getItem(LEGACY_GOAL_KEY));
        if (legacy >= 500 && legacy <= 10000 && legacy !== g.calories) {
          g = await api.saveGoals({ ...g, calories: Math.round(legacy) });
        }
        localStorage.removeItem(LEGACY_GOAL_KEY);
        setGoals(g);
      })
      .catch(fail);

  }, [fail]);

  // Custom foods: on mount and after a restore.
  useEffect(() => {
    api.customFoods().then(setCustomFoods).catch(fail);
  }, [fail, dataVersion]);

  const handleRestored = useCallback(() => {
    api.getGoals().then(setGoals).catch(fail);
    setDataVersion((v) => v + 1);
  }, [fail]);

  // Demo mode (public portfolio deployment) shows a banner; a 404 or error just means "not a demo".
  const [demo, setDemo] = useState<DemoStatus | null>(null);
  useEffect(() => {
    api.demoStatus().then((s) => setDemo(s.demo ? s : null)).catch(() => setDemo(null));
  }, []);
  const handleResetDemo = useCallback(async () => {
    try {
      await api.resetDemo();
      handleRestored();
    } catch (e) {
      fail(e);
    }
  }, [fail, handleRestored]);

  // Load entries whenever the date changes.
  useEffect(() => {
    if (!date) return;
    let cancelled = false;
    setLoading(true);
    api
      .list(date)
      .then((rows) => {
        if (cancelled) return;
        setEntries(rows);
        setError(null);
      })
      .catch((e: Error) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [date, dataVersion]);

  const totals = useMemo(() => sumTotals(entries), [entries]);
  const byMeal = useMemo(() => {
    const sums: Record<Meal, number> = { breakfast: 0, lunch: 0, dinner: 0, snacks: 0 };
    for (const e of entries) sums[e.meal] += e.calories * e.servings;
    return sums;
  }, [entries]);
  const allFoods = useMemo(() => [...customFoods, ...FOODS], [customFoods]);

  // ------------------------------------------------------------ log mutations

  const handleAdd = useCallback(
    async (food: Food) => {
      if (!date) return;
      const placeholder: LogEntry = {
        id: tempId.current--,
        date,
        meal,
        foodId: food.id,
        name: food.name,
        emoji: food.emoji,
        servingSize: food.servingSize,
        servings: 1,
        calories: food.calories,
        protein: food.protein,
        carbs: food.carbs,
        fat: food.fat,
        createdAt: new Date().toISOString(),
      };
      setEntries((prev) => [...prev, placeholder]);
      try {
        const saved = await api.add(food.id, 1, date, meal);
        setEntries((prev) => prev.map((e) => (e.id === placeholder.id ? saved : e)));
        setError(null);
      } catch (e) {
        setEntries((prev) => prev.filter((x) => x.id !== placeholder.id));
        fail(e);
      }
    },
    [date, meal, fail]
  );

  /** Change servings and/or move to another meal (optimistic, rolls back on error). */
  /**
   * Log several foods at once (AI results). Optimistic like handleAdd, but errors are
   * re-thrown so the review panel keeps the items and can offer "Try again".
   */
  const handleAddMany = useCallback(
    async (source: AiSource, items: BatchItem[]) => {
      if (!date) return;
      const now = new Date().toISOString();
      const placeholders: LogEntry[] = items.map(({ food, servings }) => ({
        id: tempId.current--,
        date,
        meal,
        foodId: source,
        name: food.name,
        emoji: food.emoji,
        servingSize: food.servingSize,
        servings,
        calories: food.calories,
        protein: food.protein,
        carbs: food.carbs,
        fat: food.fat,
        createdAt: now,
      }));
      const tempIds = new Set(placeholders.map((p) => p.id));
      setEntries((prev) => [...prev, ...placeholders]);
      try {
        const saved = await api.addBatch(date, meal, source, items);
        setEntries((prev) => [...prev.filter((e) => !tempIds.has(e.id)), ...saved]);
        setError(null);
      } catch (e) {
        setEntries((prev) => prev.filter((e) => !tempIds.has(e.id)));
        throw new Error(`Couldn't save to your log: ${(e as Error).message}`);
      }
    },
    [date, meal]
  );

  const handleUpdateEntry = useCallback(
    async (id: number, patch: { servings?: number; meal?: Meal }) => {
      const previous = entriesRef.current.find((e) => e.id === id);
      if (!previous || id < 0) return; // ignore edits to not-yet-saved rows
      setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
      try {
        const saved = await api.updateEntry(id, patch);
        setEntries((prev) => prev.map((e) => (e.id === id ? saved : e)));
        setError(null);
      } catch (e) {
        setEntries((prev) => prev.map((x) => (x.id === id ? previous : x)));
        fail(e);
      }
    },
    [fail]
  );

  const handleRemove = useCallback(
    async (id: number) => {
      const removed = entriesRef.current.find((e) => e.id === id);
      if (id < 0 || !removed) return;
      setEntries((prev) => prev.filter((e) => e.id !== id));
      try {
        await api.remove(id);
        setError(null);
      } catch (e) {
        setEntries((prev) => [...prev, removed].sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
        fail(e);
      }
    },
    [fail]
  );

  // ------------------------------------------------------------ goals & custom foods

  const handleSaveGoals = useCallback(async (next: Goals) => {
    setGoals(await api.saveGoals(next)); // errors surface inside the dialog
  }, []);

  /** Create or edit, depending on how the dialog was opened. Errors surface inside the dialog. */
  const handleSaveCustom = useCallback(
    async (food: NewCustomFood) => {
      if (customDialog?.mode === "edit") {
        const updated = await api.updateCustomFood(customDialog.food.id, food);
        setCustomFoods((prev) => prev.map((f) => (f.id === updated.id ? updated : f)).sort(byName));
      } else {
        const created = await api.addCustomFood(food);
        setCustomFoods((prev) => (prev.some((f) => f.id === created.id) ? prev : [...prev, created].sort(byName)));
      }
    },
    [customDialog]
  );

  /** Save an AI result as a custom food. The server returns the existing one for duplicates. */
  const handleSaveAiAsCustom = useCallback(async (food: NewCustomFood) => {
    const saved = await api.addCustomFood(food); // errors surface in the review panel
    setCustomFoods((prev) =>
      prev.some((f) => f.id === saved.id) ? prev : [...prev, saved].sort((a, b) => a.name.localeCompare(b.name))
    );
  }, []);

  const handleDeleteCustom = useCallback(
    async (food: Food) => {
      if (!window.confirm(`Delete “${food.name}” from your custom foods?\nEntries already logged are kept.`)) return;
      try {
        await api.deleteCustomFood(food.id);
        setCustomFoods((prev) => prev.filter((f) => f.id !== food.id));
      } catch (e) {
        fail(e);
      }
    },
    [fail]
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 lg:py-8">
      {demo && <DemoBanner status={demo} onReset={handleResetDemo} />}
      <header className="mb-8 flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-4">
        <h1 className="text-base font-semibold">Calorie Tracker</h1>
        <div className="flex flex-wrap items-center gap-1.5">
          {date && <DateNav date={date} onChange={setDate} />}
          <button
            type="button"
            onClick={() => setDataOpen(true)}
            aria-label="Backup, restore and export"
            title="Backup, restore and export"
            className="grid h-9 w-9 place-items-center rounded-lg text-stone-600 hover:bg-stone-200/60 hover:text-stone-900"
          >
            {/* Tray with a down arrow: your data, in and out */}
            <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
              <path d="M12 4v10m0 0-4-4m4 4 4-4" />
              <path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
            </svg>
          </button>
          <ThemeToggle />
        </div>
      </header>

      <DailySummary totals={totals} byMeal={byMeal} goals={goals} onEditGoals={() => setGoalsOpen(true)} />

      {error && (
        <div
          role="alert"
          className="mt-6 flex items-center justify-between gap-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <span>{error}</span>
          <button onClick={() => setError(null)} className="font-medium hover:underline">
            Dismiss
          </button>
        </div>
      )}

      <main className="mt-10 grid gap-6 lg:grid-cols-[1fr_1.1fr]">
        <AddFoodPanel
          foods={allFoods}
          meal={meal}
          onMealChange={setMeal}
          onAdd={handleAdd}
          onAddMany={handleAddMany}
          onCreateCustom={(name) => setCustomDialog({ mode: "create", name })}
          onEditCustom={(food) => setCustomDialog({ mode: "edit", food })}
          onDeleteCustom={handleDeleteCustom}
          onSaveCustom={handleSaveAiAsCustom}
        />
        <div className="flex min-w-0 flex-col gap-6">
          <DailyLog
            entries={entries}
            loading={loading || !date}
            onUpdateEntry={handleUpdateEntry}
            onRemove={handleRemove}
          />
          {date && (
            <HistoryChart key={dataVersion} date={date} goals={goals} liveCalories={loading ? undefined : totals.calories} onSelect={setDate} />
          )}
        </div>
      </main>

      <DataDialog open={dataOpen} onClose={() => setDataOpen(false)} onRestored={handleRestored} demo={demo !== null} />
      <GoalsDialog open={goalsOpen} goals={goals} onClose={() => setGoalsOpen(false)} onSave={handleSaveGoals} />
      <CustomFoodDialog
        open={customDialog !== null}
        initialName={customDialog?.mode === "create" ? customDialog.name : ""}
        food={customDialog?.mode === "edit" ? customDialog.food : undefined}
        onClose={() => setCustomDialog(null)}
        onSave={handleSaveCustom}
      />
    </div>
  );
}
