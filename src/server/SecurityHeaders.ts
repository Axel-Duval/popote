import { Effect } from "effect"
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http"

// The app is a single-origin bundle: scripts, styles, fonts and the API all come from the server itself. Icons are CSS
// masks drawn from data: URLs and photo previews are blob: URLs, so images allow those two. Nothing is inline.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "img-src 'self' data: blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join("; ")

// A share link is a capability held by whoever has the URL: it must not leak through Referer, nor be listed by search engines.
const isShared = (pathname: string): boolean =>
  pathname === "/s" || pathname.startsWith("/s/") || pathname === "/api/shared" || pathname.startsWith("/api/shared/")

export const securityHeaders = (pathname: string): Record<string, string> => ({
  "content-security-policy": CONTENT_SECURITY_POLICY,
  "referrer-policy": "no-referrer",
  "x-content-type-options": "nosniff",
  ...(isShared(pathname) ? { "x-robots-tag": "noindex, nofollow" } : {})
})

// Installed on every route, the API and the web app alike.
export const SecurityHeaders = HttpRouter.middleware(
  (httpEffect) =>
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest
      const response = yield* httpEffect
      return HttpServerResponse.setHeaders(response, securityHeaders(new URL(request.url, "http://localhost").pathname))
    }),
  { global: true }
)
