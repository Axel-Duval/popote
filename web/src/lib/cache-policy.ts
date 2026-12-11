// What the service worker may keep on the device. Every endpoint of the shared HttpApi must be classified here: the
// table is typed against the generated API_ROUTES, so adding, renaming or removing a route fails `pnpm run typecheck`
// until this table follows. web/public/sw-policy.js is generated from this module and used by web/public/sw.js.
import { API_ROUTES } from "./api-routes.ts"
import { matchCachePolicy } from "./cache-matcher.ts"
import type { CachePolicy, CacheRule } from "./cache-matcher.ts"

export type { CachePolicy, CacheRule } from "./cache-matcher.ts"

type Classification = {
  readonly [G in keyof typeof API_ROUTES]: { readonly [E in keyof (typeof API_ROUTES)[G]]: CachePolicy }
}

// "cache": household data readable offline, purged on sign-out. "never": public, credential, admin, AI or bulk
// export responses, which must not stay on a shared device. Writes are never cached whatever is written here.
export const CLASSIFICATION = {
  auth: { status: "never", setup: "never", login: "never" },
  // The signed-in user is what lets the app start offline.
  session: { me: "cache", logout: "never", changePassword: "never" },
  users: { list: "never", create: "never", resetPassword: "never", remove: "never" },
  recipes: {
    list: "cache",
    get: "cache",
    create: "never",
    importUrl: "never",
    update: "never",
    remove: "never",
    getPhoto: "cache",
    getThumbnail: "cache",
    setPhoto: "never",
    removePhoto: "never",
    getStepPhoto: "cache",
    setStepPhoto: "never",
    removeStepPhoto: "never",
    listShares: "cache",
    createShare: "never",
    revokeShare: "never",
    listReviews: "cache",
    saveReview: "never",
    removeReview: "never"
  },
  shared: { get: "never", getPhoto: "never", getStepPhoto: "never" },
  data: { export: "never", import: "never" },
  ai: {
    status: "never",
    usage: "never",
    improveStep: "never",
    improveRecipe: "never",
    describe: "never",
    suggest: "never",
    importRecipe: "never"
  },
  foods: { search: "never", lookup: "never", match: "never" },
  system: { health: "never" }
} as const satisfies Classification

export const CACHE_RULES: ReadonlyArray<CacheRule> = Object.entries(API_ROUTES).flatMap(([group, endpoints]) =>
  Object.entries(endpoints).map(([endpoint, [method, path]]) => ({
    method,
    path,
    policy: (CLASSIFICATION as Record<string, Record<string, CachePolicy>>)[group]?.[endpoint] ?? "never"
  }))
)

export const cachePolicy = (method: string, pathname: string): CachePolicy => matchCachePolicy(CACHE_RULES, method, pathname)
