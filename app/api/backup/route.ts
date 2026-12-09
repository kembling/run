import { NextResponse } from "next/server";
import { MAX_BACKUP_BYTES, parseBackup } from "@/lib/backup";
import { exportBackup, restoreBackup } from "@/lib/db";
import { toDateKey } from "@/lib/nutrition";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// GET /api/backup  -> JSON file: every log entry, custom food and the goals.
export async function GET() {
  const body = JSON.stringify(exportBackup(), null, 2);
  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="calorie-tracker-backup-${toDateKey(new Date())}.json"`,
      "Cache-Control": "no-store",
    },
  });
}

// POST /api/backup  <backup JSON>  -> RestoreResult. Merges; never deletes anything.
export async function POST(request: Request) {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BACKUP_BYTES) {
    return NextResponse.json({ error: "Backup file is too large (max 20 MB)" }, { status: 413 });
  }
  const text = await request.text();
  if (text.length > MAX_BACKUP_BYTES) {
    return NextResponse.json({ error: "Backup file is too large (max 20 MB)" }, { status: 413 });
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "That file isn't valid JSON" }, { status: 400 });
  }
  const parsed = parseBackup(raw);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  return NextResponse.json(restoreBackup(parsed.value));
}
