import { NextResponse, type NextRequest } from "next/server";

/**
 * Demo mode only: give each browser a random visitor id, which picks its own sample
 * database (see lib/visitor.ts). The id is also added to this request's own cookies.
 * Without DEMO_MODE this does nothing.
 */
const COOKIE = "demo_visitor"; // = VISITOR_COOKIE in lib/visitor.ts (that module is server-only)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function proxy(request: NextRequest) {
  if (process.env.DEMO_MODE !== "1") return NextResponse.next();
  if (UUID.test(request.cookies.get(COOKIE)?.value ?? "")) return NextResponse.next();

  const id = crypto.randomUUID();
  request.cookies.set(COOKIE, id);
  const response = NextResponse.next({ request: { headers: request.headers } });
  response.cookies.set({
    name: COOKIE,
    value: id,
    httpOnly: true,
    sameSite: "lax",
    // Hosts terminate HTTPS in front of the app, so also trust their forwarded protocol.
    secure: request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return response;
}

export const config = {
  // Pages only. API calls must already carry the cookie (the page sets it before any
  // fetch), so a script can't create a new visitor database with every API request.
  matcher: ["/((?!api/|_next/static|_next/image|icon.svg|manifest.webmanifest|favicon.ico).*)"],
};
