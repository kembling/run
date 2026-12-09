"use client";

import { MAX_SERVINGS, MEALS, MIN_SERVINGS, fmtGrams } from "@/lib/nutrition";
import type { LogEntry, Meal } from "@/lib/types";

interface Props {
  entries: LogEntry[];
  loading: boolean;
  onUpdateEntry: (id: number, patch: { servings?: number; meal?: Meal }) => void;
  onRemove: (id: number) => void;
}

const STEP = 0.5;

function formatServings(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, "");
}

export default function DailyLog({ entries, loading, onUpdateEntry, onRemove }: Props) {
  const stepBtn =
    "grid h-7 w-7 place-items-center rounded-md text-stone-600 hover:bg-stone-200 disabled:opacity-30 disabled:hover:bg-transparent";

  const groups = MEALS.map((m) => ({ ...m, items: entries.filter((e) => e.meal === m.id) })).filter(
    (g) => g.items.length > 0
  );

  return (
    <section aria-label="Food log" className="rounded-xl border border-stone-200 bg-white">
      <div className="flex items-center justify-between gap-2 border-b border-stone-200 p-4">
        <div className="flex items-baseline gap-2.5">
          <h2 className="text-xl font-semibold">Food log</h2>
          <span className="text-sm text-stone-500">
            {entries.length} {entries.length === 1 ? "item" : "items"}
          </span>
        </div>
        <a
          href="/api/export"
          download
          className="rounded-md px-2 py-1 text-sm font-semibold text-brand-700 hover:bg-brand-50"
          title="Download every logged entry as a CSV file"
        >
          Export CSV
        </a>
      </div>

      {loading ? (
        <ul className="space-y-2 p-4" aria-busy>
          {[0, 1, 2].map((i) => (
            <li key={i} className="h-14 animate-pulse rounded-lg bg-stone-100" />
          ))}
        </ul>
      ) : entries.length === 0 ? (
        <div className="px-6 py-12">
          <p className="text-lg font-semibold">Nothing logged yet</p>
          <p className="mt-1 max-w-[42ch] text-[0.9375rem] text-stone-600">
            Pick a meal, then add a food from the list, describe what you ate, or take a photo of it.
          </p>
        </div>
      ) : (
        <div>
          {groups.map((g) => {
            const kcal = g.items.reduce((s, e) => s + e.calories * e.servings, 0);
            return (
              <div key={g.id} data-testid={`meal-${g.id}`}>
                <div className="flex items-center justify-between border-b border-stone-200 bg-stone-50 px-4 py-2 text-sm">
                  <span className="flex items-center gap-2 font-semibold">
                    <span aria-hidden className="h-3 w-3 rounded-[3px]" style={{ background: `var(--meal-${g.id})` }} />
                    {g.label}
                  </span>
                  <span className="font-semibold tabular-nums text-stone-700">{Math.round(kcal).toLocaleString()} kcal</span>
                </div>
                <ul className="divide-y divide-stone-200/70">
                  {g.items.map((e) => {
                    const pending = e.id < 0;
                    const decrease = Math.max(MIN_SERVINGS, e.servings - (e.servings > STEP ? STEP : MIN_SERVINGS));
                    const increase = Math.min(MAX_SERVINGS, e.servings + STEP);
                    return (
                      <li key={e.id} className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 ${pending ? "opacity-60" : ""}`}>
                        <span className="text-2xl" aria-hidden>
                          {e.emoji}
                        </span>
                        <div className="min-w-0 flex-1 basis-48">
                          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                            <p className="max-w-full truncate text-[0.9375rem] font-medium">{e.name}</p>
                            <select
                              value={e.meal}
                              disabled={pending}
                              onChange={(ev) => onUpdateEntry(e.id, { meal: ev.target.value as Meal })}
                              aria-label={`Move ${e.name} to meal`}
                              title="Move to another meal"
                              className="shrink-0 cursor-pointer rounded-md border border-stone-200 bg-white py-0.5 pl-1.5 pr-1 text-[11px] font-medium text-stone-600 hover:border-stone-300 hover:text-stone-900 focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:opacity-50"
                            >
                              {MEALS.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <p className="flex flex-wrap gap-x-2.5 text-xs text-stone-500 tabular-nums">
                            <span className="mr-1">
                              {formatServings(e.servings)} × {e.servingSize}
                            </span>
                            <span>P {fmtGrams(e.protein * e.servings)}g</span>
                            <span>C {fmtGrams(e.carbs * e.servings)}g</span>
                            <span>F {fmtGrams(e.fat * e.servings)}g</span>
                          </p>
                        </div>

                        {/* Controls stay inline on wide rows and wrap to their own line on phones */}
                        <div className="ml-auto flex items-center gap-3">
                        <div className="flex items-center rounded-lg bg-stone-100" aria-label="Servings">
                          <button
                            className={stepBtn}
                            disabled={pending || e.servings <= MIN_SERVINGS}
                            onClick={() => onUpdateEntry(e.id, { servings: decrease })}
                            aria-label={`Decrease servings of ${e.name}`}
                          >
                            −
                          </button>
                          <span className="w-9 text-center text-xs font-semibold tabular-nums">
                            {formatServings(e.servings)}
                          </span>
                          <button
                            className={stepBtn}
                            disabled={pending || e.servings >= MAX_SERVINGS}
                            onClick={() => onUpdateEntry(e.id, { servings: increase })}
                            aria-label={`Increase servings of ${e.name}`}
                          >
                            +
                          </button>
                        </div>

                        <span className="w-20 whitespace-nowrap text-right">
                          <span className="figure text-lg">{Math.round(e.calories * e.servings)}</span>{" "}
                          <span className="text-xs text-stone-500">kcal</span>
                        </span>
                        <button
                          onClick={() => onRemove(e.id)}
                          disabled={pending}
                          aria-label={`Remove ${e.name}`}
                          className="grid h-8 w-8 place-items-center rounded-full text-stone-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                        >
                          ✕
                        </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
