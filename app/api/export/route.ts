import { listAllEntries } from "@/lib/db";
import { csvCell } from "@/lib/nutrition";
import { withVisitor } from "@/lib/demo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const HEADER = [
  "date",
  "meal",
  "food",
  "serving_size",
  "servings",
  "calories",
  "protein_g",
  "carbs_g",
  "fat_g",
  "logged_at",
];

const round1 = (n: number) => Math.round(n * 10) / 10;

// GET /api/export  -> CSV of every log entry (totals already multiplied by servings)
export const GET = withVisitor(async function GET() {
  const lines = [HEADER.join(",")];
  for (const e of listAllEntries()) {
    lines.push(
      [
        e.date,
        e.meal,
        e.name,
        e.servingSize,
        e.servings,
        Math.round(e.calories * e.servings),
        round1(e.protein * e.servings),
        round1(e.carbs * e.servings),
        round1(e.fat * e.servings),
        e.createdAt,
      ]
        .map(csvCell)
        .join(",")
    );
  }
  // Leading BOM so Excel detects UTF-8 (food names may contain non-ASCII characters).
  const body = "\uFEFF" + lines.join("\r\n") + "\r\n";
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="calorie-log.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
