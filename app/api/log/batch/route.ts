import { NextResponse } from "next/server";
import { addEntries } from "@/lib/db";
import { isMeal, isValidDateKey, isValidServings, parseCustomFood } from "@/lib/nutrition";
import type { Food } from "@/lib/types";
import { withVisitor } from "@/lib/demo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SOURCES = ["ai-text", "ai-image"] as const;
type Source = (typeof SOURCES)[number];
const MAX_ITEMS = 20;

/**
 * POST /api/log/batch
 * { date, meal, source: "ai-text" | "ai-image", items: [{ food: {name, emoji?, servingSize, calories, protein, carbs, fat}, servings? }] }
 * -> LogEntry[] (201). All items are saved in one transaction, or none are.
 *
 * Used for AI lookups: the foods aren't in the catalog, so each entry stores the
 * nutrition snapshot it was given (validated with the same rules as custom foods).
 */
export const POST = withVisitor(async function POST(request: Request) {
  let body: { date?: unknown; meal?: unknown; source?: unknown; items?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!isValidDateKey(body.date)) return NextResponse.json({ error: "date must be YYYY-MM-DD" }, { status: 400 });
  if (!isMeal(body.meal)) {
    return NextResponse.json({ error: "meal must be breakfast, lunch, dinner or snacks" }, { status: 400 });
  }
  if (!SOURCES.includes(body.source as Source)) {
    return NextResponse.json({ error: `source must be one of ${SOURCES.join(", ")}` }, { status: 400 });
  }
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > MAX_ITEMS) {
    return NextResponse.json({ error: `items must be a list of 1–${MAX_ITEMS} foods` }, { status: 400 });
  }

  const items: { food: Food; servings: number }[] = [];
  for (const [i, raw] of body.items.entries()) {
    const it = (raw ?? {}) as { food?: unknown; servings?: unknown };
    const parsed = parseCustomFood(it.food);
    if (!parsed.ok) return NextResponse.json({ error: `items[${i}]: ${parsed.error}` }, { status: 400 });
    const servings = it.servings ?? 1;
    if (!isValidServings(servings)) {
      return NextResponse.json({ error: `items[${i}]: servings must be between 0.25 and 20` }, { status: 400 });
    }
    items.push({ food: { ...parsed.value, id: body.source as Source, category: "Custom" }, servings });
  }

  return NextResponse.json(addEntries(body.date, body.meal, items), { status: 201 });
});
