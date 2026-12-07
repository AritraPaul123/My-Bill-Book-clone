import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"
import {
  checkRateLimit,
  extractIpFromRequest,
  rateLimitHeaders,
} from "@/lib/security/rate-limit"

function applySecurityHeaders(response: NextResponse): NextResponse {
  response.headers.set("X-Content-Type-Options", "nosniff")
  response.headers.set("X-Frame-Options", "SAMEORIGIN")
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin")
  response.headers.set(
    "Permissions-Policy",
    "camera=(self), microphone=(), geolocation=(self)"
  )
  return response
}

/**
 * Next.js 16 Proxy:
 *  1. Enforces sliding-window rate limits on `/api/*` & `/auth/callback`
 *  2. Attaches baseline HTTP security headers
 *  3. Refreshes Supabase SSR auth cookies cleanly on navigation
 */
export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname
  const clientIp = extractIpFromRequest(request)

  // 1. Rate-limit sensitive API & Auth callback routes at the edge proxy
  if (pathname.startsWith("/api/")) {
    const bucket = pathname.startsWith("/api/webhooks/")
      ? "api_webhook"
      : pathname.startsWith("/api/cron/")
        ? "api_cron"
        : "api_support"

    const rl = checkRateLimit(bucket, `${clientIp}:${pathname}`)
    if (!rl.allowed) {
      return applySecurityHeaders(
        NextResponse.json(
          {
            ok: false,
            error: `Too many requests. Please retry after ${rl.retryAfterSec}s.`,
          },
          { status: 429, headers: rateLimitHeaders(rl) }
        )
      )
    }
  } else if (pathname.startsWith("/auth/callback")) {
    const rl = checkRateLimit("auth_login", `${clientIp}:callback`)
    if (!rl.allowed) {
      return applySecurityHeaders(
        NextResponse.redirect(
          new URL(
            `/login?error=${encodeURIComponent(`Too many auth attempts. Please wait ${rl.retryAfterSec}s.`)}`,
            request.url
          )
        )
      )
    }
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

  if (!supabaseUrl || !supabaseAnonKey) {
    return applySecurityHeaders(NextResponse.next())
  }

  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        )
        supabaseResponse = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        )
      },
    },
  })

  // Refresh session token if expired (fast no-op when unauthenticated)
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Redirect already-authenticated users away from /login or /signup unless accepting an invite
  const nextParam = request.nextUrl.searchParams.get("next")
  if (
    user &&
    (pathname === "/login" || pathname === "/signup") &&
    !nextParam?.startsWith("/invite/")
  ) {
    const url = request.nextUrl.clone()
    url.pathname = "/"
    url.search = ""
    return applySecurityHeaders(NextResponse.redirect(url))
  }

  // Redirect unauthenticated users on protected workspace routes to /login
  const isPublicPath =
    pathname === "/login" ||
    pathname === "/signup" ||
    pathname === "/forgot-password" ||
    pathname === "/reset-password" ||
    pathname === "/offline" ||
    pathname === "/manifest.webmanifest" ||
    pathname.startsWith("/invite/") ||
    pathname.startsWith("/store/") ||
    pathname.startsWith("/auth/") ||
    pathname.startsWith("/api/")

  if (!user && !isPublicPath) {
    const url = request.nextUrl.clone()
    url.pathname = "/login"
    url.search = pathname !== "/" ? `?next=${encodeURIComponent(pathname)}` : ""
    return applySecurityHeaders(NextResponse.redirect(url))
  }

  return applySecurityHeaders(supabaseResponse)
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sw.js|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
}
