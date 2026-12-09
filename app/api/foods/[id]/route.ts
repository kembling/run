import { NextResponse } from "next/server";
import { deleteCustomFood, updateCustomFood } from "@/lib/db";
import { parseCustomFood } from "@/lib/nutrition";
import { withVisitor } from "@/lib/demo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

// PUT /api/foods/:id  { name, emoji?, servingSize, calories, protein, carbs, fat }  -> Food
// Past log entries keep the nutrition they were logged with.
export const PUT = withVisitor(async function PUT(request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = parseCustomFood(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const updated = updateCustomFood(id, parsed.value);
  if (!updated) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(updated);
});

// DELETE /api/foods/:id  (id like "custom-3")  -> 204. Past log entries are kept.
export const DELETE = withVisitor(async function DELETE(_request: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  if (!deleteCustomFood(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(null, { status: 204 });
});
