import "server-only";
import { NextResponse } from "next/server";
import { pruneVisitors, takeAiQuota } from "./db";
import { VISITOR_COOKIE, currentVisitor, isDemo, isVisitorId, runAsVisitor } from "./visitor";

/**
 * Demo mode glue for route handlers. With DEMO_MODE unset, everything here is a no-op,
 * so the personal app behaves exactly as before.
 */

function envInt(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n >= 0 ? n : fallback;
}

export function demoLimits() {
  return {
    perVisitor: envInt("DEMO_AI_PER_VISITOR", 10),
    perIp: envInt("DEMO_AI_PER_IP", 25),
    perDay: envInt("DEMO_AI_PER_DAY", 150),
  };
}

export function demoSourceUrl(): string | null {
  return process.env.DEMO_SOURCE_URL ?? "https://github.com/kembling/run";
}

/** Read the visitor id from the request's cookie header (proxy.ts sets it). */
export function visitorFromRequest(request: Request): string | undefined {
  const cookies = request.headers.get("cookie") ?? "";
  for (const part of cookies.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === VISITOR_COOKIE) {
      const value = decodeURIComponent(rest.join("="));
      return isVisitorId(value) ? value : undefined;
    }
  }
  return undefined;
}

/**
 * Wrap a route handler so that, in demo mode, its database calls go to this visitor's
 * sample copy. Requests without a valid visitor cookie are refused rather than shared.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- must accept every route handler signature
export function withVisitor<H extends (...args: any[]) => Promise<Response> | Response>(handler: H): H {
  const wrapped = async (...args: Parameters<H>) => {
    if (!isDemo()) return handler(...args);
    // Next.js always passes the Request first, even to handlers declared without parameters.
    const request = args[0] as Request | undefined;
    const visitor = request ? visitorFromRequest(request) : undefined;
    if (!visitor) {
      return NextResponse.json({ error: "Open the demo in a browser with cookies enabled." }, { status: 401 });
    }
    try {
      pruneVisitors();
    } catch {
      /* cleanup must never break a request */
    }
    return runAsVisitor(visitor, () => handler(...args));
  };
  return wrapped as H;
}

/** The client's address as the hosting proxy saw it (the last x-forwarded-for hop). */
function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const last = forwarded?.split(",").map((s) => s.trim()).filter(Boolean).at(-1);
  return last || request.headers.get("x-real-ip") || "unknown";
}

/**
 * In demo mode, count an AI lookup that is about to reach Gemini (cache hits are free).
 * Returns a 429 response when a limit is reached, or null to go ahead.
 */
export function demoAiGuard(request: Request): Response | null {
  if (!isDemo()) return null;
  const limits = demoLimits();
  const visitor = currentVisitor() ?? "unknown";
  const result = takeAiQuota([
    { key: "all", max: limits.perDay },
    { key: `ip:${clientIp(request)}`, max: limits.perIp },
    { key: `visitor:${visitor}`, max: limits.perVisitor },
  ]);
  if (result.ok) return null;
  const error =
    result.key === "all"
      ? "The demo has used today's AI lookups. Quick add still works, and AI lookups come back tomorrow."
      : `The demo allows ${result.key.startsWith("ip:") ? limits.perIp : limits.perVisitor} AI lookups a day, and they've been used. Quick add still works, or run the app yourself with your own free Gemini key.`;
  return NextResponse.json({ error, code: "demo-limit" }, { status: 429 });
}
