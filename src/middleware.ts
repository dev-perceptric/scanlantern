import { NextResponse, type NextRequest } from "next/server";

const PERMANENT = 308;

/** www goes to the bare domain; the app subdomain opens the dashboard. Uses the forwarded host because the app sits behind Traefik. */
export function middleware(request: NextRequest): NextResponse {
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "").toLowerCase();
  const proto = request.headers.get("x-forwarded-proto") ?? "http";
  const { pathname, search } = request.nextUrl;
  if (host.startsWith("www.")) return NextResponse.redirect(`${proto}://${host.slice("www.".length)}${pathname}${search}`, PERMANENT);
  if (host.startsWith("app.") && pathname === "/") return NextResponse.redirect(`${proto}://${host}/app`);
  return NextResponse.next();
}

// Uploads skip middleware: Next would otherwise buffer the request body, which breaks big files.
export const config = { matcher: ["/((?!_next/|favicon.ico|api/|app/files/upload).*)"] };
