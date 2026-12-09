/**
 * Demo mode (DEMO_MODE=1): per-visitor sample databases, isolation, reset, cleanup and
 * the AI allowance. Everything runs in a temp folder; Gemini is mocked.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_CUSTOM_FOODS, DEMO_DAYS, demoEntries } from "@/lib/demo-data";
import { DEMO_IDLE_HOURS, closeDb, pruneVisitors } from "@/lib/db";
import { shiftDateKey, toDateKey } from "@/lib/nutrition";
import * as logRoute from "@/app/api/log/route";
import * as foodsRoute from "@/app/api/foods/route";
import * as historyRoute from "@/app/api/history/route";
import * as settingsRoute from "@/app/api/settings/route";
import * as demoRoute from "@/app/api/demo/route";
import * as textRoute from "@/app/api/ai/text/route";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "calorie-demo-test-"));
const mainDb = path.join(dir, "personal.db");
const demoDir = path.join(dir, "demo");

beforeEach(() => {
  process.env.DEMO_MODE = "1";
  process.env.DEMO_DATA_DIR = demoDir;
  process.env.CALORIE_DB_PATH = mainDb; // must never be created in demo mode
  process.env.DEMO_AI_PER_VISITOR = "2";
  process.env.DEMO_AI_PER_IP = "100";
  process.env.DEMO_AI_PER_DAY = "100";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

afterAll(() => {
  closeDb();
  delete process.env.DEMO_MODE;
  fs.rmSync(dir, { recursive: true, force: true });
});

const BASE = "http://demo.test";
const today = toDateKey(new Date());
let n = 0;
/** A fresh visitor id (a valid UUID). */
const visitor = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

function req(url: string, who: string | null, method = "GET", body?: unknown, ip = "203.0.113.7") {
  const headers: Record<string, string> = { "Content-Type": "application/json", "x-forwarded-for": ip };
  if (who) headers.cookie = `theme=dark; demo_visitor=${who}`;
  return new Request(BASE + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
}
const json = async (res: Response) => ({ status: res.status, body: await res.json() });
/** Next.js passes the request to every handler, including ones declared without parameters. */
const call = (handler: () => Promise<Response>, request: Request) =>
  (handler as unknown as (r: Request) => Promise<Response>)(request);

describe("sample data", () => {
  it("covers two weeks, leaves today's dinner open, and puts two days over goal", () => {
    const entries = demoEntries("2026-12-09");
    const days = new Set(entries.map((e) => e.date));
    expect(days.size).toBe(DEMO_DAYS);
    expect(days.has("2026-12-09") && days.has(shiftDateKey("2026-12-09", -(DEMO_DAYS - 1)))).toBe(true);
    const todays = entries.filter((e) => e.date === "2026-12-09").map((e) => e.meal);
    expect(new Set(todays)).toEqual(new Set(["breakfast", "lunch"]));
    expect(demoEntries("2026-12-09")).toEqual(entries); // deterministic
  });
});

describe("demo mode", () => {
  it("refuses requests without a visitor cookie instead of sharing a database", async () => {
    const res = await logRoute.GET(req(`/api/log?date=${today}`, null));
    expect(res.status).toBe(401);
    const bad = await logRoute.GET(req(`/api/log?date=${today}`, "../../etc/passwd"));
    expect(bad.status).toBe(401);
  });

  it("seeds a new visitor with sample meals, custom foods and goals", async () => {
    const v = visitor();
    const log = await json(await logRoute.GET(req(`/api/log?date=${today}`, v)));
    expect(log.status).toBe(200);
    expect(log.body.length).toBeGreaterThan(0);
    expect(new Set(log.body.map((e: { meal: string }) => e.meal))).toEqual(new Set(["breakfast", "lunch"]));

    const foods = await json(await call(foodsRoute.GET, req("/api/foods", v)));
    expect(foods.body.map((f: { name: string }) => f.name).sort()).toEqual(DEMO_CUSTOM_FOODS.map((f) => f.name).sort());

    const history = await json(await historyRoute.GET(req(`/api/history?end=${today}&days=14`, v)));
    const logged = history.body.filter((d: { calories: number }) => d.calories > 0);
    expect(logged).toHaveLength(14);
    expect(logged.filter((d: { calories: number }) => d.calories > 2000)).toHaveLength(2);

    const settings = await json(await call(settingsRoute.GET, req("/api/settings", v)));
    expect(settings.body.goals.calories).toBe(2000);
  });

  it("keeps each visitor's changes private and never touches the personal database", async () => {
    const a = visitor();
    const b = visitor();
    const added = await json(await logRoute.POST(req("/api/log", a, "POST", { foodId: "banana", date: today, meal: "dinner" })));
    expect(added.status).toBe(201);

    const seenByA = await json(await logRoute.GET(req(`/api/log?date=${today}`, a)));
    const seenByB = await json(await logRoute.GET(req(`/api/log?date=${today}`, b)));
    expect(seenByA.body.some((e: { meal: string }) => e.meal === "dinner")).toBe(true);
    expect(seenByB.body.some((e: { meal: string }) => e.meal === "dinner")).toBe(false);
    expect(fs.existsSync(mainDb)).toBe(false);
  });

  it("resets a visitor to the sample data", async () => {
    const v = visitor();
    await logRoute.POST(req("/api/log", v, "POST", { foodId: "banana", date: today, meal: "dinner" }));
    const reset = await call(demoRoute.DELETE, req("/api/demo", v, "DELETE"));
    expect(reset.status).toBe(204);
    const after = await json(await logRoute.GET(req(`/api/log?date=${today}`, v)));
    expect(after.body.some((e: { meal: string }) => e.meal === "dinner")).toBe(false);
    expect(after.body.length).toBeGreaterThan(0);
  });

  it("reports its status", async () => {
    const status = await json(await call(demoRoute.GET, req("/api/demo", visitor())));
    expect(status.body).toMatchObject({ demo: true, aiLeft: 2, aiPerDay: 2, idleHours: DEMO_IDLE_HOURS });
  });

  it("deletes visitor copies after a day without use", async () => {
    const v = visitor();
    await logRoute.GET(req(`/api/log?date=${today}`, v));
    const file = path.join(demoDir, `${v}.db`);
    expect(fs.existsSync(file)).toBe(true);
    pruneVisitors(Date.now() + 60_000, true); // still fresh
    expect(fs.existsSync(file)).toBe(true);
    pruneVisitors(Date.now() + (DEMO_IDLE_HOURS + 1) * 3_600_000, true);
    expect(fs.existsSync(file)).toBe(false);
  });
});

describe("demo AI allowance", () => {
  const modelReply = () =>
    new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    items: [{ name: "Toast", emoji: "🍞", servingSize: "1 slice", calories: 80, protein: 3, carbs: 14, fat: 1, confidence: "high" }],
                    notes: "",
                  }),
                },
              ],
            },
            finishReason: "STOP",
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );

  it("limits Gemini calls per visitor, while cached answers stay free", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    const fetchMock = vi.fn(async () => modelReply());
    vi.stubGlobal("fetch", fetchMock);
    const v = visitor();
    const ask = (description: string) => textRoute.POST(req("/api/ai/text", v, "POST", { description }));

    expect((await ask("one slice of toast")).status).toBe(200);
    expect((await ask("two slices of toast")).status).toBe(200);
    const third = await json(await ask("three slices of toast"));
    expect(third.status).toBe(429);
    expect(third.body.code).toBe("demo-limit");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // A repeat is answered from the shared cache: no Gemini call, no quota.
    const repeat = await json(await ask("one slice of toast"));
    expect(repeat.status).toBe(200);
    expect(repeat.body.cached).toBe(true);
    // ...and the cache is shared, so another visitor's identical question is free too.
    const other = await json(await textRoute.POST(req("/api/ai/text", visitor(), "POST", { description: "two slices of toast" })));
    expect(other.body.cached).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("also caps the whole demo per day", async () => {
    process.env.GEMINI_API_KEY = "test-key";
    process.env.DEMO_AI_PER_DAY = "0";
    vi.stubGlobal("fetch", vi.fn(async () => modelReply()));
    const res = await json(await textRoute.POST(req("/api/ai/text", visitor(), "POST", { description: "a bowl of soup" })));
    expect(res.status).toBe(429);
    expect(res.body.error).toMatch(/today's AI lookups/);
  });
});
