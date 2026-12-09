import { describe, expect, it } from "vitest";
import { FOODS, getFoodById, searchFoods } from "@/lib/foods";
import {
  csvCell,
  fmtGrams,
  isValidDateKey,
  isValidServings,
  mealForHour,
  parseCustomFood,
  parseGoals,
  shiftDateKey,
  sumTotals,
  toDateKey,
} from "@/lib/nutrition";
import type { LogEntry } from "@/lib/types";

const entry = (over: Partial<LogEntry>): LogEntry => ({
  id: 1,
  date: "2026-12-08",
  meal: "lunch",
  foodId: "x",
  name: "x",
  emoji: "",
  servingSize: "1",
  servings: 1,
  calories: 0,
  protein: 0,
  carbs: 0,
  fat: 0,
  createdAt: "",
  ...over,
});

describe("food catalog", () => {
  it("has 20+ foods with unique ids and complete nutrition", () => {
    expect(FOODS.length).toBeGreaterThanOrEqual(20);
    expect(new Set(FOODS.map((f) => f.id)).size).toBe(FOODS.length);
    for (const f of FOODS) {
      expect(f.servingSize).not.toBe("");
      for (const n of [f.calories, f.protein, f.carbs, f.fat]) expect(n).toBeGreaterThanOrEqual(0);
    }
  });

  it("includes the staples", () => {
    for (const id of ["chicken-breast", "white-rice", "egg", "banana"]) expect(getFoodById(id)).toBeDefined();
  });

  it("searches case-insensitively, requiring every word", () => {
    expect(searchFoods("BANANA").map((f) => f.id)).toEqual(["banana"]);
    expect(searchFoods("rice brown").map((f) => f.id)).toEqual(["brown-rice"]);
    expect(searchFoods("zzz")).toEqual([]);
  });

  it("filters by category and searches a custom list", () => {
    expect(searchFoods("", "Fruit").every((f) => f.category === "Fruit")).toBe(true);
    const custom = [{ ...FOODS[0], id: "custom-1", name: "Mum's lasagna", category: "Custom" as const }];
    expect(searchFoods("lasagna", "All", custom)).toHaveLength(1);
  });
});

describe("totals", () => {
  it("multiplies per-serving values by servings", () => {
    const t = sumTotals([
      entry({ calories: 165, protein: 31, carbs: 0, fat: 3.6, servings: 1.5 }),
      entry({ calories: 105, protein: 1.3, carbs: 27, fat: 0.4, servings: 1 }),
    ]);
    expect(t.calories).toBeCloseTo(352.5);
    expect(t.protein).toBeCloseTo(47.8);
    expect(t.carbs).toBeCloseTo(27);
    expect(t.fat).toBeCloseTo(5.8);
  });

  it("is zero for an empty day", () => {
    expect(sumTotals([])).toEqual({ calories: 0, protein: 0, carbs: 0, fat: 0 });
  });

  it("formats grams", () => {
    expect(fmtGrams(12)).toBe("12");
    expect(fmtGrams(12.04)).toBe("12");
    expect(fmtGrams(12.36)).toBe("12.4");
  });
});

describe("dates", () => {
  it("uses the local calendar day", () => {
    expect(toDateKey(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
  it("shifts across month and year boundaries", () => {
    expect(shiftDateKey("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDateKey("2026-03-01", -1)).toBe("2026-02-28");
  });
  it("validates strictly", () => {
    expect(isValidDateKey("2026-12-08")).toBe(true);
    expect(isValidDateKey("2026-02-31")).toBe(false);
    expect(isValidDateKey("2026-1-5")).toBe(false);
    expect(isValidDateKey(null)).toBe(false);
  });
});

describe("validation", () => {
  it("servings must be within 0.25–20", () => {
    expect(isValidServings(0.25)).toBe(true);
    expect(isValidServings(20)).toBe(true);
    expect(isValidServings(0)).toBe(false);
    expect(isValidServings(21)).toBe(false);
    expect(isValidServings("1")).toBe(false);
    expect(isValidServings(NaN)).toBe(false);
  });

  it("picks a meal from the hour", () => {
    expect(mealForHour(7)).toBe("breakfast");
    expect(mealForHour(12)).toBe("lunch");
    expect(mealForHour(18)).toBe("dinner");
    expect(mealForHour(23)).toBe("snacks");
  });

  it("parses goals", () => {
    expect(parseGoals({ calories: 1800.4, protein: 140, carbs: 180, fat: 60 })).toEqual({
      ok: true,
      value: { calories: 1800, protein: 140, carbs: 180, fat: 60 },
    });
    expect(parseGoals({ calories: 100, protein: 1, carbs: 1, fat: 1 }).ok).toBe(false);
    expect(parseGoals({ calories: 2000 }).ok).toBe(false);
  });

  it("parses custom foods, trimming and defaulting the emoji", () => {
    const r = parseCustomFood({ name: "  Soup ", servingSize: "1 bowl", calories: 210, protein: 9.26, carbs: 20, fat: 8 });
    expect(r).toEqual({
      ok: true,
      value: { name: "Soup", emoji: "🍽️", servingSize: "1 bowl", calories: 210, protein: 9.3, carbs: 20, fat: 8 },
    });
    expect(parseCustomFood({ name: "", servingSize: "1", calories: 1, protein: 0, carbs: 0, fat: 0 }).ok).toBe(false);
    expect(parseCustomFood({ name: "a", servingSize: "1", calories: -1, protein: 0, carbs: 0, fat: 0 }).ok).toBe(false);
  });
});

describe("csvCell", () => {
  it("quotes commas and quotes", () => {
    expect(csvCell('Mum\'s "best", lasagna')).toBe('"Mum\'s ""best"", lasagna"');
    expect(csvCell(12.5)).toBe("12.5");
  });
  it("neutralises spreadsheet formulas", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
  });
});
