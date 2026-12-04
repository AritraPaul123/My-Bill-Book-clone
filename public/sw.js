/**
 * myBillBook Production Service Worker (v2)
 * Caching Strategy:
 *  - API routes (/api/*) & Supabase endpoints: Network-Only (NEVER cache live financial/RBAC payloads)
 *  - HTML Navigations: Network-First with Cache Fallback -> /offline page when unreachable
 *  - Static Assets (/_next/static/*, icons, fonts, CSS, JS): Stale-While-Revalidate
 */

const CACHE_NAME = "mybillbook-shell-v2"
const OFFLINE_URL = "/offline"

const PRECACHE_ASSETS = [
  "/",
  OFFLINE_URL,
  "/icons/icon-192.svg",
  "/icons/icon-512.svg",
]

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS))
  )
  self.skipWaiting()
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      )
    )
  )
  self.clients.claim()
})

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting()
  }
})

self.addEventListener("fetch", (event) => {
  const { request } = event

  // Only handle GET requests
  if (request.method !== "GET") return

  const url = new URL(request.url)

  // Security & Data Freshness: Never cache API routes or external Supabase calls
  if (
    url.pathname.startsWith("/api/") ||
    url.hostname.endsWith(".supabase.co")
  ) {
    return
  }

  // HTML Navigation: Network-First -> Cached route -> /offline fallback
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone))
          }
          return response
        })
        .catch(async () => {
          const cached = await caches.match(request)
          if (cached) return cached
          const offlineFallback = await caches.match(OFFLINE_URL)
          return offlineFallback || new Response("Offline", { status: 503 })
        })
    )
    return
  }

  // Same-origin Static Assets: Stale-While-Revalidate
  if (
    url.origin === self.location.origin &&
    (url.pathname.startsWith("/_next/static/") ||
      url.pathname.startsWith("/icons/") ||
      url.pathname.endsWith(".css") ||
      url.pathname.endsWith(".js") ||
      url.pathname.endsWith(".svg") ||
      url.pathname.endsWith(".png"))
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response.ok) {
              const clone = response.clone()
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone))
            }
            return response
          })
          .catch(() => cached)

        return cached || networkFetch
      })
    )
  }
})
