import { NextResponse } from "next/server";
import { MAX_BACKUP_BYTES, parseBackup } from "@/lib/backup";
import { exportBackup, restoreBackup } from "@/lib/db";
import { toDateKey } from "@/lib/nutrition";
import { withVisitor } from "@/lib/demo";
import { isDemo } from "@/lib/visitor";

const DEMO_MAX_BACKUP_BYTES = 1024 * 1024;

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/backup  -> JSON file: every log entry, custom food and the goals.
export const GET = withVisitor(async function GET() {
  const body = JSON.stringify(exportBackup(), null, 2);
  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="calorie-tracker-backup-${toDateKey(new Date())}.json"`,
      "Cache-Control": "no-store",
    },
  });
});

// POST /api/backup  <backup JSON>  -> RestoreResult. Merges; never deletes anything.
export const POST = withVisitor(async function POST(request: Request) {
  // The public demo keeps visitor copies small: 1 MB still holds years of entries.
  const max = isDemo() ? DEMO_MAX_BACKUP_BYTES : MAX_BACKUP_BYTES;
  const tooLarge = () =>
    NextResponse.json({ error: `Backup file is too large (max ${max / 1024 / 1024} MB)` }, { status: 413 });
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > max) return tooLarge();
  const text = await request.text();
  if (text.length > max) return tooLarge();
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "That file isn't valid JSON" }, { status: 400 });
  }
  const parsed = parseBackup(raw);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  return NextResponse.json(restoreBackup(parsed.value));
});
