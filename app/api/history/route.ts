import { NextResponse } from "next/server";
import { dailyTotals } from "@/lib/db";
import { isValidDateKey, shiftDateKey } from "@/lib/nutrition";
import type { DayTotals } from "@/lib/types";
import { withVisitor } from "@/lib/demo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/history?end=YYYY-MM-DD&days=7  -> DayTotals[] (one per day, oldest first, zeros for empty days)
export const GET = withVisitor(async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const end = params.get("end");
  const days = Number(params.get("days") ?? 7);
  if (!isValidDateKey(end)) {
    return NextResponse.json({ error: "Query param `end` must be YYYY-MM-DD" }, { status: 400 });
  }
  if (!Number.isInteger(days) || days < 1 || days > 366) {
    return NextResponse.json({ error: "days must be an integer from 1 to 366" }, { status: 400 });
  }

  const start = shiftDateKey(end, -(days - 1));
  const byDate = new Map(dailyTotals(start, end).map((d) => [d.date, d]));
  const series: DayTotals[] = [];
  for (let i = 0; i < days; i++) {
    const date = shiftDateKey(start, i);
    series.push(byDate.get(date) ?? { date, entries: 0, calories: 0, protein: 0, carbs: 0, fat: 0 });
  }
  return NextResponse.json(series);
});
