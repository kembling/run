import { DEFAULT_GOALS, shiftDateKey } from "./nutrition";
import type { Goals, Meal, NewCustomFood } from "./types";

/**
 * Sample data for demo mode: two weeks of believable meals ending today, so a visitor
 * sees a filled calorie tape, a food log and a history chart straight away.
 * Pure and deterministic (same output for the same day), so it's easy to test.
 */

export const DEMO_DAYS = 14;

/** Custom foods, so the "Custom" category and ✎/🗑 actions have something to show. */
export const DEMO_CUSTOM_FOODS: NewCustomFood[] = [
  { name: "Homemade lasagna", emoji: "🍝", servingSize: "1 square (250 g)", calories: 540, protein: 30, carbs: 45, fat: 26 },
  { name: "Green smoothie", emoji: "🥤", servingSize: "1 glass (400 ml)", calories: 320, protein: 18, carbs: 48, fat: 7 },
];

/** A food reference: a catalog id, or the index of a DEMO_CUSTOM_FOODS item. */
export type DemoFoodRef = { catalog: string } | { custom: number };

export interface DemoEntry {
  date: string;
  meal: Meal;
  food: DemoFoodRef;
  servings: number;
  /** created_at: local-looking timestamp on that day, unique per entry. */
  createdAt: string;
}

const c = (id: string, servings = 1) => ({ food: { catalog: id } as DemoFoodRef, servings });
const own = (index: number, servings = 1) => ({ food: { custom: index } as DemoFoodRef, servings });
type Item = ReturnType<typeof c>;

const BREAKFASTS: Item[][] = [
  [c("oats"), c("banana"), c("milk-2")],
  [c("egg", 2), c("bread-whole-wheat", 2)],
  [c("greek-yogurt"), c("blueberries"), c("almonds")],
];
const LUNCHES: Item[][] = [
  [c("chicken-breast", 1.5), c("brown-rice"), c("broccoli")],
  [c("tuna-canned"), c("bread-whole-wheat", 2), c("apple")],
  [c("lentils"), c("spinach"), c("avocado")],
  [own(1), c("banana")],
];
const DINNERS: Item[][] = [
  [c("salmon", 1.5), c("sweet-potato"), c("broccoli")],
  [own(0), c("spinach")],
  [c("ground-beef", 1.5), c("pasta", 1.5)],
  [c("tofu", 1.5), c("white-rice"), c("carrot")],
];
const SNACKS: Item[][] = [
  [c("apple"), c("peanut-butter")],
  [c("protein-bar")],
  [c("dark-chocolate")],
  [c("orange"), c("almonds")],
];
/** Days (counted back from today) that go over the calorie goal, so the chart shows it. */
const TREAT_DAYS = new Set([4, 10]);

const TIMES: Record<Meal, string> = { breakfast: "08:10", lunch: "12:40", snacks: "16:00", dinner: "19:05" };

export function demoEntries(today: string): DemoEntry[] {
  const out: DemoEntry[] = [];
  for (let back = DEMO_DAYS - 1; back >= 0; back--) {
    const date = shiftDateKey(today, -back);
    const i = DEMO_DAYS - 1 - back; // 0 = oldest day
    const treat = TREAT_DAYS.has(back);
    const meals: [Meal, Item[]][] = [
      ["breakfast", BREAKFASTS[i % BREAKFASTS.length]],
      ["lunch", LUNCHES[i % LUNCHES.length]],
    ];
    // Today stops after lunch, so the visitor has dinner left to add.
    if (back > 0) {
      const dinner = DINNERS[(i * 3) % DINNERS.length];
      meals.push(["snacks", SNACKS[(i + 1) % SNACKS.length]]);
      meals.push(["dinner", treat ? dinner.map((x) => ({ ...x, servings: x.servings + 1 })) : dinner]);
      if (treat) meals.push(["snacks", [c("dark-chocolate", 2)]]);
    }
    let n = 0;
    for (const [meal, items] of meals) {
      for (const item of items) {
        out.push({ date, meal, ...item, createdAt: `${date}T${TIMES[meal]}:${String(n++).padStart(2, "0")}.000Z` });
      }
    }
  }
  return out;
}

export const DEMO_GOALS: Goals = DEFAULT_GOALS;
