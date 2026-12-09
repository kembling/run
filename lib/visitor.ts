import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Demo mode (DEMO_MODE=1): every browser gets its own sample database, picked by a
 * random visitor id in a cookie. The id for the current request lives in AsyncLocalStorage,
 * so lib/db.ts can choose the right file without every query taking a parameter.
 * This module has no imports from the app, so db.ts and demo.ts can both use it.
 */

export const VISITOR_COOKIE = "demo_visitor";

export function isDemo(): boolean {
  return process.env.DEMO_MODE === "1";
}

/** Visitor ids become file names, so only accept a plain UUID. */
export function isVisitorId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
}

const store = new AsyncLocalStorage<string>();

export function currentVisitor(): string | undefined {
  return store.getStore();
}

export function runAsVisitor<T>(visitor: string, fn: () => T): T {
  return store.run(visitor, fn);
}
