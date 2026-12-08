import { NextResponse, type NextRequest } from "next/server";
import { authConfig } from "./lib/auth.config";
import NextAuth from "next-auth";

const { auth } = NextAuth(authConfig);

/**
 * Edge middleware: attaches a request id, sets CORS headers for the
 * connector API, and protects /dashboard via the Auth.js `authorized`
 * callback. Per-API-key rate limiting itself runs in the route handlers
 * (Redis is not available in the Edge runtime).
 */
export default auth((req: NextRequest & { auth: unknown }) => {
  const requestId = req.headers.get("x-request-id") ?? crypto.randomUUID();
  const response = NextResponse.next();
  response.headers.set("x-request-id", requestId);

  if (req.nextUrl.pathname.startsWith("/api/v1/")) {
    response.headers.set("Access-Control-Allow-Origin", "*");
    response.headers.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    response.headers.set(
      "Access-Control-Allow-Headers",
      "Authorization, Content-Type, X-Request-Id, Idempotency-Key",
    );
    response.headers.set("Access-Control-Max-Age", "86400");
    if (req.method === "OPTIONS") {
      return new NextResponse(null, { status: 204, headers: response.headers });
    }
  }
  return response;
});

export const config = {
  matcher: ["/dashboard/:path*", "/api/v1/:path*"],
};
