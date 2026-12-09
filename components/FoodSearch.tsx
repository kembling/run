"use client";

import { useMemo, useState } from "react";
import { CATEGORIES, searchFoods } from "@/lib/foods";
import { fmtGrams } from "@/lib/nutrition";
import type { Food, FoodCategory } from "@/lib/types";

interface Props {
  foods: Food[]; // catalog + custom
  onAdd: (food: Food) => void;
  onCreateCustom: (initialName: string) => void;
  onDeleteCustom: (food: Food) => void;
  onEditCustom: (food: Food) => void;
  /** Lets the parent focus the search box (the "/" shortcut). */
  searchRef?: React.Ref<HTMLInputElement>;
  /** Offer to send an unmatched search to the AI "Describe" tab. */
  onAskAi?: (text: string) => void;
}

/** "Quick add" tab: instant search over the built-in catalog and custom foods. */
export default function FoodSearch({ foods, onAdd, onCreateCustom, onDeleteCustom, onEditCustom, searchRef, onAskAi }: Props) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<FoodCategory | "All">("All");
  const [flashId, setFlashId] = useState<string | null>(null);

  const hasCustom = foods.some((f) => f.custom);
  const categories: FoodCategory[] = hasCustom ? ["Custom", ...CATEGORIES] : CATEGORIES;
  const activeCategory = category === "Custom" && !hasCustom ? "All" : category;
  const results = useMemo(() => searchFoods(query, activeCategory, foods), [query, activeCategory, foods]);

  function add(food: Food) {
    onAdd(food);
    setFlashId(food.id);
    window.setTimeout(() => setFlashId((id) => (id === food.id ? null : id)), 700);
  }

  const chip = (active: boolean) =>
    `shrink-0 rounded-full px-3 py-1 text-sm font-medium transition-colors ${
      active ? "bg-stone-900 text-white" : "bg-stone-100 text-stone-600 hover:bg-stone-200 hover:text-stone-900"
    }`;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-stone-200 px-4 pb-3 pt-4">
        <div className="relative">
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.25"
            strokeLinecap="round"
            className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-400"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && results[0]) add(results[0]);
              if (e.key === "Escape") setQuery("");
            }}
            placeholder="Search foods…"
            title="Press / to focus · Enter adds the top result"
            aria-label="Search foods"
            className="peer w-full rounded-lg border border-stone-300 bg-stone-50 py-3 pl-12 pr-4 text-base outline-none sm:pr-12 placeholder:text-stone-500 focus:border-brand-500 focus:bg-white focus:ring-4 focus:ring-brand-100"
          />
          <kbd
            aria-hidden
            className="pointer-events-none absolute right-4 top-1/2 hidden -translate-y-1/2 rounded-md border border-stone-300 bg-white px-1.5 py-0.5 font-sans text-xs text-stone-500 peer-focus:hidden sm:block"
          >
            /
          </kbd>
        </div>
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          <button className={chip(activeCategory === "All")} onClick={() => setCategory("All")}>
            All
          </button>
          {categories.map((c) => (
            <button key={c} className={chip(activeCategory === c)} onClick={() => setCategory(c)}>
              {c}
            </button>
          ))}
          <button
            onClick={() => onCreateCustom(query.trim())}
            className="ml-auto shrink-0 rounded-full px-3 py-1 text-sm font-semibold text-brand-700 hover:bg-brand-50"
          >
            + Custom food
          </button>
        </div>
      </div>

      <ul className="flex-1 divide-y divide-stone-200/70 overflow-y-auto" aria-label="Food results">
        {results.length === 0 && (
          <li className="space-y-2 p-8 text-center text-sm text-stone-500">
            <p>No foods match “{query}”.</p>
            <p className="flex flex-wrap justify-center gap-x-3 gap-y-1">
              {onAskAi && query.trim().length >= 2 && (
                <button onClick={() => onAskAi(query.trim())} className="font-semibold text-brand-700 hover:underline">
                  Ask AI about “{query.trim()}”
                </button>
              )}
              <button onClick={() => onCreateCustom(query.trim())} className="font-semibold text-brand-700 hover:underline">
                Create it as a custom food
              </button>
            </p>
          </li>
        )}
        {results.map((food) => (
          <li
            key={food.id}
            className={`group flex items-center gap-3 px-4 py-3 transition-colors ${
              flashId === food.id ? "bg-brand-50" : "hover:bg-stone-50"
            }`}
          >
            <span className="text-2xl" aria-hidden>
              {food.emoji}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[0.9375rem] font-medium">
                {food.name}
                {food.custom && (
                  <span className="ml-2 rounded-full border border-stone-300 px-1.5 py-px text-[11px] font-medium text-stone-600">
                    Custom
                  </span>
                )}
              </p>
              <p className="flex flex-wrap gap-x-2.5 text-xs text-stone-500 tabular-nums">
                <span className="mr-1">{food.servingSize}</span>
                <span>P {fmtGrams(food.protein)}g</span>
                <span>C {fmtGrams(food.carbs)}g</span>
                <span>F {fmtGrams(food.fat)}g</span>
              </p>
            </div>
            <span className="whitespace-nowrap text-stone-700">
              <span className="figure text-lg">{Math.round(food.calories)}</span>{" "}
              <span className="text-xs text-stone-500">kcal</span>
            </span>
            {food.custom && (
              <button
                onClick={() => onEditCustom(food)}
                aria-label={`Edit custom food ${food.name}`}
                title="Edit custom food"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                ✎
              </button>
            )}
            {food.custom && (
              <button
                onClick={() => onDeleteCustom(food)}
                aria-label={`Delete custom food ${food.name}`}
                title="Delete custom food"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-stone-400 hover:bg-red-50 hover:text-red-600"
              >
                🗑
              </button>
            )}
            <button
              onClick={() => add(food)}
              aria-label={`Add ${food.name}`}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-yolk text-xl font-semibold text-on-yolk hover:bg-yolk-hover active:scale-95"
            >
              {flashId === food.id ? "✓" : "+"}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
