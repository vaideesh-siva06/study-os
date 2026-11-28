import { NextRequest, NextResponse } from "next/server";
import { verifyAuthToken } from "@/lib/jwt";
import { corsGate, withCors } from "@/lib/cors";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // API routes: only CORS is handled here (each route does its own auth).
  if (pathname.startsWith("/api/")) return corsGate(request) ?? withCors(request, NextResponse.next());

  // Retrieve auth token from cookies
  const token = request.cookies.get("auth_token")?.value;
  const user = token ? await verifyAuthToken(token) : null;
  const isAuthenticated = Boolean(user);

  const isProtectedRoute = pathname.startsWith("/dashboard");
  const isAuthRoute = pathname === "/login" || pathname === "/signup";
  const isRootRoute = pathname === "/";

  // 1. When the user is logged in:
  if (isAuthenticated) {
    // Navigate user to the dashboard page if accessing login, signup, or root
    // (allows optional ?landing=true if user wants to preview marketing page)
    if (isAuthRoute || (isRootRoute && !request.nextUrl.searchParams.has("landing"))) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }
  }

  // 2. When the user is logged out:
  if (!isAuthenticated) {
    // Redirect away from protected dashboard pages to login
    if (isProtectedRoute) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("redirect", pathname);
      return NextResponse.redirect(loginUrl);
    }
    // Else allowed to go to pages they can access while logged out
  }

  return NextResponse.next();
}

export default proxy;

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public files (*.svg, *.png, etc.)
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
