// Pure matching half of the offline cache policy. It has no imports on purpose: web/scripts/generate-api-routes.ts
// copies it, types stripped, into web/public/sw-policy.js, so the service worker runs the code tested here.
export type CachePolicy = "cache" | "never"

export interface CacheRule {
  readonly method: string
  readonly path: string
  readonly policy: CachePolicy
}

// Message the page sends the service worker on sign-out to purge the cached API responses.
export const CLEAR_API_CACHE = "clear-api-cache"

// Message the page sends a waiting service worker once the user accepted the new version.
export const SKIP_WAITING = "skip-waiting"

const matches = (pattern: string, pathname: string): boolean => {
  const want = pattern.split("/")
  const have = pathname.split("/")
  return want.length === have.length && want.every((part, i) => (part.startsWith(":") ? have[i] !== "" : part === have[i]))
}

// Only GET responses are ever cached. Outside /api (shell, assets) any GET is; an /api request is cached only when
// a rule classifies it, so a route nobody classified is never kept on the device.
export const matchCachePolicy = (rules: ReadonlyArray<CacheRule>, method: string, pathname: string): CachePolicy => {
  if (method !== "GET") return "never"
  if (pathname !== "/api" && !pathname.startsWith("/api/")) return "cache"
  return rules.find((rule) => rule.method === method && matches(rule.path, pathname))?.policy ?? "never"
}
