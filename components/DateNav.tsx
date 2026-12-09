"use client";

import { shiftDateKey, toDateKey } from "@/lib/nutrition";

interface Props {
  date: string;
  onChange: (date: string) => void;
}

function label(date: string): string {
  const today = toDateKey(new Date());
  if (date === today) return "Today";
  if (date === shiftDateKey(today, -1)) return "Yesterday";
  if (date === shiftDateKey(today, 1)) return "Tomorrow";
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export default function DateNav({ date, onChange }: Props) {
  const today = toDateKey(new Date());
  const btn =
    "grid h-9 w-9 place-items-center rounded-lg text-xl text-stone-600 hover:bg-stone-200/60 hover:text-stone-900";

  return (
    <nav aria-label="Choose day" className="flex items-center gap-0.5">
      {date !== today && (
        <button
          onClick={() => onChange(today)}
          className="mr-1 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-brand-700 hover:bg-brand-50"
        >
          Jump to today
        </button>
      )}
      <button className={btn} onClick={() => onChange(shiftDateKey(date, -1))} aria-label="Previous day">
        ‹
      </button>
      <span className="min-w-28 text-center text-[0.9375rem] font-semibold">{label(date)}</span>
      <button className={btn} onClick={() => onChange(shiftDateKey(date, 1))} aria-label="Next day">
        ›
      </button>
    </nav>
  );
}
