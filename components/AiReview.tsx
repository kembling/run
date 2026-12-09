"use client";

import { useState } from "react";
import type { AiAnalysis, AiFoodItem } from "@/lib/ai-nutrition";
import type { BatchItem } from "@/lib/api";
import { MAX_SERVINGS, MIN_SERVINGS, fmtGrams } from "@/lib/nutrition";
import type { Food, NewCustomFood } from "@/lib/types";
import Spinner, { ErrorNotice } from "./Spinner";

interface Props {
  analysis: AiAnalysis;
  mealLabel: string;
  /** Resolves when saved; rejects with a friendly message to show. */
  onConfirm: (items: BatchItem[]) => Promise<void>;
  onDiscard: () => void;
  /** Current custom foods, to show which AI items are already saved. */
  customFoods: Food[];
  /** Save one AI item as a custom food (for one-tap re-use in Quick add). */
  onSaveCustom: (food: NewCustomFood) => Promise<void>;
}

/** The AI item as a custom food: its estimated portion becomes the serving size. */
function toNewFood(item: AiFoodItem): NewCustomFood {
  return {
    name: item.name,
    emoji: item.emoji,
    servingSize: item.servingSize,
    calories: item.calories,
    protein: item.protein,
    carbs: item.carbs,
    fat: item.fat,
  };
}

/** Same matching rule as the server's findCustomFood (name + serving case-insensitive, calories). */
function isSaved(item: AiFoodItem, foods: Food[]): boolean {
  const n = item.name.toLowerCase();
  const s = item.servingSize.toLowerCase();
  return foods.some((f) => f.name.toLowerCase() === n && f.servingSize.toLowerCase() === s && f.calories === item.calories);
}

const STEP = 0.5;
const fmtServings = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ""));

/**
 * Review AI-identified foods before they're logged: every item starts ticked,
 * portions can be scaled, and nothing is saved until the user confirms.
 */
export default function AiReview({ analysis, mealLabel, onConfirm, onDiscard, customFoods, onSaveCustom }: Props) {
  const [rows, setRows] = useState(() => analysis.items.map(() => ({ selected: true, servings: 1 })));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingCustom, setSavingCustom] = useState<Set<number>>(new Set());
  const [saveError, setSaveError] = useState<string | null>(null);

  async function saveCustom(i: number) {
    const item = analysis.items[i];
    setSaveError(null);
    setSavingCustom((prev) => new Set(prev).add(i));
    try {
      await onSaveCustom(toNewFood(item));
    } catch (e) {
      setSaveError(`Couldn't save “${item.name}” to your foods: ${(e as Error).message}`);
    } finally {
      setSavingCustom((prev) => {
        const next = new Set(prev);
        next.delete(i);
        return next;
      });
    }
  }

  const chosen = analysis.items
    .map((item, i) => ({ item, ...rows[i] }))
    .filter((r) => r.selected);
  const total = chosen.reduce((s, r) => s + r.item.calories * r.servings, 0);

  const update = (i: number, patch: Partial<(typeof rows)[number]>) =>
    setRows((prev) => prev.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  async function confirm() {
    setSaving(true);
    setError(null);
    try {
      await onConfirm(
        chosen.map(({ item, servings }) => ({ food: toNewFood(item), servings }))
      );
    } catch (e) {
      setError((e as Error).message || "Couldn't save these foods. Please try again.");
      setSaving(false);
    }
  }

  const stepBtn =
    "grid h-7 w-7 place-items-center rounded-md text-stone-600 hover:bg-stone-200 disabled:opacity-30 disabled:hover:bg-transparent";

  return (
    <div className="rounded-lg border border-stone-200" aria-label="AI results">
      <div className="flex items-center justify-between gap-3 border-b border-stone-200 px-4 py-3">
        <p className="text-[0.9375rem] font-semibold">
          Found {analysis.items.length} {analysis.items.length === 1 ? "food" : "foods"}
        </p>
        <p className="text-xs text-stone-500">Untick anything that's wrong</p>
      </div>

      <ul className="divide-y divide-stone-100">
        {analysis.items.map((item, i) => {
          const { selected, servings } = rows[i];
          const saved = isSaved(item, customFoods);
          const savingThis = savingCustom.has(i);
          const id = `ai-item-${i}`;
          return (
            <li key={i} className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 ${selected ? "" : "opacity-50"}`}>
              <input
                id={id}
                type="checkbox"
                checked={selected}
                onChange={(e) => update(i, { selected: e.target.checked })}
                aria-label={`Include ${item.name}`}
                className="h-4 w-4 accent-brand-600"
              />
              <label htmlFor={id} aria-hidden className="flex min-w-0 flex-1 basis-40 cursor-pointer items-center gap-3">
                <span className="text-2xl" aria-hidden>
                  {item.emoji}
                </span>
                <span className="min-w-0">
                  <span className="block text-[0.9375rem] font-medium leading-snug">
                    {item.name}
                    {item.confidence === "low" && (
                      <span className="ml-2 whitespace-nowrap rounded-full bg-amber-100 px-1.5 py-px text-[11px] font-semibold text-amber-800">
                        Unsure
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 flex flex-wrap gap-x-2.5 text-xs text-stone-500 tabular-nums">
                    <span className="mr-1">{item.servingSize}</span>
                    <span>P {fmtGrams(item.protein)}g</span>
                    <span>C {fmtGrams(item.carbs)}g</span>
                    <span>F {fmtGrams(item.fat)}g</span>
                  </span>
                </span>
              </label>
              <div className="ml-auto flex items-center gap-3">
                <div className="flex items-center rounded-lg bg-stone-100" aria-label={`Portions of ${item.name}`}>
                  <button
                    type="button"
                    className={stepBtn}
                    disabled={!selected || servings <= MIN_SERVINGS}
                    onClick={() => update(i, { servings: Math.max(MIN_SERVINGS, servings - (servings > STEP ? STEP : MIN_SERVINGS)) })}
                    aria-label={`Less ${item.name}`}
                  >
                    −
                  </button>
                  <span className="w-10 text-center text-xs font-semibold tabular-nums">×{fmtServings(servings)}</span>
                  <button
                    type="button"
                    className={stepBtn}
                    disabled={!selected || servings >= MAX_SERVINGS}
                    onClick={() => update(i, { servings: Math.min(MAX_SERVINGS, servings + STEP) })}
                    aria-label={`More ${item.name}`}
                  >
                    +
                  </button>
                </div>
                <span className="w-20 whitespace-nowrap text-right">
                  <span className="figure text-lg">{Math.round(item.calories * servings)}</span>{" "}
                  <span className="text-xs text-stone-500">kcal</span>
                </span>
                {/* Save to "my foods" works independently of ticking/logging */}
                <button
                  type="button"
                  onClick={() => saveCustom(i)}
                  disabled={saved || savingThis}
                  aria-label={saved ? `${item.name} is saved to your foods` : `Save ${item.name} to your foods`}
                  title={saved ? "Saved to your foods (Quick add → Custom)" : "Save to your foods for one-tap re-use"}
                  className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-lg transition-colors ${
                    saved ? "text-amber-500" : "text-stone-400 hover:bg-amber-50 hover:text-amber-500"
                  } disabled:cursor-default`}
                >
                  {savingThis ? <Spinner className="h-4 w-4" /> : saved ? "★" : "☆"}
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      {analysis.notes && (
        <p className="border-t border-stone-100 px-4 py-2 text-xs italic text-stone-500">AI note: {analysis.notes}</p>
      )}
      <p className="border-t border-stone-100 px-4 py-2 text-xs text-stone-500">
        ☆ saves a food to <span className="font-medium">Quick add → Custom</span> so you can add it again with one tap.
      </p>
      {saveError && (
        <div className="px-4 pt-3">
          <ErrorNotice message={saveError} />
        </div>
      )}

      <div className="space-y-3 border-t border-stone-100 px-4 py-3">
        {error && <ErrorNotice message={error} onRetry={confirm} />}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-stone-600">
            Total <span className="font-semibold tabular-nums text-stone-900">{Math.round(total).toLocaleString()} kcal</span>
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onDiscard}
              disabled={saving}
              className="rounded-lg px-3 py-2 text-sm font-semibold text-stone-600 hover:bg-stone-100 disabled:opacity-50"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={confirm}
              disabled={saving || chosen.length === 0}
              className="flex items-center gap-2 rounded-lg bg-yolk px-4 py-2 text-sm font-semibold text-on-yolk hover:bg-yolk-hover disabled:opacity-50"
            >
              {saving && <Spinner className="h-4 w-4" />}
              {saving
                ? "Adding…"
                : chosen.length === 0
                  ? "Nothing selected"
                  : `Add ${chosen.length} ${chosen.length === 1 ? "item" : "items"} to ${mealLabel}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
