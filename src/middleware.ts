import { NextResponse, type NextRequest } from "next/server";
import { entryRedirect } from "./lib/utils/core/entry-redirect";

// Next reads this file only from src/, beside app/.
export function middleware(request: NextRequest) {
  const target = entryRedirect(
    request.nextUrl,
    request.cookies.getAll().map((cookie) => cookie.name),
  );
  return target
    ? NextResponse.redirect(new URL(target, request.url))
    : NextResponse.next();
}

export const config = {
  matcher: [
    "/admin",
    "/draft/:path*",
    "/draftboard",
    "/international",
    "/leagueoffice/:path*",
    "/nhl",
    "/notifications",
    "/players",
    "/records",
    "/rules",
  ],
};
