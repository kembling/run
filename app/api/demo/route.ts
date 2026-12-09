import { NextResponse } from "next/server";
import { DEMO_IDLE_HOURS, aiUsage, resetVisitor } from "@/lib/db";
import { demoLimits, demoSourceUrl, withVisitor } from "@/lib/demo";
import { currentVisitor, isDemo } from "@/lib/visitor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface DemoStatus {
  demo: boolean;
  /** AI lookups this visitor has left today (demo only). */
  aiLeft?: number;
  aiPerDay?: number;
  idleHours?: number;
  sourceUrl?: string | null;
}

// GET /api/demo  -> DemoStatus ({ demo: false } outside demo mode)
export const GET = withVisitor(async function GET() {
  if (!isDemo()) return NextResponse.json({ demo: false } satisfies DemoStatus);
  const { perVisitor } = demoLimits();
  const used = aiUsage(`visitor:${currentVisitor()}`);
  return NextResponse.json({
    demo: true,
    aiLeft: Math.max(0, perVisitor - used),
    aiPerDay: perVisitor,
    idleHours: DEMO_IDLE_HOURS,
    sourceUrl: demoSourceUrl(),
  } satisfies DemoStatus);
});

// DELETE /api/demo  -> 204. Throws away this visitor's copy; the next request re-seeds it.
export const DELETE = withVisitor(async function DELETE() {
  if (!isDemo()) return NextResponse.json({ error: "Only available in the demo" }, { status: 404 });
  resetVisitor(currentVisitor()!);
  return new NextResponse(null, { status: 204 });
});
