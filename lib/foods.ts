import type { Food, FoodCategory } from "./types";

/**
 * Built-in food catalog. Values are approximate, based on common USDA
 * FoodData Central figures, rounded to whole numbers / one decimal.
 */
export const FOODS: Food[] = [
  // Protein
  { id: "chicken-breast", name: "Chicken breast (grilled)", emoji: "🍗", category: "Protein", servingSize: "100 g", calories: 165, protein: 31, carbs: 0, fat: 3.6 },
  { id: "egg", name: "Egg (large, boiled)", emoji: "🥚", category: "Protein", servingSize: "1 egg (50 g)", calories: 78, protein: 6.3, carbs: 0.6, fat: 5.3 },
  { id: "salmon", name: "Salmon (baked)", emoji: "🐟", category: "Protein", servingSize: "100 g", calories: 206, protein: 22, carbs: 0, fat: 12 },
  { id: "tuna-canned", name: "Tuna (canned in water)", emoji: "🥫", category: "Protein", servingSize: "100 g", calories: 116, protein: 26, carbs: 0, fat: 0.8 },
  { id: "ground-beef", name: "Ground beef (90% lean)", emoji: "🥩", category: "Protein", servingSize: "100 g", calories: 217, protein: 26, carbs: 0, fat: 12 },
  { id: "tofu", name: "Tofu (firm)", emoji: "🧊", category: "Protein", servingSize: "100 g", calories: 144, protein: 17, carbs: 2.8, fat: 8.7 },
  { id: "lentils", name: "Lentils (cooked)", emoji: "🍲", category: "Protein", servingSize: "1 cup (198 g)", calories: 230, protein: 18, carbs: 40, fat: 0.8 },

  // Grains
  { id: "white-rice", name: "White rice (cooked)", emoji: "🍚", category: "Grains", servingSize: "1 cup (158 g)", calories: 205, protein: 4.3, carbs: 45, fat: 0.4 },
  { id: "brown-rice", name: "Brown rice (cooked)", emoji: "🍙", category: "Grains", servingSize: "1 cup (195 g)", calories: 216, protein: 5, carbs: 45, fat: 1.8 },
  { id: "oats", name: "Oatmeal (cooked)", emoji: "🥣", category: "Grains", servingSize: "1 cup (234 g)", calories: 166, protein: 5.9, carbs: 28, fat: 3.6 },
  { id: "bread-whole-wheat", name: "Whole wheat bread", emoji: "🍞", category: "Grains", servingSize: "1 slice (32 g)", calories: 80, protein: 4, carbs: 14, fat: 1.1 },
  { id: "pasta", name: "Pasta (cooked)", emoji: "🍝", category: "Grains", servingSize: "1 cup (140 g)", calories: 221, protein: 8.1, carbs: 43, fat: 1.3 },
  { id: "sweet-potato", name: "Sweet potato (baked)", emoji: "🍠", category: "Grains", servingSize: "1 medium (114 g)", calories: 103, protein: 2.3, carbs: 24, fat: 0.2 },

  // Fruit
  { id: "banana", name: "Banana", emoji: "🍌", category: "Fruit", servingSize: "1 medium (118 g)", calories: 105, protein: 1.3, carbs: 27, fat: 0.4 },
  { id: "apple", name: "Apple", emoji: "🍎", category: "Fruit", servingSize: "1 medium (182 g)", calories: 95, protein: 0.5, carbs: 25, fat: 0.3 },
  { id: "orange", name: "Orange", emoji: "🍊", category: "Fruit", servingSize: "1 medium (131 g)", calories: 62, protein: 1.2, carbs: 15, fat: 0.2 },
  { id: "blueberries", name: "Blueberries", emoji: "🍇", category: "Fruit", servingSize: "1 cup (148 g)", calories: 84, protein: 1.1, carbs: 21, fat: 0.5 },
  { id: "strawberries", name: "Strawberries", emoji: "🍓", category: "Fruit", servingSize: "1 cup (152 g)", calories: 49, protein: 1, carbs: 12, fat: 0.5 },

  // Vegetables
  { id: "broccoli", name: "Broccoli (steamed)", emoji: "🥦", category: "Vegetables", servingSize: "1 cup (156 g)", calories: 55, protein: 3.7, carbs: 11, fat: 0.6 },
  { id: "spinach", name: "Spinach (raw)", emoji: "🥬", category: "Vegetables", servingSize: "2 cups (60 g)", calories: 14, protein: 1.7, carbs: 2.2, fat: 0.2 },
  { id: "carrot", name: "Carrot", emoji: "🥕", category: "Vegetables", servingSize: "1 medium (61 g)", calories: 25, protein: 0.6, carbs: 6, fat: 0.1 },
  { id: "avocado", name: "Avocado", emoji: "🥑", category: "Vegetables", servingSize: "½ fruit (100 g)", calories: 160, protein: 2, carbs: 8.5, fat: 15 },

  // Dairy
  { id: "milk-2", name: "Milk (2%)", emoji: "🥛", category: "Dairy", servingSize: "1 cup (244 ml)", calories: 122, protein: 8.1, carbs: 12, fat: 4.8 },
  { id: "greek-yogurt", name: "Greek yogurt (plain, nonfat)", emoji: "🍶", category: "Dairy", servingSize: "170 g", calories: 100, protein: 17, carbs: 6, fat: 0.7 },
  { id: "cheddar", name: "Cheddar cheese", emoji: "🧀", category: "Dairy", servingSize: "1 oz (28 g)", calories: 113, protein: 7, carbs: 0.4, fat: 9.3 },

  // Fats & Nuts
  { id: "almonds", name: "Almonds", emoji: "🌰", category: "Fats & Nuts", servingSize: "1 oz (28 g)", calories: 164, protein: 6, carbs: 6.1, fat: 14 },
  { id: "peanut-butter", name: "Peanut butter", emoji: "🥜", category: "Fats & Nuts", servingSize: "2 tbsp (32 g)", calories: 188, protein: 8, carbs: 6, fat: 16 },
  { id: "olive-oil", name: "Olive oil", emoji: "🥄", category: "Fats & Nuts", servingSize: "1 tbsp (14 g)", calories: 119, protein: 0, carbs: 0, fat: 13.5 },

  // Snacks
  { id: "dark-chocolate", name: "Dark chocolate (70–85%)", emoji: "🍫", category: "Snacks", servingSize: "1 oz (28 g)", calories: 170, protein: 2.2, carbs: 13, fat: 12 },
  { id: "protein-bar", name: "Protein bar (typical)", emoji: "🍫", category: "Snacks", servingSize: "1 bar (60 g)", calories: 210, protein: 20, carbs: 22, fat: 7 },
];

export const CATEGORIES: FoodCategory[] = [
  "Protein",
  "Grains",
  "Fruit",
  "Vegetables",
  "Dairy",
  "Fats & Nuts",
  "Snacks",
];

const FOODS_BY_ID = new Map(FOODS.map((f) => [f.id, f]));

/** Look up a built-in catalog food (custom foods live in the database). */
export function getFoodById(id: string): Food | undefined {
  return FOODS_BY_ID.get(id);
}

/**
 * Case-insensitive search across name and category; every word must match.
 * Pass `foods` to search a different list (e.g. catalog + custom foods).
 */
export function searchFoods(
  query: string,
  category: FoodCategory | "All" = "All",
  foods: Food[] = FOODS
): Food[] {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return foods.filter((food) => {
    if (category !== "All" && food.category !== category) return false;
    const haystack = `${food.name} ${food.category}`.toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
}
