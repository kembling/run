/**
 * Route-handler tests: call the exported GET/POST/... functions directly with
 * Request objects, against a throwaway SQLite file (never your real data).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/lib/db";
import * as logRoute from "@/app/api/log/route";
import * as logIdRoute from "@/app/api/log/[id]/route";
import * as foodsRoute from "@/app/api/foods/route";
import * as foodIdRoute from "@/app/api/foods/[id]/route";
import * as settingsRoute from "@/app/api/settings/route";
import * as historyRoute from "@/app/api/history/route";
import * as exportRoute from "@/app/api/export/route";
import * as batchRoute from "@/app/api/log/batch/route";
import * as backupRoute from "@/app/api/backup/route";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "calorie-test-"));
process.env.CALORIE_DB_PATH = path.join(dir, "test.db");

const BASE = "http://test.local";
const DAY = "2026-12-08";

function req(url: string, method = "GET", body?: unknown) {
  return new Request(BASE + url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
}
const ctx = (id: string | number) => ({ params: Promise.resolve({ id: String(id) }) });

async function addFood(foodId: string, extra: Record<string, unknown> = {}) {
  const res = await logRoute.POST(req("/api/log", "POST", { foodId, date: DAY, ...extra }));
  return { res, body: await res.json() };
}

beforeEach(() => {
  getDb().exec("DELETE FROM log_entries; DELETE FROM custom_foods; DELETE FROM settings; DELETE FROM ai_cache;");
});

afterAll(() => {
  closeDb();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("database", () => {
  it("runs every migration", () => {
    const { user_version } = getDb().prepare("PRAGMA user_version").get() as { user_version: number };
    expect(user_version).toBe(3);
  });
});

describe("/api/log", () => {
  it("adds, lists, updates and deletes entries", async () => {
    const { res, body } = await addFood("chicken-breast", { servings: 1.5, meal: "lunch" });
    expect(res.status).toBe(201);
    expect(body).toMatchObject({ name: "Chicken breast (grilled)", servings: 1.5, meal: "lunch", calories: 165 });

    const list = await (await logRoute.GET(req(`/api/log?date=${DAY}`))).json();
    expect(list).toHaveLength(1);

    const patched = await (await logIdRoute.PATCH(req("", "PATCH", { servings: 2, meal: "dinner" }), ctx(body.id))).json();
    expect(patched).toMatchObject({ servings: 2, meal: "dinner" });

    expect((await logIdRoute.DELETE(req(""), ctx(body.id))).status).toBe(204);
    expect((await logIdRoute.DELETE(req(""), ctx(body.id))).status).toBe(404);
  });

  it("defaults to 1 serving in snacks", async () => {
    const { body } = await addFood("banana");
    expect(body).toMatchObject({ servings: 1, meal: "snacks" });
  });

  it("rejects bad input with 400", async () => {
    expect((await addFood("not-a-food")).res.status).toBe(400);
    expect((await addFood("egg", { servings: 0 })).res.status).toBe(400);
    expect((await addFood("egg", { meal: "brunch" })).res.status).toBe(400);
    expect((await addFood("egg", { date: "2026-02-31" })).res.status).toBe(400);
    expect((await logRoute.POST(req("/api/log", "POST", "{nope"))).status).toBe(400);
    expect((await logRoute.GET(req("/api/log?date=today"))).status).toBe(400);
    const { body } = await addFood("egg");
    expect((await logIdRoute.PATCH(req("", "PATCH", {}), ctx(body.id))).status).toBe(400);
    expect((await logIdRoute.PATCH(req("", "PATCH", { servings: 1 }), ctx("abc"))).status).toBe(400);
  });
});

describe("/api/foods", () => {
  it("creates a custom food that can be logged, and deleting it keeps the log", async () => {
    const created = await foodsRoute.POST(
      req("/api/foods", "POST", { name: "Lasagna", emoji: "🍝", servingSize: "1 slice", calories: 350, protein: 20, carbs: 30, fat: 15 })
    );
    expect(created.status).toBe(201);
    const food = await created.json();
    expect(food).toMatchObject({ id: expect.stringMatching(/^custom-\d+$/), category: "Custom", custom: true });

    expect(await (await foodsRoute.GET()).json()).toHaveLength(1);

    const { res } = await addFood(food.id);
    expect(res.status).toBe(201);

    expect((await foodIdRoute.DELETE(req(""), ctx(food.id))).status).toBe(204);
    expect(await (await foodsRoute.GET()).json()).toHaveLength(0);
    expect(await (await logRoute.GET(req(`/api/log?date=${DAY}`))).json()).toHaveLength(1);
    expect((await addFood(food.id)).res.status).toBe(400);
  });

  it("returns the existing food instead of creating a duplicate", async () => {
    const body = { name: "Chicken Curry", emoji: "🍛", servingSize: "1 bowl (300 g)", calories: 450, protein: 30, carbs: 40, fat: 18 };
    const first = await foodsRoute.POST(req("/api/foods", "POST", body));
    expect(first.status).toBe(201);
    const again = await foodsRoute.POST(req("/api/foods", "POST", { ...body, name: "chicken curry", servingSize: "1 BOWL (300 g)" }));
    expect(again.status).toBe(200);
    expect((await again.json()).id).toBe((await first.json()).id);
    // Different calories → a genuinely different food
    expect((await foodsRoute.POST(req("/api/foods", "POST", { ...body, calories: 500 }))).status).toBe(201);
    expect(await (await foodsRoute.GET()).json()).toHaveLength(2);
  });

  it("validates custom foods", async () => {
    const res = await foodsRoute.POST(req("/api/foods", "POST", { name: "x", servingSize: "1", calories: -5, protein: 0, carbs: 0, fat: 0 }));
    expect(res.status).toBe(400);
    expect((await foodIdRoute.DELETE(req(""), ctx("custom-999"))).status).toBe(404);
    expect((await foodIdRoute.DELETE(req(""), ctx("banana"))).status).toBe(404);
  });
});

describe("/api/settings", () => {
  it("returns defaults, then saved goals", async () => {
    expect((await (await settingsRoute.GET()).json()).goals.calories).toBe(2000);
    const goals = { calories: 1800, protein: 150, carbs: 160, fat: 60 };
    const put = await settingsRoute.PUT(req("/api/settings", "PUT", { goals }));
    expect((await put.json()).goals).toEqual(goals);
    expect((await (await settingsRoute.GET()).json()).goals).toEqual(goals);
  });

  it("rejects invalid goals", async () => {
    const res = await settingsRoute.PUT(req("/api/settings", "PUT", { goals: { calories: 50, protein: 1, carbs: 1, fat: 1 } }));
    expect(res.status).toBe(400);
  });
});

describe("/api/history", () => {
  it("returns one row per day with zeros for empty days", async () => {
    await addFood("banana"); // 105 on DAY
    await logRoute.POST(req("/api/log", "POST", { foodId: "egg", servings: 2, date: "2026-12-06" })); // 156
    const series = await (await historyRoute.GET(req(`/api/history?end=${DAY}&days=7`))).json();
    expect(series).toHaveLength(7);
    expect(series[0].date).toBe("2026-12-02");
    expect(series[6]).toMatchObject({ date: DAY, calories: 105, entries: 1 });
    expect(series[4]).toMatchObject({ date: "2026-12-06", calories: 156 });
    expect(series[5]).toMatchObject({ date: "2026-12-07", calories: 0, entries: 0 });
  });

  it("validates params", async () => {
    expect((await historyRoute.GET(req("/api/history?end=bad"))).status).toBe(400);
    expect((await historyRoute.GET(req(`/api/history?end=${DAY}&days=0`))).status).toBe(400);
  });
});

describe("/api/export", () => {
  it("returns a CSV with totals multiplied by servings", async () => {
    await addFood("chicken-breast", { servings: 2, meal: "dinner" });
    const res = await exportRoute.GET();
    expect(res.headers.get("Content-Type")).toContain("text/csv");
    expect(res.headers.get("Content-Disposition")).toContain("attachment");
    const lines = (await res.text()).replace(/^﻿/, "").trim().split("\r\n");
    expect(lines[0]).toBe("date,meal,food,serving_size,servings,calories,protein_g,carbs_g,fat_g,logged_at");
    expect(lines[1]).toMatch(/^2026-12-08,dinner,Chicken breast \(grilled\),100 g,2,330,62,0,7.2,/);
  });
});

describe("/api/log/batch", () => {
  const food = (name: string, calories: number) => ({ name, emoji: "🍗", servingSize: "1 plate", calories, protein: 30, carbs: 40, fat: 10 });
  const post = (body: unknown) => batchRoute.POST(req("/api/log/batch", "POST", body));

  it("logs several AI foods in one call with their nutrition snapshot", async () => {
    const res = await post({
      date: DAY,
      meal: "dinner",
      source: "ai-image",
      items: [{ food: food("Chicken curry", 450) }, { food: food("Naan", 260), servings: 0.5 }],
    });
    expect(res.status).toBe(201);
    const saved = await res.json();
    expect(saved).toHaveLength(2);
    expect(saved[0]).toMatchObject({ foodId: "ai-image", meal: "dinner", name: "Chicken curry", calories: 450, servings: 1 });
    expect(saved[1]).toMatchObject({ name: "Naan", servings: 0.5 });
    const list = await (await logRoute.GET(req(`/api/log?date=${DAY}`))).json();
    expect(list.map((e: { name: string }) => e.name)).toEqual(["Chicken curry", "Naan"]);
  });

  it("is all-or-nothing: one bad item saves nothing", async () => {
    const res = await post({
      date: DAY,
      meal: "lunch",
      source: "ai-text",
      items: [{ food: food("Fine", 100) }, { food: { ...food("Bad", 100), calories: -1 } }],
    });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain("items[1]:");
    expect(await (await logRoute.GET(req(`/api/log?date=${DAY}`))).json()).toHaveLength(0);
  });

  it("validates the envelope", async () => {
    const ok = { date: DAY, meal: "lunch", source: "ai-text", items: [{ food: food("x", 1) }] };
    expect((await post({ ...ok, source: "manual" })).status).toBe(400);
    expect((await post({ ...ok, meal: "brunch" })).status).toBe(400);
    expect((await post({ ...ok, date: "2026-13-01" })).status).toBe(400);
    expect((await post({ ...ok, items: [] })).status).toBe(400);
    expect((await post({ ...ok, items: Array(21).fill({ food: food("x", 1) }) })).status).toBe(400);
    expect((await post({ ...ok, items: [{ food: food("x", 1), servings: 50 }] })).status).toBe(400);
    expect((await batchRoute.POST(req("/api/log/batch", "POST", "{bad"))).status).toBe(400);
  });
});

describe("PUT /api/foods/:id", () => {
  const food = { name: "Protein bar", emoji: "🍫", servingSize: "1 bar", calories: 200, protein: 20, carbs: 22, fat: 7 };

  it("edits a custom food; past log entries keep their snapshot", async () => {
    const created = await (await foodsRoute.POST(req("/api/foods", "POST", food))).json();
    await addFood(created.id);

    const res = await foodIdRoute.PUT(req(`/api/foods/${created.id}`, "PUT", { ...food, name: "Protein bar XL", calories: 260 }), ctx(created.id));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: created.id, name: "Protein bar XL", calories: 260, custom: true });

    const [logged] = await (await logRoute.GET(req(`/api/log?date=${DAY}`))).json();
    expect(logged).toMatchObject({ name: "Protein bar", calories: 200 });

    const { body: next } = await addFood(created.id);
    expect(next).toMatchObject({ name: "Protein bar XL", calories: 260 });
  });

  it("validates input and returns 404 for unknown foods", async () => {
    const created = await (await foodsRoute.POST(req("/api/foods", "POST", food))).json();
    expect((await foodIdRoute.PUT(req("/x", "PUT", { ...food, calories: -1 }), ctx(created.id))).status).toBe(400);
    expect((await foodIdRoute.PUT(req("/x", "PUT", "{bad"), ctx(created.id))).status).toBe(400);
    expect((await foodIdRoute.PUT(req("/x", "PUT", food), ctx("custom-99999"))).status).toBe(404);
    expect((await foodIdRoute.PUT(req("/x", "PUT", food), ctx("chicken-breast"))).status).toBe(404);
  });
});

describe("/api/backup", () => {
  async function seed() {
    await addFood("banana", { meal: "breakfast", servings: 2 });
    await addFood("white-rice", { meal: "lunch" });
    await foodsRoute.POST(req("/api/foods", "POST", { name: "Mum's soup", servingSize: "1 bowl", calories: 180, protein: 9, carbs: 20, fat: 6 }));
    await settingsRoute.PUT(req("/api/settings", "PUT", { goals: { calories: 2400, protein: 150, carbs: 250, fat: 70 } }));
  }

  it("exports everything as a downloadable JSON file", async () => {
    await seed();
    const res = await backupRoute.GET();
    expect(res.headers.get("content-disposition")).toMatch(/attachment; filename="calorie-tracker-backup-\d{4}-\d{2}-\d{2}\.json"/);
    const backup = await res.json();
    expect(backup).toMatchObject({ app: "calorie-tracker", version: 1, goals: { calories: 2400 } });
    expect(backup.entries).toHaveLength(2);
    expect(backup.entries[0]).not.toHaveProperty("id");
    expect(backup.customFoods).toEqual([expect.objectContaining({ name: "Mum's soup" })]);
  });

  it("restores into an empty database, and restoring again adds nothing", async () => {
    await seed();
    const text = await (await backupRoute.GET()).text();
    getDb().exec("DELETE FROM log_entries; DELETE FROM custom_foods; DELETE FROM settings;");

    const restore = () => backupRoute.POST(new Request(BASE + "/api/backup", { method: "POST", body: text }));
    const first = await (await restore()).json();
    expect(first).toEqual({ entriesAdded: 2, entriesSkipped: 0, foodsAdded: 1, foodsSkipped: 0, goalsRestored: true, invalid: 0 });
    const day = await (await logRoute.GET(req(`/api/log?date=${DAY}`))).json();
    expect(day.map((e: { name: string; servings: number }) => [e.name, e.servings])).toEqual([["Banana", 2], ["White rice (cooked)", 1]]);
    expect((await (await settingsRoute.GET()).json()).goals.calories).toBe(2400);

    const second = await (await restore()).json();
    expect(second).toMatchObject({ entriesAdded: 0, entriesSkipped: 2, foodsAdded: 0, foodsSkipped: 1 });
  });

  it("merges without deleting, and skips invalid rows", async () => {
    await addFood("banana");
    const backup = {
      app: "calorie-tracker", version: 1, exportedAt: "x", customFoods: [],
      entries: [
        { date: "2026-12-01", meal: "dinner", foodId: "ai-text", name: "Stew", emoji: "🍲", servingSize: "1 bowl",
          servings: 1, calories: 400, protein: 20, carbs: 30, fat: 15, createdAt: "2026-12-01T19:00:00.000Z" },
        { date: "not-a-date", meal: "dinner", foodId: "x", name: "Bad", servingSize: "1", servings: 1,
          calories: 1, protein: 0, carbs: 0, fat: 0, createdAt: "2026-12-01T19:00:00.000Z" },
        { date: "2026-12-01", meal: "brunch", foodId: "x", name: "Bad meal", servingSize: "1", servings: 1,
          calories: 1, protein: 0, carbs: 0, fat: 0, createdAt: "2026-12-01T19:00:00.000Z" },
      ],
    };
    const res = await backupRoute.POST(req("/api/backup", "POST", backup));
    expect(await res.json()).toMatchObject({ entriesAdded: 1, invalid: 2, goalsRestored: false });
    expect(await (await logRoute.GET(req(`/api/log?date=${DAY}`))).json()).toHaveLength(1); // existing kept
  });

  it("rejects files that aren't backups", async () => {
    const post = (body: unknown) => backupRoute.POST(req("/api/backup", "POST", body));
    expect((await post("{not json")).status).toBe(400);
    expect((await post({ app: "something-else", version: 1, entries: [], customFoods: [] })).status).toBe(400);
    expect((await post({ app: "calorie-tracker", version: 2, entries: [], customFoods: [] })).status).toBe(400);
    expect((await post({ app: "calorie-tracker", version: 1 })).status).toBe(400);
  });
});
