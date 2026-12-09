import { NextResponse } from "next/server";
import { deleteEntry, getEntry, updateEntry } from "@/lib/db";
import { isMeal, isValidServings } from "@/lib/nutrition";
import { withVisitor } from "@/lib/demo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

async function parseId(ctx: Ctx): Promise<number | null> {
  const { id } = await ctx.params;
  const n = Number(id);
  return Number.isInteger(n) && n > 0 ? n : null;
}

// PATCH /api/log/:id  { servings?, meal? }  -> LogEntry
export const PATCH = withVisitor(async function PATCH(request: Request, ctx: Ctx) {
  const id = await parseId(ctx);
  if (id === null) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  if (!getEntry(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  let body: { servings?: unknown; meal?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (body.servings === undefined && body.meal === undefined) {
    return NextResponse.json({ error: "Provide servings and/or meal" }, { status: 400 });
  }
  if (body.servings !== undefined && !isValidServings(body.servings)) {
    return NextResponse.json({ error: "servings must be between 0.25 and 20" }, { status: 400 });
  }
  if (body.meal !== undefined && !isMeal(body.meal)) {
    return NextResponse.json({ error: "meal must be breakfast, lunch, dinner or snacks" }, { status: 400 });
  }
  return NextResponse.json(
    updateEntry(id, {
      servings: body.servings as number | undefined,
      meal: body.meal as Parameters<typeof updateEntry>[1]["meal"],
    })
  );
});

// DELETE /api/log/:id  -> 204
export const DELETE = withVisitor(async function DELETE(_request: Request, ctx: Ctx) {
  const id = await parseId(ctx);
  if (id === null) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  if (!deleteEntry(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return new NextResponse(null, { status: 204 });
});
