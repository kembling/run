/**
 * AI routes with Gemini mocked (no network, no cost). A live check is done
 * manually with curl; see docs/2026-12-08-gemini-ai-lookup.md.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { normalizeAnalysis, sniffImageType, textCacheKey } from "@/lib/ai-nutrition";
import { closeDb, getDb } from "@/lib/db";
import * as textRoute from "@/app/api/ai/text/route";
import * as imageRoute from "@/app/api/ai/image/route";

// The routes cache results in SQLite: use a throwaway database, never the real one.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "calorie-ai-test-"));
process.env.CALORIE_DB_PATH = path.join(dir, "test.db");

afterAll(() => {
  closeDb();
  fs.rmSync(dir, { recursive: true, force: true });
});

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

const goodModelJson = {
  items: [
    { name: "Grilled chicken", emoji: "🍗", servingSize: "150 g", calories: 248, protein: 46.5, carbs: 0, fat: 5.4, confidence: "high" },
    { name: "White rice", emoji: "🍚", servingSize: "1 cup (158 g)", calories: 205.4, protein: 4.26, carbs: 44.5, fat: 0.4, confidence: "medium" },
  ],
  notes: "Typical portions assumed.",
};

/** Build a fake Gemini HTTP response. */
function gemini(status: number, payload: unknown) {
  const body =
    status === 200
      ? { candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] }, finishReason: "STOP" }] }
      : { error: { code: status, message: String(payload) } };
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  getDb().exec("DELETE FROM ai_cache;");
  process.env.GEMINI_API_KEY = "test-key";
  delete process.env.GEMINI_MODEL;
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const textReq = (body: unknown) =>
  new Request("http://test/api/ai/text", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

function imageReq(bytes: Uint8Array | null, note?: string) {
  const form = new FormData();
  if (bytes) form.append("image", new Blob([bytes as BlobPart], { type: "image/png" }), "meal.png");
  if (note !== undefined) form.append("note", note);
  return new Request("http://test/api/ai/image", { method: "POST", body: form });
}

describe("normalizeAnalysis", () => {
  it("rounds values and recomputes totals instead of trusting the model", () => {
    const r = normalizeAnalysis({ ...goodModelJson, totals: { calories: 99999 } }, { source: "text", model: "m" });
    expect(r.ok && r.value.totals).toEqual({ calories: 453, protein: 50.8, carbs: 44.5, fat: 5.8 });
    expect(r.ok && r.value.items[1].calories).toBe(205);
  });

  it("drops malformed items, clamps numbers, fills defaults", () => {
    const r = normalizeAnalysis(
      {
        items: [
          { name: "", calories: 100 }, // no name → dropped
          { name: "Mystery", calories: -5 }, // negative → dropped
          { name: "Huge", calories: 1e9, protein: "12", emoji: "not an emoji at all", confidence: "certain" },
          "garbage",
        ],
      },
      { source: "image", model: "m" }
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.items).toHaveLength(1);
    expect(r.value.items[0]).toMatchObject({
      name: "Huge",
      calories: 5000,
      protein: 12,
      emoji: "🍽️",
      servingSize: "1 serving",
      confidence: "medium",
    });
    expect(r.value.notes).toBe("");
  });

  it("replaces emoji Windows 10 can't render", () => {
    const mk = (emoji: string) => normalizeAnalysis({ items: [{ name: "x", calories: 1, emoji }], notes: "" }, { source: "text", model: "m" });
    const emojiOf = (r: ReturnType<typeof mk>) => (r.ok ? r.value.items[0].emoji : "");
    expect(emojiOf(mk("🫒"))).toBe("🍽️"); // olive
    expect(emojiOf(mk("🧋"))).toBe("🍽️"); // bubble tea
    expect(emojiOf(mk("🍗"))).toBe("🍗");
  });

  it("rejects the wrong overall shape", () => {
    expect(normalizeAnalysis({ foods: [] }, { source: "text", model: "m" }).ok).toBe(false);
    expect(normalizeAnalysis(null, { source: "text", model: "m" }).ok).toBe(false);
  });
});

describe("sniffImageType", () => {
  const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
  it("detects formats by magic bytes", () => {
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImageType(PNG)).toBe("image/png");
    expect(sniffImageType(new Uint8Array([...ascii("RIFF"), 0, 0, 0, 0, ...ascii("WEBP")]))).toBe("image/webp");
    expect(sniffImageType(new Uint8Array([0, 0, 0, 0x18, ...ascii("ftypheic")]))).toBe("image/heic");
    expect(sniffImageType(new Uint8Array(ascii("GIF89a....")))).toBeNull();
    expect(sniffImageType(new Uint8Array(ascii("<svg>")))).toBeNull();
  });
});

describe("POST /api/ai/text", () => {
  it("returns normalised nutrition and sends a well-formed Gemini request", async () => {
    fetchMock.mockResolvedValueOnce(gemini(200, goodModelJson));
    const res = await textRoute.POST(textReq({ description: "  grilled chicken with rice  " }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ source: "text", model: "gemini-3.5-flash-lite", totals: { calories: 453 } });
    expect(body.items).toHaveLength(2);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/models/gemini-3.5-flash-lite:generateContent");
    expect(init.headers["x-goog-api-key"]).toBe("test-key");
    expect(String(url)).not.toContain("test-key"); // key never in the URL
    const sent = JSON.parse(init.body);
    expect(sent.generationConfig.responseMimeType).toBe("application/json");
    expect(sent.contents[0].parts[0].text).toContain("<meal>\ngrilled chicken with rice\n</meal>");
  });

  it("uses GEMINI_MODEL when set", async () => {
    process.env.GEMINI_MODEL = "gemini-other";
    fetchMock.mockResolvedValueOnce(gemini(200, goodModelJson));
    const res = await textRoute.POST(textReq({ description: "rice" }));
    expect((await res.json()).model).toBe("gemini-other");
    expect(fetchMock.mock.calls[0][0]).toContain("/models/gemini-other:");
  });

  it("validates input without calling Gemini", async () => {
    expect((await textRoute.POST(textReq({ description: "" }))).status).toBe(400);
    expect((await textRoute.POST(textReq({ description: "x".repeat(501) }))).status).toBe(400);
    expect((await textRoute.POST(textReq({}))).status).toBe(400);
    expect((await textRoute.POST(textReq("{bad json"))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 422 with notes when no food is found", async () => {
    fetchMock.mockResolvedValueOnce(gemini(200, { items: [], notes: "That is a keyboard." }));
    const res = await textRoute.POST(textReq({ description: "my keyboard" }));
    expect(res.status).toBe(422);
    expect((await res.json()).error).toBe("That is a keyboard.");
  });

  it("returns 503 when the API key is missing", async () => {
    delete process.env.GEMINI_API_KEY;
    const res = await textRoute.POST(textReq({ description: "rice" }));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/GEMINI_API_KEY/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("retries transient 503s, then succeeds", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    fetchMock.mockResolvedValueOnce(gemini(503, "busy")).mockResolvedValueOnce(gemini(200, goodModelJson));
    const pending = textRoute.POST(textReq({ description: "rice" }));
    await vi.runAllTimersAsync();
    const res = await pending;
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives up after 3 attempts with a 'busy' message", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    fetchMock.mockImplementation(async () => gemini(503, "busy"));
    const pending = textRoute.POST(textReq({ description: "rice" }));
    await vi.runAllTimersAsync();
    const res = await pending;
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/busy/);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it.each([
    [429, 429, /rate limit/],
    [403, 502, /API key/],
    [404, 502, /not available/],
    [400, 502, /rejected the request/],
  ])("maps Gemini %i to %i without retrying", async (upstream, expected, message) => {
    fetchMock.mockResolvedValueOnce(gemini(upstream, "nope"));
    const res = await textRoute.POST(textReq({ description: "rice" }));
    expect(res.status).toBe(expected);
    expect((await res.json()).error).toMatch(message);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("handles safety blocks and unreadable output", async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } }), { status: 200 })
    );
    expect((await textRoute.POST(textReq({ description: "rice" }))).status).toBe(422);

    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "not json" }] } }] }), { status: 200 })
    );
    expect((await textRoute.POST(textReq({ description: "rice" }))).status).toBe(502);
  });

  it("returns 502 when the network fails", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect((await textRoute.POST(textReq({ description: "rice" }))).status).toBe(502);
  });
});

describe("POST /api/ai/image", () => {
  it("sends the image inline with its sniffed type and the note", async () => {
    fetchMock.mockResolvedValueOnce(gemini(200, goodModelJson));
    const res = await imageRoute.POST(imageReq(PNG, "about 200 g of rice"));
    expect(res.status).toBe(200);
    expect((await res.json()).source).toBe("image");

    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
    const [imagePart, textPart] = sent.contents[0].parts;
    expect(imagePart.inline_data.mime_type).toBe("image/png");
    expect(Buffer.from(imagePart.inline_data.data, "base64")).toEqual(Buffer.from(PNG));
    expect(textPart.text).toContain("<note>\nabout 200 g of rice\n</note>");
  });

  it("rejects bad uploads without calling Gemini", async () => {
    expect((await imageRoute.POST(imageReq(null))).status).toBe(400); // no file
    expect((await imageRoute.POST(imageReq(new TextEncoder().encode("hello")))).status).toBe(415); // not an image
    expect((await imageRoute.POST(imageReq(PNG, "x".repeat(201)))).status).toBe(400); // note too long
    const json = new Request("http://test/api/ai/image", { method: "POST", body: "{}", headers: { "Content-Type": "application/json" } });
    expect((await imageRoute.POST(json)).status).toBe(415);
    const huge = new Request("http://test/api/ai/image", {
      method: "POST",
      body: "x",
      headers: { "Content-Type": "multipart/form-data; boundary=x", "Content-Length": String(20 * 1024 * 1024) },
    });
    expect((await imageRoute.POST(huge)).status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects files over 8 MB even without Content-Length", async () => {
    const big = new Uint8Array(8 * 1024 * 1024 + 1);
    big.set(PNG);
    expect((await imageRoute.POST(imageReq(big))).status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("AI lookup cache", () => {
  it("normalises text keys", () => {
    expect(textCacheKey("m", "  Grilled   Chicken with rice.  ")).toBe(textCacheKey("m", "grilled chicken with rice"));
    expect(textCacheKey("m", "rice")).not.toBe(textCacheKey("other-model", "rice"));
  });

  it("answers a repeated description from the cache without calling Gemini", async () => {
    fetchMock.mockResolvedValueOnce(gemini(200, goodModelJson));
    const first = await (await textRoute.POST(textReq({ description: "Chicken with rice" }))).json();
    expect(first.cached).toBeUndefined();

    const res = await textRoute.POST(textReq({ description: "chicken  with rice!" }));
    expect(res.status).toBe(200);
    const second = await res.json();
    expect(second).toMatchObject({ cached: true, totals: first.totals });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("does not cache failures or empty results", async () => {
    fetchMock.mockResolvedValueOnce(gemini(200, { items: [], notes: "Not food." }));
    expect((await textRoute.POST(textReq({ description: "a rock" }))).status).toBe(422);
    fetchMock.mockResolvedValueOnce(gemini(200, goodModelJson));
    expect((await textRoute.POST(textReq({ description: "a rock" }))).status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("caches photos by content and note", async () => {
    fetchMock.mockResolvedValue(gemini(200, goodModelJson));
    await imageRoute.POST(imageReq(PNG, "lunch"));
    expect((await (await imageRoute.POST(imageReq(PNG, "lunch"))).json()).cached).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await imageRoute.POST(imageReq(PNG, "dinner")); // different note → new lookup
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("ignores entries older than 30 days", async () => {
    fetchMock.mockImplementation(async () => gemini(200, goodModelJson));
    await textRoute.POST(textReq({ description: "old meal" }));
    getDb().exec("UPDATE ai_cache SET created_at = '2000-01-01T00:00:00.000Z'");
    await textRoute.POST(textReq({ description: "old meal" }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
