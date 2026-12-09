import "server-only";
import { NextResponse } from "next/server";

/**
 * Minimal Gemini REST client (no SDK dependency). Sends one generateContent
 * request with JSON-schema structured output and returns the parsed JSON.
 * The API key is read from GEMINI_API_KEY and only ever sent to Google.
 */

const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
export const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const TIMEOUT_MS = 45_000; // total budget across retries
const RETRY_DELAYS_MS = [1_000, 3_000]; // up to 2 retries
const RETRYABLE = new Set([500, 502, 503, 504]);

export function geminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
}

/** An error with the HTTP status our route should return. Messages are safe to show users. */
export class GeminiError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
    this.name = "GeminiError";
  }
}

export type GeminiPart = { text: string } | { inline_data: { mime_type: string; data: string } };

interface GenerateResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  error?: { code?: number; message?: string; status?: string };
}

export async function generateJson(opts: {
  systemInstruction: string;
  parts: GeminiPart[];
  responseSchema: object;
}): Promise<unknown> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    throw new GeminiError(503, "AI lookup is not configured: set GEMINI_API_KEY in .env and restart the server.");
  }
  const model = geminiModel();

  const requestBody = JSON.stringify({
    systemInstruction: { parts: [{ text: opts.systemInstruction }] },
    contents: [{ role: "user", parts: opts.parts }],
    generationConfig: {
      temperature: 0.2, // estimates should be stable, not creative
      responseMimeType: "application/json",
      responseSchema: opts.responseSchema,
    },
  });
  // One overall deadline shared by all attempts.
  const deadline = AbortSignal.timeout(TIMEOUT_MS);

  let res!: Response;
  let body: GenerateResponse = {};
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    try {
      res = await fetch(`${API_BASE}/${encodeURIComponent(model)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: requestBody,
        signal: deadline,
        cache: "no-store",
      });
    } catch (e) {
      if (deadline.aborted) throw new GeminiError(504, "The AI service took too long to respond.");
      throw new GeminiError(502, "Could not reach the AI service. Check your internet connection.");
    }
    body = (await res.json().catch(() => ({}))) as GenerateResponse;
    // Retry only transient overload/server errors; everything else is final.
    if (!RETRYABLE.has(res.status) || attempt === RETRY_DELAYS_MS.length) break;
    console.warn(`[gemini] ${res.status} from ${model}, retrying (attempt ${attempt + 2})`);
    await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt]));
    if (deadline.aborted) throw new GeminiError(504, "The AI service took too long to respond.");
  }

  if (!res.ok) {
    const detail = body.error?.message ?? `HTTP ${res.status}`;
    // Log full detail server-side; return a safe message to the client.
    console.error(`[gemini] ${res.status} from ${model}: ${detail}`);
    if (res.status === 429) throw new GeminiError(429, "AI rate limit or quota reached. Try again in a minute.");
    if (res.status === 503) throw new GeminiError(503, "The AI service is busy right now. Try again in a moment.");
    if (res.status === 401 || res.status === 403)
      throw new GeminiError(502, "The AI service rejected the API key. Check GEMINI_API_KEY in .env.");
    if (res.status === 404) throw new GeminiError(502, `AI model "${model}" is not available. Set GEMINI_MODEL in .env.`);
    if (res.status === 400) throw new GeminiError(502, `The AI service rejected the request: ${detail}`);
    throw new GeminiError(502, "The AI service had an error. Try again.");
  }

  if (body.promptFeedback?.blockReason) {
    throw new GeminiError(422, "The AI service declined to analyse this input.");
  }
  const candidate = body.candidates?.[0];
  if (candidate?.finishReason && !["STOP", "MAX_TOKENS"].includes(candidate.finishReason)) {
    throw new GeminiError(422, `The AI service could not analyse this input (${candidate.finishReason.toLowerCase()}).`);
  }
  // Thinking models may emit thought parts; the answer is the non-thought text.
  const text = candidate?.content?.parts
    ?.filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text)
    .join("");
  if (!text) throw new GeminiError(502, "The AI service returned an empty response.");

  try {
    return JSON.parse(text);
  } catch {
    console.error(`[gemini] non-JSON response from ${model}: ${text.slice(0, 200)}`);
    throw new GeminiError(502, "The AI service returned an unreadable response. Try again.");
  }
}

/** Convert any error thrown in an AI route into a JSON error response. */
export function aiErrorResponse(e: unknown): NextResponse {
  if (e instanceof GeminiError) return NextResponse.json({ error: e.message }, { status: e.status });
  console.error("[ai] unexpected error", e);
  return NextResponse.json({ error: "Unexpected error during AI lookup." }, { status: 500 });
}
