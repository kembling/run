"use client";

import { useState } from "react";
import { GOAL_LIMITS } from "@/lib/nutrition";
import type { Goals } from "@/lib/types";
import Dialog, { inputClass, primaryButton, secondaryButton } from "./Dialog";

interface Props {
  open: boolean;
  goals: Goals;
  onClose: () => void;
  onSave: (goals: Goals) => Promise<void>;
}

const FIELDS: { key: keyof Goals; label: string; unit: string }[] = [
  { key: "calories", label: "Calories", unit: "kcal" },
  { key: "protein", label: "Protein", unit: "g" },
  { key: "carbs", label: "Carbs", unit: "g" },
  { key: "fat", label: "Fat", unit: "g" },
];

export default function GoalsDialog({ open, goals, onClose, onSave }: Props) {
  return (
    <Dialog title="Daily goals" open={open} onClose={onClose}>
      {/* Remount the form each time it opens so it starts from the saved goals */}
      {open && <GoalsForm goals={goals} onClose={onClose} onSave={onSave} />}
    </Dialog>
  );
}

function GoalsForm({ goals, onClose, onSave }: Omit<Props, "open">) {
  const [draft, setDraft] = useState<Record<keyof Goals, string>>({
    calories: String(goals.calories),
    protein: String(goals.protein),
    carbs: String(goals.carbs),
    fat: String(goals.fat),
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const macroKcal = Number(draft.protein) * 4 + Number(draft.carbs) * 4 + Number(draft.fat) * 9;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const next = {} as Goals;
    for (const { key, label } of FIELDS) {
      const n = Number(draft[key]);
      const { min, max } = GOAL_LIMITS[key];
      if (draft[key].trim() === "" || !Number.isFinite(n) || n < min || n > max) {
        setError(`${label} must be between ${min} and ${max}.`);
        return;
      }
      next[key] = Math.round(n);
    }
    setSaving(true);
    try {
      await onSave(next);
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="grid grid-cols-2 gap-4">
        {FIELDS.map(({ key, label, unit }) => (
          <label key={key} className="text-sm font-medium text-stone-700">
            {label} <span className="font-normal text-stone-400">({unit})</span>
            <input
              type="number"
              inputMode="numeric"
              min={GOAL_LIMITS[key].min}
              max={GOAL_LIMITS[key].max}
              value={draft[key]}
              onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
              className={`${inputClass} mt-1 tabular-nums`}
            />
          </label>
        ))}
      </div>
      <p className="mt-3 text-xs text-stone-500">
        Your macro goals add up to{" "}
        <span className="font-semibold tabular-nums">{Number.isFinite(macroKcal) ? Math.round(macroKcal) : "—"}</span>{" "}
        kcal (protein and carbs 4 kcal/g, fat 9 kcal/g).
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {error}
        </p>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" onClick={onClose} className={secondaryButton}>
          Cancel
        </button>
        <button type="submit" disabled={saving} className={primaryButton}>
          {saving ? "Saving…" : "Save goals"}
        </button>
      </div>
    </form>
  );
}
