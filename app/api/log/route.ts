import { NextResponse } from "next/server";
import { addEntry, getCustomFood, listEntries } from "@/lib/db";
import { getFoodById } from "@/lib/foods";
import { isMeal, isValidDateKey, isValidServings } from "@/lib/nutrition";
import { withVisitor } from "@/lib/demo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/log?date=YYYY-MM-DD  -> LogEntry[]
export const GET = withVisitor(async function GET(request: Request) {
  const date = new URL(request.url).searchParams.get("date");
  if (!isValidDateKey(date)) {
    return NextResponse.json({ error: "Query param `date` must be YYYY-MM-DD" }, { status: 400 });
  }
  return NextResponse.json(listEntries(date));
});

// POST /api/log  { foodId, servings?, date, meal? }  -> LogEntry
export const POST = withVisitor(async function POST(request: Request) {
  let body: { foodId?: unknown; servings?: unknown; date?: unknown; meal?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const food =
    typeof body.foodId === "string" ? (getFoodById(body.foodId) ?? getCustomFood(body.foodId)) : undefined;
  if (!food) return NextResponse.json({ error: "Unknown foodId" }, { status: 400 });

  const servings = body.servings ?? 1;
  if (!isValidServings(servings)) {
    return NextResponse.json({ error: "servings must be between 0.25 and 20" }, { status: 400 });
  }
  if (!isValidDateKey(body.date)) {
    return NextResponse.json({ error: "date must be YYYY-MM-DD" }, { status: 400 });
  }
  const meal = body.meal ?? "snacks";
  if (!isMeal(meal)) {
    return NextResponse.json({ error: "meal must be breakfast, lunch, dinner or snacks" }, { status: 400 });
  }

  return NextResponse.json(addEntry(body.date, food, servings, meal), { status: 201 });
});
