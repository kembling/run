import { NextResponse } from "next/server";
import {
  MAX_DESCRIPTION_LENGTH,
  RESPONSE_SCHEMA,
  TEXT_SYSTEM_PROMPT,
  normalizeAnalysis,
  textCacheKey,
  textPrompt,
  type AiAnalysis,
} from "@/lib/ai-nutrition";
import { getAiCache, putAiCache } from "@/lib/db";
import { aiErrorResponse, geminiModel, generateJson } from "@/lib/gemini";
import { demoAiGuard, withVisitor } from "@/lib/demo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST /api/ai/text  { description }  -> AiAnalysis
export const POST = withVisitor(async function POST(request: Request) {
  let body: { description?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const description = typeof body.description === "string" ? body.description.trim() : "";
  if (description.length < 2 || description.length > MAX_DESCRIPTION_LENGTH) {
    return NextResponse.json(
      { error: `description must be 2–${MAX_DESCRIPTION_LENGTH} characters` },
      { status: 400 }
    );
  }

  // Repeated descriptions are answered from the local cache (saves quota and ~5 s).
  const cacheKey = textCacheKey(geminiModel(), description);
  const hit = safeCacheGet(cacheKey);
  if (hit) return NextResponse.json({ ...hit, cached: true });

  const limited = demoAiGuard(request); // demo mode only: daily AI allowance
  if (limited) return limited;

  try {
    const raw = await generateJson({
      systemInstruction: TEXT_SYSTEM_PROMPT,
      parts: [{ text: textPrompt(description) }],
      responseSchema: RESPONSE_SCHEMA,
    });
    const result = normalizeAnalysis(raw, { source: "text", model: geminiModel() });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 502 });
    if (result.value.items.length === 0) {
      return NextResponse.json(
        { error: result.value.notes || "No food was recognised in that description.", analysis: result.value },
        { status: 422 }
      );
    }
    safeCachePut(cacheKey, result.value);
    return NextResponse.json(result.value);
  } catch (e) {
    return aiErrorResponse(e);
  }
});

// The cache is an optimisation: a cache failure must never break a lookup.
function safeCacheGet(key: string): AiAnalysis | undefined {
  try {
    return getAiCache<AiAnalysis>(key);
  } catch {
    return undefined;
  }
}
function safeCachePut(key: string, value: AiAnalysis) {
  try {
    putAiCache(key, value);
  } catch {
    /* ignore */
  }
}
