import type { DemoStatus } from "@/app/api/demo/route";
import type { AiAnalysis } from "./ai-nutrition";
import type { RestoreResult } from "./backup";
import type { DayTotals, Food, Goals, LogEntry, Meal, NewCustomFood } from "./types";

/** Thin client-side wrapper around the /api route handlers. */

/** Error from an API route, keeping the HTTP status and parsed body for friendly messages. */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public data: Record<string, unknown> = {}
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const isForm = init?.body instanceof FormData;
  const res = await fetch(url, {
    ...init,
    // Let the browser set the multipart boundary for FormData.
    headers: isForm ? init?.headers : { "Content-Type": "application/json", ...init?.headers },
    cache: "no-store",
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    throw new ApiError(res.status, typeof body.error === "string" ? body.error : `Request failed (${res.status})`, body);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

const json = (body: unknown) => JSON.stringify(body);

export type AiSource = "ai-text" | "ai-image";
export interface BatchItem {
  food: NewCustomFood;
  servings: number;
}

export const api = {
  // Log
  list: (date: string) => request<LogEntry[]>(`/api/log?date=${encodeURIComponent(date)}`),
  add: (foodId: string, servings: number, date: string, meal: Meal) =>
    request<LogEntry>("/api/log", { method: "POST", body: json({ foodId, servings, date, meal }) }),
  addBatch: (date: string, meal: Meal, source: AiSource, items: BatchItem[]) =>
    request<LogEntry[]>("/api/log/batch", { method: "POST", body: json({ date, meal, source, items }) }),
  updateEntry: (id: number, patch: { servings?: number; meal?: Meal }) =>
    request<LogEntry>(`/api/log/${id}`, { method: "PATCH", body: json(patch) }),
  remove: (id: number) => request<void>(`/api/log/${id}`, { method: "DELETE" }),

  // History
  history: (end: string, days = 7) =>
    request<DayTotals[]>(`/api/history?end=${encodeURIComponent(end)}&days=${days}`),

  // Custom foods
  customFoods: () => request<Food[]>("/api/foods"),
  addCustomFood: (food: NewCustomFood) => request<Food>("/api/foods", { method: "POST", body: json(food) }),
  updateCustomFood: (id: string, food: NewCustomFood) =>
    request<Food>(`/api/foods/${encodeURIComponent(id)}`, { method: "PUT", body: json(food) }),
  deleteCustomFood: (id: string) => request<void>(`/api/foods/${encodeURIComponent(id)}`, { method: "DELETE" }),

  // Settings
  getGoals: () => request<{ goals: Goals }>("/api/settings").then((r) => r.goals),
  saveGoals: (goals: Goals) =>
    request<{ goals: Goals }>("/api/settings", { method: "PUT", body: json({ goals }) }).then((r) => r.goals),

  // Backup (download is a plain link to /api/backup)
  restoreBackup: (fileText: string) => request<RestoreResult>("/api/backup", { method: "POST", body: fileText }),

  // AI lookup (slow: ~5–10 s). Pass an AbortSignal so the user can cancel.
  aiText: (description: string, signal?: AbortSignal) =>
    request<AiAnalysis>("/api/ai/text", { method: "POST", body: json({ description }), signal }),
  aiImage: (image: Blob, note: string, signal?: AbortSignal) => {
    const form = new FormData();
    form.append("image", image, image instanceof File ? image.name : "meal.jpg");
    if (note.trim()) form.append("note", note.trim());
    return request<AiAnalysis>("/api/ai/image", { method: "POST", body: form, signal });
  },

  // Demo mode (public portfolio demo): status, and reset to the sample data
  demoStatus: () => request<DemoStatus>("/api/demo"),
  resetDemo: () => request<void>("/api/demo", { method: "DELETE" }),
};

/** Turn any error from an AI call into a short, friendly sentence for the UI. */
export function friendlyAiError(e: unknown, kind: "text" | "photo"): string {
  if (e instanceof ApiError) {
    const notes = (e.data.analysis as { notes?: string } | undefined)?.notes;
    switch (e.status) {
      case 422:
        return kind === "photo"
          ? `We couldn't spot any food in that photo.${notes ? ` ${notes}` : ""} Try a clearer, closer shot.`
          : `We couldn't find any food in that description.${notes ? ` ${notes}` : ""} Try naming the foods and amounts.`;
      case 413:
        return "That photo is too large. Please use one under 8 MB.";
      case 415:
        return "That file isn't a supported image. Please use a JPEG, PNG, WebP or HEIC photo.";
      case 429:
        // The demo's own daily allowance explains itself; otherwise it's Gemini's rate limit.
        return e.data.code === "demo-limit"
          ? e.message
          : "The AI has hit its usage limit for now. Please wait a minute and try again.";
      case 503:
        return e.message.includes("GEMINI_API_KEY")
          ? "AI lookup isn't set up yet: add GEMINI_API_KEY to .env and restart the server."
          : "The AI service is busy right now. Please try again in a moment.";
      case 504:
        return "The AI took too long to answer. Please try again.";
      case 400:
        return e.message;
      default:
        return "Something went wrong while asking the AI. Please try again.";
    }
  }
  if (e instanceof TypeError) return "Couldn't reach the app server. Is `npm run dev` still running?";
  return "Something went wrong. Please try again.";
}
