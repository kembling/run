"use client";

import { useState } from "react";
import type { Food, NewCustomFood } from "@/lib/types";
import Dialog, { inputClass, primaryButton, secondaryButton } from "./Dialog";

interface Props {
  open: boolean;
  /** Prefills the name when creating. */
  initialName?: string;
  /** When set, the dialog edits this custom food instead of creating one. */
  food?: Food;
  onClose: () => void;
  onSave: (food: NewCustomFood) => Promise<void>;
}

export default function CustomFoodDialog({ open, initialName = "", food, onClose, onSave }: Props) {
  return (
    <Dialog title={food ? "Edit custom food" : "Create a custom food"} open={open} onClose={onClose}>
      {open && (
        <CustomFoodForm
          key={food?.id ?? "new"}
          initialName={initialName}
          food={food}
          onClose={onClose}
          onSave={onSave}
        />
      )}
    </Dialog>
  );
}

type Draft = Record<keyof NewCustomFood, string>;

function CustomFoodForm({ initialName, food, onClose, onSave }: Omit<Props, "open">) {
  const [draft, setDraft] = useState<Draft>(
    food
      ? {
          name: food.name,
          emoji: food.emoji,
          servingSize: food.servingSize,
          calories: String(food.calories),
          protein: String(food.protein),
          carbs: String(food.carbs),
          fat: String(food.fat),
        }
      : { name: initialName ?? "", emoji: "", servingSize: "1 serving", calories: "", protein: "", carbs: "", fat: "" }
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (key: keyof Draft) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setDraft((d) => ({ ...d, [key]: e.target.value }));

  const macroKcal = (Number(draft.protein) || 0) * 4 + (Number(draft.carbs) || 0) * 4 + (Number(draft.fat) || 0) * 9;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.name.trim()) return setError("Give the food a name.");
    if (!draft.servingSize.trim()) return setError("Describe the serving size (e.g. “1 bowl”).");
    const nums = (["calories", "protein", "carbs", "fat"] as const).map((k) => [k, draft[k].trim() === "" ? 0 : Number(draft[k])] as const);
    const bad = nums.find(([, v]) => !Number.isFinite(v) || v < 0);
    if (bad) return setError(`${bad[0]} must be a positive number.`);
    if (draft.calories.trim() === "") return setError("Enter the calories per serving.");

    setSaving(true);
    try {
      await onSave({
        name: draft.name.trim(),
        emoji: draft.emoji.trim(),
        servingSize: draft.servingSize.trim(),
        ...(Object.fromEntries(nums) as Pick<NewCustomFood, "calories" | "protein" | "carbs" | "fat">),
      });
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const numField = (key: "calories" | "protein" | "carbs" | "fat", label: string, unit: string) => (
    <label className="text-sm font-medium text-stone-700">
      {label} <span className="font-normal text-stone-400">({unit})</span>
      <input
        type="number"
        inputMode="decimal"
        min={0}
        step="any"
        value={draft[key]}
        onChange={set(key)}
        placeholder="0"
        className={`${inputClass} mt-1 tabular-nums`}
      />
    </label>
  );

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid grid-cols-[4.5rem_1fr] gap-3">
        <label className="text-sm font-medium text-stone-700">
          Emoji
          <input
            value={draft.emoji}
            onChange={set("emoji")}
            placeholder="🍽️"
            maxLength={8}
            className={`${inputClass} mt-1 text-center`}
          />
        </label>
        <label className="text-sm font-medium text-stone-700">
          Name
          <input
            autoFocus
            value={draft.name}
            onChange={set("name")}
            maxLength={60}
            placeholder="e.g. Mum's lasagna"
            className={`${inputClass} mt-1`}
          />
        </label>
      </div>
      <label className="block text-sm font-medium text-stone-700">
        Serving size
        <input
          value={draft.servingSize}
          onChange={set("servingSize")}
          maxLength={40}
          placeholder="e.g. 1 slice (120 g)"
          className={`${inputClass} mt-1`}
        />
      </label>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {numField("calories", "Calories", "kcal")}
        {numField("protein", "Protein", "g")}
        {numField("carbs", "Carbs", "g")}
        {numField("fat", "Fat", "g")}
      </div>
      {macroKcal > 0 && (
        <p className="text-xs text-stone-500">
          Macros add up to about <span className="font-semibold tabular-nums">{Math.round(macroKcal)}</span> kcal.
        </p>
      )}
      {food && (
        <p className="text-xs text-stone-500">Changes apply to future adds. Entries already in your log keep their values.</p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2 pt-2">
        <button type="button" onClick={onClose} className={secondaryButton}>
          Cancel
        </button>
        <button type="submit" disabled={saving} className={primaryButton}>
          {saving ? "Saving…" : food ? "Save changes" : "Create food"}
        </button>
      </div>
    </form>
  );
}
