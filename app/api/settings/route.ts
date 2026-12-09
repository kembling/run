import { NextResponse } from "next/server";
import { getGoals, saveGoals } from "@/lib/db";
import { parseGoals } from "@/lib/nutrition";
import { withVisitor } from "@/lib/demo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/settings  -> { goals }
export const GET = withVisitor(async function GET() {
  return NextResponse.json({ goals: getGoals() });
});

// PUT /api/settings  { goals: { calories, protein, carbs, fat } }  -> { goals }
export const PUT = withVisitor(async function PUT(request: Request) {
  let body: { goals?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = parseGoals(body.goals);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  return NextResponse.json({ goals: saveGoals(parsed.value) });
});
