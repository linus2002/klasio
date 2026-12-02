import { NextResponse, type NextRequest } from "next/server";

/**
 * Edge gate: redirects visitors without a session cookie away from app pages.
 * This is only a UX shortcut — every page, action and route handler still
 * verifies the session and permissions on the server.
 */
const PUBLIC_PREFIXES = ["/login", "/register", "/forgot-password", "/reset-password", "/verify-email", "/two-factor", "/legal", "/p/", "/api/", "/dev/", "/offline"];

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const isPublic = pathname === "/" || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p));
  if (!isPublic && !req.cookies.has("klasio_session")) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw.js|icon.svg|icons/|images/).*)"],
};
