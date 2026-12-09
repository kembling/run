export type FoodCategory =
  | "Protein"
  | "Grains"
  | "Fruit"
  | "Vegetables"
  | "Dairy"
  | "Fats & Nuts"
  | "Snacks"
  | "Custom";

/** A food that can be logged. Nutrition values are per ONE serving. */
export interface Food {
  id: string; // catalog foods: kebab-case; custom foods: "custom-<n>"
  name: string;
  emoji: string;
  category: FoodCategory;
  servingSize: string;
  calories: number;
  protein: number; // grams
  carbs: number; // grams
  fat: number; // grams
  custom?: boolean;
}

export type Meal = "breakfast" | "lunch" | "dinner" | "snacks";

/** One row in the daily food log. Nutrition values are per ONE serving (snapshot at log time). */
export interface LogEntry {
  id: number;
  date: string; // YYYY-MM-DD (local date of the user)
  meal: Meal;
  foodId: string;
  name: string;
  emoji: string;
  servingSize: string;
  servings: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  createdAt: string; // ISO timestamp
}

export interface Totals {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

/** Daily targets. Same shape as Totals. */
export type Goals = Totals;

export interface DayTotals extends Totals {
  date: string;
  entries: number;
}

/** Fields needed to create a custom food. */
export type NewCustomFood = Pick<
  Food,
  "name" | "emoji" | "servingSize" | "calories" | "protein" | "carbs" | "fat"
>;
