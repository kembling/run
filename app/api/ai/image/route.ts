import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import {
  IMAGE_SYSTEM_PROMPT,
  MAX_IMAGE_BYTES,
  MAX_NOTE_LENGTH,
  RESPONSE_SCHEMA,
  imageCacheKey,
  imagePrompt,
  normalizeAnalysis,
  sniffImageType,
  type AiAnalysis,
} from "@/lib/ai-nutrition";
import { getAiCache, putAiCache } from "@/lib/db";
import { aiErrorResponse, geminiModel, generateJson } from "@/lib/gemini";
import { demoAiGuard, withVisitor } from "@/lib/demo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MB = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;

// POST /api/ai/image  multipart/form-data: image=<file> (required), note=<text> (optional)  -> AiAnalysis
export const POST = withVisitor(async function POST(request: Request) {
  // Reject oversized uploads before buffering the body (multipart overhead allowance: 64 KB).
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_IMAGE_BYTES + 64 * 1024) {
    return NextResponse.json({ error: `Image must be ${MB(MAX_IMAGE_BYTES)} or smaller` }, { status: 413 });
  }
  if (!request.headers.get("content-type")?.includes("multipart/form-data")) {
    return NextResponse.json(
      { error: "Send multipart/form-data with an `image` file field" },
      { status: 415 }
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Could not read the uploaded form data" }, { status: 400 });
  }

  const file = form.get("image");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Missing `image` file field" }, { status: 400 });
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return NextResponse.json({ error: `Image must be ${MB(MAX_IMAGE_BYTES)} or smaller` }, { status: 413 });
  }

  const noteRaw = form.get("note");
  const note = typeof noteRaw === "string" ? noteRaw.trim() : "";
  if (note.length > MAX_NOTE_LENGTH) {
    return NextResponse.json({ error: `note must be at most ${MAX_NOTE_LENGTH} characters` }, { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffImageType(bytes);
  if (!mime) {
    return NextResponse.json({ error: "Unsupported image type. Use JPEG, PNG, WebP or HEIC." }, { status: 415 });
  }

  // The same photo (byte-identical) with the same note is answered from the local cache.
  const cacheKey = imageCacheKey(geminiModel(), createHash("sha256").update(bytes).digest("hex"), note);
  try {
    const hit = getAiCache<AiAnalysis>(cacheKey);
    if (hit) return NextResponse.json({ ...hit, cached: true });
  } catch {
    /* cache is optional */
  }

  const limited = demoAiGuard(request); // demo mode only: daily AI allowance
  if (limited) return limited;

  try {
    const raw = await generateJson({
      systemInstruction: IMAGE_SYSTEM_PROMPT,
      parts: [
        { inline_data: { mime_type: mime, data: Buffer.from(bytes).toString("base64") } },
        { text: imagePrompt(note || undefined) },
      ],
      responseSchema: RESPONSE_SCHEMA,
    });
    const result = normalizeAnalysis(raw, { source: "image", model: geminiModel() });
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: 502 });
    if (result.value.items.length === 0) {
      return NextResponse.json(
        { error: result.value.notes || "No food was recognised in that photo.", analysis: result.value },
        { status: 422 }
      );
    }
    try {
      putAiCache(cacheKey, result.value);
    } catch {
      /* cache is optional */
    }
    return NextResponse.json(result.value);
  } catch (e) {
    return aiErrorResponse(e);
  }
});
