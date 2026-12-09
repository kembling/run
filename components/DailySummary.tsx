"use client";

import { MEALS, fmtGrams } from "@/lib/nutrition";
import type { Goals, Meal, Totals } from "@/lib/types";

interface Props {
  totals: Totals;
  /** Calories per meal, for the tape's segments. */
  byMeal: Record<Meal, number>;
  goals: Goals;
  onEditGoals: () => void;
}

const MACROS = [
  { key: "protein", label: "Protein" },
  { key: "carbs", label: "Carbs" },
  { key: "fat", label: "Fat" },
] as const;

/**
 * The day's tape: a ruler (tick every 100 kcal, longer every 500) that fills meal by meal,
 * breakfast lightest to snacks darkest (validated ordinal ramp, see globals.css), up to a
 * goal mark. Past the goal, a red hatch marks the excess, and the text says so too.
 * Each segment is named with its calories below the tape, so colour is never the only cue.
 */
export default function DailySummary({ totals, byMeal, goals, onEditGoals }: Props) {
  const calories = Math.round(totals.calories);
  const goal = goals.calories;
  const remaining = goal - calories;
  const over = remaining < 0;
  const scale = Math.max(goal, calories * 1.04, 1); // the tape always shows the goal mark
  const pct = (kcal: number) => `${(kcal / scale) * 100}%`;
  const segments = MEALS.map((m) => ({ ...m, kcal: byMeal[m.id] ?? 0 })).filter((m) => m.kcal > 0);

  return (
    <section aria-label="Daily totals" className="pb-2">
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        {/* Calorie total */}
        <div>
          <p className="flex items-baseline gap-3">
            <span className="figure text-[4.5rem] leading-[0.85] sm:text-[6rem]" data-testid="calorie-total">
              {calories.toLocaleString()}
            </span>
            <span className="text-lg font-medium text-stone-500">kcal</span>
          </p>
          <p className="mt-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[0.9375rem]">
            <span className="text-stone-600">of {goal.toLocaleString()} kcal</span>
            <span className={`font-semibold ${over ? "text-red-600" : "text-stone-900"}`}>
              {over
                ? `▲ ${Math.abs(remaining).toLocaleString()} kcal over goal`
                : `${remaining.toLocaleString()} kcal remaining`}
            </span>
            <button
              onClick={onEditGoals}
              className="rounded-md px-1.5 py-0.5 text-sm font-semibold text-brand-700 underline decoration-brand-500/40 underline-offset-4 hover:decoration-brand-700"
            >
              Edit goals
            </button>
          </p>
        </div>

        {/* Macros vs goals: quiet rows, no tiles */}
        <dl className="grid grid-cols-3 gap-x-6 gap-y-1 lg:w-[26rem]">
          {MACROS.map((m) => {
            const grams = totals[m.key];
            const macroGoal = goals[m.key];
            const share = macroGoal > 0 ? Math.min(100, (grams / macroGoal) * 100) : 0;
            const left = macroGoal - grams;
            return (
              <div key={m.key} data-testid={`macro-${m.key}`}>
                <dt className="text-sm font-medium text-stone-600">{m.label}</dt>
                <dd>
                  <span className="figure text-[1.75rem] leading-tight">{fmtGrams(grams)}</span>
                  <span className="ml-0.5 text-sm text-stone-500">g</span>
                  <span className="ml-1.5 text-xs text-stone-500 tabular-nums">of {macroGoal} g</span>
                  <div
                    className="mt-1.5 h-1 overflow-hidden rounded-full bg-stone-200"
                    role="progressbar"
                    aria-label={`${m.label} versus goal`}
                    aria-valuenow={Math.round(grams)}
                    aria-valuemin={0}
                    aria-valuemax={macroGoal}
                  >
                    <div
                      className={`h-full rounded-full transition-[width] duration-500 ${left < 0 ? "bg-red-500" : "bg-stone-700"}`}
                      style={{ width: `${share}%` }}
                    />
                  </div>
                  <p className={`mt-1 text-xs tabular-nums ${left < 0 ? "font-medium text-red-600" : "text-stone-500"}`}>
                    {macroGoal === 0 ? "No goal set" : left >= 0 ? `${fmtGrams(left)} g left` : `${fmtGrams(-left)} g over`}
                  </p>
                </dd>
              </div>
            );
          })}
        </dl>
      </div>

      {/* The tape */}
      <div className="relative mt-9">
        <div
          className="absolute bottom-0 top-[-1.4rem] z-10 w-0.5 bg-stone-900"
          style={{ left: `calc(${pct(goal)} - 1px)` }}
          aria-hidden
        >
          <span
            className={`absolute top-0 whitespace-nowrap text-xs font-semibold tabular-nums text-stone-700 ${
              over ? "right-2" : goal / scale > 0.85 ? "right-2" : "left-2"
            }`}
          >
            Goal {goal.toLocaleString()}
          </span>
        </div>
        <div
          className="relative h-12 overflow-hidden rounded-lg border border-stone-300 bg-white"
          role="progressbar"
          aria-label="Calories versus goal"
          aria-valuenow={calories}
          aria-valuemin={0}
          aria-valuemax={goal}
          style={{
            // Ruler: a short tick every 100 kcal, a longer one every 500.
            backgroundImage:
              "linear-gradient(to right, var(--color-stone-300) 1px, transparent 1px), linear-gradient(to right, var(--color-stone-400) 1px, transparent 1px)",
            backgroundSize: `${(100 / scale) * 100}% 28%, ${(500 / scale) * 100}% 55%`,
            backgroundRepeat: "repeat-x",
            backgroundPosition: "left bottom, left bottom",
          }}
        >
          <div className="absolute inset-y-0 left-0 flex w-full">
            {segments.map((s, i) => (
              <div
                key={s.id}
                className={`h-full shrink-0 transition-[width] duration-700 ease-out ${
                  i < segments.length - 1 ? "border-r-2 border-white" : "rounded-r-[4px]"
                }`}
                style={{ width: pct(s.kcal), background: `var(--meal-${s.id})` }}
              />
            ))}
          </div>
          {over && (
            <div
              aria-hidden
              className="absolute inset-y-0"
              style={{
                left: pct(goal),
                width: pct(calories - goal),
                backgroundImage:
                  "repeating-linear-gradient(135deg, var(--color-red-500) 0 2px, transparent 2px 7px)",
              }}
            />
          )}
        </div>
      </div>

      {/* Direct labels: which meal each segment is */}
      <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm" aria-label="Calories by meal">
        {segments.length === 0 ? (
          <li className="text-stone-500">The tape fills meal by meal as you log food.</li>
        ) : (
          segments.map((s) => (
            <li key={s.id} className="flex items-center gap-2">
              <span aria-hidden className="h-3 w-3 rounded-[3px]" style={{ background: `var(--meal-${s.id})` }} />
              <span className="text-stone-600">{s.label}</span>
              <span className="font-semibold tabular-nums">{Math.round(s.kcal).toLocaleString()}</span>
            </li>
          ))
        )}
      </ul>
    </section>
  );
}
