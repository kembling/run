import { NextResponse } from "next/server";
import { addCustomFood, findCustomFood, listCustomFoods } from "@/lib/db";
import { parseCustomFood } from "@/lib/nutrition";
import { withVisitor } from "@/lib/demo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/foods  -> Food[] (custom foods only; the catalog ships with the client)
export const GET = withVisitor(async function GET() {
  return NextResponse.json(listCustomFoods());
});

// POST /api/foods  { name, emoji?, servingSize, calories, protein, carbs, fat }
//   -> Food, 201 when created; 200 with the existing food if an identical one
//      (same name, serving size and calories) already exists, so saves are idempotent.
export const POST = withVisitor(async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = parseCustomFood(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const existing = findCustomFood(parsed.value);
  if (existing) return NextResponse.json(existing, { status: 200 });
  return NextResponse.json(addCustomFood(parsed.value), { status: 201 });
});
