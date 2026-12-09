"use client";

import { useEffect, useRef, useState } from "react";
import type { AiSource, BatchItem } from "@/lib/api";
import { MEALS } from "@/lib/nutrition";
import type { Food, Meal, NewCustomFood } from "@/lib/types";
import AiPhotoLookup from "./AiPhotoLookup";
import AiTextLookup from "./AiTextLookup";
import FoodSearch from "./FoodSearch";

type Tab = "quick" | "describe" | "photo";

const TABS: { id: Tab; label: string }[] = [
  { id: "quick", label: "Quick add" },
  { id: "describe", label: "Describe" },
  { id: "photo", label: "Photo" },
];

interface Props {
  foods: Food[];
  meal: Meal;
  onMealChange: (meal: Meal) => void;
  onAdd: (food: Food) => void;
  onAddMany: (source: AiSource, items: BatchItem[]) => Promise<void>;
  onCreateCustom: (initialName: string) => void;
  onDeleteCustom: (food: Food) => void;
  onEditCustom: (food: Food) => void;
  onSaveCustom: (food: NewCustomFood) => Promise<void>;
}

/**
 * The "Add food" card: meal picker + three ways to add food.
 * All three tab panels stay mounted (only hidden), so an in-flight AI lookup or
 * an unconfirmed result survives switching tabs.
 */
export default function AddFoodPanel({ foods, meal, onMealChange, onAdd, onAddMany, onCreateCustom, onDeleteCustom, onEditCustom, onSaveCustom }: Props) {
  const [tab, setTab] = useState<Tab>("quick");
  const [askAi, setAskAi] = useState<{ text: string; id: number } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const mealLabel = MEALS.find((m) => m.id === meal)?.label ?? "Snacks";
  const customFoods = foods.filter((f) => f.custom);

  // "/" anywhere (outside inputs and dialogs) jumps to Quick add search.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      if (e.key === "/" && !["INPUT", "TEXTAREA"].includes(target.tagName) && !target.closest("dialog")) {
        e.preventDefault();
        setTab("quick");
        requestAnimationFrame(() => searchRef.current?.focus());
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const confirmFor = (source: AiSource) => async (items: BatchItem[]) => {
    await onAddMany(source, items);
    setToast(`Added ${items.length} ${items.length === 1 ? "item" : "items"} to ${mealLabel}`);
  };

  return (
    <section aria-label="Add food" className="flex max-h-[52rem] min-w-0 flex-col rounded-xl border border-stone-200 bg-white">
      <div className="border-b border-stone-200 px-4 pt-4">
        <h2 className="mb-3 text-xl font-semibold">Add food</h2>

        {/* Which meal new items go into (applies to all three tabs). Swatches match the tape. */}
        <div role="radiogroup" aria-label="Add to meal" className="mb-4 grid grid-cols-4 gap-1.5">
          {MEALS.map((m) => {
            const active = meal === m.id;
            return (
              <button
                key={m.id}
                role="radio"
                aria-checked={active}
                onClick={() => onMealChange(m.id)}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-sm font-semibold transition-colors ${
                  active
                    ? "border-stone-900 bg-stone-900 text-white"
                    : "border-stone-200 text-stone-600 hover:border-stone-400 hover:text-stone-900"
                }`}
              >
                <span aria-hidden className="hidden h-2.5 w-2.5 shrink-0 rounded-[3px] sm:block" style={{ background: `var(--meal-${m.id})` }} />
                {m.label}
              </button>
            );
          })}
        </div>

        <div role="tablist" aria-label="How to add food" className="-mb-px flex gap-5">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`panel-${t.id}`}
              onClick={() => setTab(t.id)}
              className={`border-b-2 pb-2.5 pt-1 text-[0.9375rem] font-semibold transition-colors ${
                tab === t.id ? "border-stone-900 text-stone-900" : "border-transparent text-stone-500 hover:text-stone-800"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {toast && (
        <p role="status" className="mx-4 mt-3 rounded-lg bg-brand-50 px-3 py-2 text-sm font-medium text-brand-700">
          ✓ {toast}
        </p>
      )}

      <div id="panel-quick" role="tabpanel" aria-labelledby="tab-quick" hidden={tab !== "quick"} className="flex min-h-0 flex-1 flex-col">
        <FoodSearch
          foods={foods}
          onAdd={onAdd}
          onCreateCustom={onCreateCustom}
          onDeleteCustom={onDeleteCustom}
          onEditCustom={onEditCustom}
          searchRef={searchRef}
          onAskAi={(text) => {
            setTab("describe");
            setAskAi({ text, id: Date.now() });
          }}
        />
      </div>
      <div id="panel-describe" role="tabpanel" aria-labelledby="tab-describe" hidden={tab !== "describe"} className="overflow-y-auto">
        <AiTextLookup
          mealLabel={mealLabel}
          onConfirm={confirmFor("ai-text")}
          request={askAi}
          customFoods={customFoods}
          onSaveCustom={onSaveCustom}
        />
      </div>
      <div id="panel-photo" role="tabpanel" aria-labelledby="tab-photo" hidden={tab !== "photo"} className="overflow-y-auto">
        <AiPhotoLookup
          mealLabel={mealLabel}
          onConfirm={confirmFor("ai-image")}
          customFoods={customFoods}
          onSaveCustom={onSaveCustom}
        />
      </div>
    </section>
  );
}
