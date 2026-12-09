"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { fmtGrams, shiftDateKey } from "@/lib/nutrition";
import type { DayTotals, Goals } from "@/lib/types";

interface Props {
  /** Selected day; the chart shows the N days ending on it. */
  date: string;
  goals: Goals;
  /** Live calorie total for the selected day (so the bar moves as you log). */
  liveCalories?: number;
  onSelect: (date: string) => void;
}

export const RANGES = [7, 30, 90] as const;
export type Range = (typeof RANGES)[number];
const RANGE_KEY = "calorie-tracker:history-range";

function parse(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
}
const weekday = (date: string) => parse(date).toLocaleDateString(undefined, { weekday: "short" });
const shortDate = (date: string) => parse(date).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const longDate = (date: string) =>
  parse(date).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });

const CHART_H = 140; // px, column height
const LABEL_H = 20; // px reserved above the tallest bar for its value label
const PLOT_H = CHART_H - LABEL_H;
const AXIS_H = 24;

function emptyDays(end: string, n: number): DayTotals[] {
  return Array.from({ length: n }, (_, i) => ({
    date: shiftDateKey(end, i - (n - 1)),
    calories: 0,
    entries: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
  }));
}

/**
 * Calorie history bar chart: 7, 30 or 90 days. One series → one brand hue, no legend;
 * the selected day uses a stronger step (validated pair, see globals.css). The goal is a
 * dashed reference line. Over-goal days carry a text marker in the 7-day view, and a
 * count in the header for every range (never colour alone). Hover shows a tooltip;
 * a visually-hidden table gives the data to screen readers.
 */
export default function HistoryChart({ date, goals, liveCalories, onSelect }: Props) {
  const [range, setRange] = useState<Range>(7);
  const [series, setSeries] = useState<DayTotals[] | null>(null);
  const [reloading, setReloading] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const goal = goals.calories;

  // Remember the chosen range.
  useEffect(() => {
    const saved = Number(localStorage.getItem(RANGE_KEY));
    if ((RANGES as readonly number[]).includes(saved)) setRange(saved as Range);
  }, []);

  // Refetch when the window moves; keep the previous frame (dimmed) meanwhile.
  useEffect(() => {
    let cancelled = false;
    setReloading(true);
    api
      .history(date, range)
      .then((rows) => !cancelled && setSeries(rows))
      .catch(() => !cancelled && setSeries(null))
      .finally(() => !cancelled && setReloading(false));
    return () => {
      cancelled = true;
    };
  }, [date, range]);

  function choose(r: Range) {
    setRange(r);
    localStorage.setItem(RANGE_KEY, String(r));
  }

  // While a new range loads, the previous series stays on screen (dimmed) instead of flashing empty.
  const days = (series ?? emptyDays(date, range)).map((d) =>
    d.date === date && liveCalories !== undefined ? { ...d, calories: liveCalories } : d
  );

  const logged = days.filter((d) => d.calories > 0);
  const avg = (k: "calories" | "protein" | "carbs" | "fat") =>
    logged.length ? logged.reduce((s, d) => s + d[k], 0) / logged.length : 0;
  const overCount = logged.filter((d) => d.calories > goal).length;
  const yMax = Math.max(goal * 1.15, ...days.map((d) => d.calories * 1.08), 1);
  const y = (v: number) => (v / yMax) * PLOT_H;

  const dense = days.length > 7;
  const labelEvery = days.length > 30 ? 15 : 7;
  const title = `Last ${range} days`;

  return (
    <section aria-label={title} className="rounded-xl border border-stone-200 bg-white p-5 sm:p-6">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">{title}</h2>
        <div role="radiogroup" aria-label="History range" className="flex gap-1 text-sm font-semibold">
          {RANGES.map((r) => (
            <button
              key={r}
              role="radio"
              aria-checked={range === r}
              onClick={() => choose(r)}
              className={`rounded-full px-3 py-1 transition-colors ${
                range === r ? "bg-stone-900 text-white" : "text-stone-500 hover:bg-stone-100 hover:text-stone-900"
              }`}
            >
              {r}d
            </button>
          ))}
        </div>
      </div>
      <p className="mb-5 text-sm text-stone-600">
        {logged.length > 0 ? (
          <>
            Avg <span className="font-semibold text-stone-800 tabular-nums">{Math.round(avg("calories")).toLocaleString()}</span>{" "}
            kcal over {logged.length} logged {logged.length === 1 ? "day" : "days"}
            <span className="tabular-nums">
              {" "}
              · P {fmtGrams(avg("protein"))} / C {fmtGrams(avg("carbs"))} / F {fmtGrams(avg("fat"))} g
            </span>
            {overCount > 0 && (
              <span className="whitespace-nowrap">
                {" "}
                · <span className="text-red-600">↑</span> {overCount} over goal
              </span>
            )}
          </>
        ) : (
          "No days logged in this window yet"
        )}
      </p>

      <div
        className={`relative transition-opacity ${reloading && series ? "opacity-60" : ""}`}
        style={{ height: CHART_H + AXIS_H }}
      >
        {/* Goal reference line: above the bars (z-[5]) so its label stays readable; tooltips (z-10) sit above it */}
        <div
          className="pointer-events-none absolute inset-x-0 z-[5] border-t border-dashed border-stone-400"
          style={{ bottom: AXIS_H + y(goal) }}
        >
          <span className="absolute -top-5 left-0 bg-white pr-1 text-xs text-stone-500 tabular-nums">
            Goal {goal.toLocaleString()}
          </span>
        </div>
        {/* Baseline */}
        <div className="absolute inset-x-0 border-t border-stone-200" style={{ bottom: AXIS_H }} />

        <div className={`absolute inset-0 flex ${days.length > 30 ? "gap-px" : "gap-[2px]"}`} aria-hidden>
          {days.map((d, i) => {
            const selected = d.date === date;
            const over = d.calories > goal;
            const h = d.calories > 0 ? Math.max(dense ? 2 : 4, y(d.calories)) : 0;
            const showTip = hover === d.date;
            const fromEnd = days.length - 1 - i;
            const showLabel = !dense || fromEnd % labelEvery === 0;
            const tipAlign =
              i < days.length * 0.2 ? "left-0" : i > days.length * 0.8 ? "right-0" : "left-1/2 -translate-x-1/2";
            return (
              <button
                key={d.date}
                tabIndex={-1}
                onClick={() => onSelect(d.date)}
                onMouseEnter={() => setHover(d.date)}
                onMouseLeave={() => setHover((h) => (h === d.date ? null : h))}
                className="group relative flex h-full min-w-0 flex-1 flex-col justify-end"
              >
                {/* Hit target is the whole column; mark is the bar inside it */}
                <div className="relative mx-auto flex w-full max-w-12 flex-col items-center" style={{ height: CHART_H }}>
                  <div className="mt-auto w-full">
                    {!dense && (selected || over) && d.calories > 0 && (
                      <p className="mb-1 text-center text-xs font-semibold tabular-nums text-stone-700">
                        {over && <span className="mr-0.5 text-red-600">↑</span>}
                        {selected ? Math.round(d.calories).toLocaleString() : "over"}
                      </p>
                    )}
                    <div
                      className={`w-full transition-all duration-500 ${dense ? "rounded-t-[2px]" : "rounded-t-[4px]"} ${
                        selected ? "bg-[var(--chart-bar-selected)]" : "bg-[var(--chart-bar)] group-hover:opacity-80"
                      }`}
                      style={{ height: h }}
                    />
                  </div>
                </div>
                <span
                  className={`flex items-end justify-center whitespace-nowrap text-xs ${
                    selected ? "font-semibold text-stone-900" : "text-stone-500"
                  }`}
                  style={{ height: AXIS_H }}
                >
                  {showLabel ? (dense ? shortDate(d.date) : weekday(d.date)) : ""}
                </span>

                {showTip && (
                  <div
                    className={`pointer-events-none absolute bottom-full z-10 mb-1 w-max rounded-lg bg-stone-900 px-3 py-2 text-left text-xs text-white shadow-lg ${tipAlign}`}
                  >
                    <p className="font-semibold">{longDate(d.date)}</p>
                    <p className="tabular-nums">
                      {Math.round(d.calories).toLocaleString()} kcal
                      {d.calories > 0 &&
                        (over
                          ? ` · ${Math.round(d.calories - goal).toLocaleString()} over`
                          : ` · ${Math.round(goal - d.calories).toLocaleString()} under`)}
                    </p>
                    {d.calories > 0 && (
                      <p className="tabular-nums opacity-80">
                        P {fmtGrams(d.protein)} · C {fmtGrams(d.carbs)} · F {fmtGrams(d.fat)} g
                      </p>
                    )}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Accessible data view */}
      <div className="sr-only">
        <table>
          <caption>
            Calories per day for the {range} days ending {longDate(date)}
          </caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">Calories</th>
              <th scope="col">Protein (g)</th>
              <th scope="col">Carbs (g)</th>
              <th scope="col">Fat (g)</th>
              <th scope="col">Versus goal</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.date}>
                <th scope="row">{longDate(d.date)}</th>
                <td>{Math.round(d.calories)}</td>
                <td>{fmtGrams(d.protein)}</td>
                <td>{fmtGrams(d.carbs)}</td>
                <td>{fmtGrams(d.fat)}</td>
                <td>{d.calories > goal ? "over" : "within"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
