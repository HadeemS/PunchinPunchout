import { NextResponse, type NextRequest } from "next/server";
import { verifyHs256JwtSoft } from "@/lib/jwt-edge";

const COOKIE_NAME = "timeclock_session";

// Two Netlify sites deploy this repo, each with its own database. Staff use
// MAIN_HOST; the other address forwards there so punches can't be split up.
const MAIN_HOST = "punchinpunchout-p173.netlify.app";
const OLD_HOST = "punchinpunchout-5uiw.netlify.app";

export async function middleware(request: NextRequest) {
  if (request.headers.get("host") === OLD_HOST) {
    return NextResponse.redirect(`https://${MAIN_HOST}/`);
  }

  const { pathname } = request.nextUrl;
  const token = request.cookies.get(COOKIE_NAME)?.value;
  const secret = process.env.SESSION_SECRET;

  if (
    pathname === "/login" &&
    request.method === "GET" &&
    request.nextUrl.searchParams.has("expired")
  ) {
    const url = request.nextUrl.clone();
    url.search = "";
    const response = NextResponse.redirect(url);
    response.cookies.set(COOKIE_NAME, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return response;
  }

  const session =
    token && secret && secret.length >= 32
      ? await verifyHs256JwtSoft(token, secret)
      : null;

  const isAuthPage =
    pathname === "/login" || pathname === "/change-password";
  const isAdmin = pathname.startsWith("/admin");
  const isClock = pathname.startsWith("/clock");
  const isApiAdmin = pathname.startsWith("/api/admin");

  if (!session) {
    // Redirecting a server action's POST crashes the page that sent it. Let it
    // through: every action checks the session itself and redirects cleanly.
    if (request.headers.has("next-action")) {
      return NextResponse.next();
    }
    if (pathname === "/login") {
      return NextResponse.next();
    }
    if (isAuthPage || isAdmin || isClock || isApiAdmin || pathname === "/") {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
  }

  if (session.mustChangePassword && pathname !== "/change-password") {
    const url = request.nextUrl.clone();
    url.pathname = "/change-password";
    return NextResponse.redirect(url);
  }

  if (pathname === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = session.role === "ADMIN" ? "/admin" : "/clock";
    return NextResponse.redirect(url);
  }

  if (pathname === "/") {
    const url = request.nextUrl.clone();
    url.pathname = session.role === "ADMIN" ? "/admin" : "/clock";
    return NextResponse.redirect(url);
  }

  if ((isAdmin || isApiAdmin) && session.role !== "ADMIN") {
    const url = request.nextUrl.clone();
    url.pathname = "/clock";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/",
    "/login",
    "/change-password",
    "/clock/:path*",
    "/admin/:path*",
    "/api/admin/:path*",
  ],
};
