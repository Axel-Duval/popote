import { describe, expect, it } from "vitest"
import swPolicySource from "../../public/sw-policy.js?raw"
import { API_ROUTES } from "./api-routes.ts"
import { matchCachePolicy } from "./cache-matcher.ts"
import { CACHE_RULES, CLASSIFICATION, cachePolicy } from "./cache-policy.ts"

const endpoints = Object.entries(API_ROUTES).flatMap(([group, routes]) =>
  Object.entries(routes).map(([endpoint, [method, path]]) => ({
    name: `${group}.${endpoint}`,
    method: method as string,
    path: path as string,
    concrete: path.replaceAll(/:\w+/g, "abc")
  }))
)

// The offline rule of the hand-written service worker this policy replaced: every GET under /api, except the
// public share routes and the auth status route.
const oldRule = (method: string, pathname: string) =>
  method === "GET" && !pathname.startsWith("/api/shared/") && pathname !== "/api/auth/status" ? "cache" : "never"

const CACHED = [
  "session.me",
  "recipes.list",
  "recipes.get",
  "recipes.getPhoto",
  "recipes.getThumbnail",
  "recipes.getStepPhoto",
  "recipes.listShares",
  "recipes.listReviews"
]

// GET routes the old service worker cached by accident and that no longer are: admin lists, the full export, AI
// quota and the health probe have no use offline and must not outlive the session on a shared device. Food searches
// only serve the recipe editor, which is online-only, and every query would add an entry that never gets read again.
const NO_LONGER_CACHED = ["users.list", "data.export", "ai.status", "ai.usage", "system.health", "foods.search"]

describe("cache policy", () => {
  it("classifies every endpoint of the API", () => {
    const classified = Object.entries(CLASSIFICATION).flatMap(([group, routes]) =>
      Object.keys(routes).map((endpoint) => `${group}.${endpoint}`)
    )
    expect(classified.toSorted()).toEqual(endpoints.map((endpoint) => endpoint.name).toSorted())
    expect(CACHE_RULES).toHaveLength(endpoints.length)
  })

  it.each(endpoints)("$name: $method $path", ({ name, method, concrete }) => {
    expect(cachePolicy(method, concrete)).toBe(CACHED.includes(name) ? "cache" : "never")
  })

  it("keeps the old rule except for the routes deliberately no longer cached", () => {
    const changed = endpoints.filter(({ method, concrete }) => cachePolicy(method, concrete) !== oldRule(method, concrete))
    expect(changed.map((endpoint) => endpoint.name).toSorted()).toEqual(NO_LONGER_CACHED.toSorted())
    for (const endpoint of changed) expect(oldRule(endpoint.method, endpoint.concrete)).toBe("cache")
  })

  it("never caches the public, credential, admin, AI and export routes", () => {
    for (const path of ["/api/shared/abc", "/api/shared/abc/photo", "/api/shared/abc/steps/s1/photo"]) {
      expect(cachePolicy("GET", path)).toBe("never")
    }
    for (const path of ["/api/auth/status", "/api/users", "/api/data/export", "/api/ai/status", "/api/ai/usage"]) {
      expect(cachePolicy("GET", path)).toBe("never")
    }
  })

  it("caches recipes and their photos", () => {
    for (const path of [
      "/api/recipes",
      "/api/recipes/abc",
      "/api/recipes/abc/photo",
      "/api/recipes/abc/thumbnail",
      "/api/recipes/abc/steps/s1/photo"
    ]) {
      expect(cachePolicy("GET", path)).toBe("cache")
    }
  })

  it("never caches a write, even on a route that is cached for reads", () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      expect(cachePolicy(method, "/api/recipes")).toBe("never")
      expect(cachePolicy(method, "/api/recipes/abc/photo")).toBe("never")
    }
    expect(CACHE_RULES.filter((rule) => rule.policy === "cache").every((rule) => rule.method === "GET")).toBe(true)
  })

  it("never caches an /api request no rule classifies", () => {
    for (const path of ["/api", "/api/unknown", "/api/recipes/abc/unknown", "/api/recipes/", "/api/shared", "/apis"]) {
      expect(cachePolicy("GET", path)).toBe(path === "/apis" ? "cache" : "never")
    }
    expect(matchCachePolicy([], "GET", "/api/recipes")).toBe("never")
  })

  it("keeps the app shell and assets cacheable", () => {
    for (const path of ["/", "/recipes/abc", "/assets/index-abc.js", "/manifest.webmanifest"]) {
      expect(cachePolicy("GET", path)).toBe("cache")
    }
  })
})

describe("generated service worker policy", () => {
  const sw = new Function(`${swPolicySource}\nreturn { cachePolicy, CLEAR_API_CACHE }`)() as {
    readonly cachePolicy: typeof cachePolicy
    readonly CLEAR_API_CACHE: string
  }

  it("answers like the TypeScript policy for every route (run `node web/scripts/generate-api-routes.ts` if not)", () => {
    for (const { method, concrete } of endpoints) {
      expect(sw.cachePolicy(method, concrete)).toBe(cachePolicy(method, concrete))
    }
    for (const path of ["/", "/assets/a.js", "/api", "/api/unknown", "/api/recipes/abc/unknown", "/api/shared/abc"]) {
      expect(sw.cachePolicy("GET", path)).toBe(cachePolicy("GET", path))
    }
    expect(sw.cachePolicy("DELETE", "/api/recipes")).toBe("never")
  })

  it("shares the sign-out message", () => {
    expect(sw.CLEAR_API_CACHE).toBe("clear-api-cache")
  })
})
