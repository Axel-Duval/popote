// Read-only offline support: the app shell and the GET /api responses classified "cache" by cachePolicy are kept.
importScripts("/sw-policy.js")

// v3: drops the cached food searches, and the caches are bounded from now on.
const VERSION = "v3"
const SHELL_CACHE = `shell-${VERSION}`
const ASSET_CACHE = `assets-${VERSION}`
const API_CACHE = `api-${VERSION}`
const KNOWN = [SHELL_CACHE, ASSET_CACHE, API_CACHE]

// A safety net, oldest entries first out. Assets pile up with every release (new hashes); the API cache holds the
// recipes with their photos and reviews, so its limit is high.
const LIMITS = { [SHELL_CACHE]: 20, [ASSET_CACHE]: 100, [API_CACHE]: 3000 }
const TRIM_EVERY = 25

// With a copy on the device, a network slower than this loses against it: a weak signal must not freeze the app.
const NETWORK_TIMEOUT_MS = 4000

self.addEventListener("install", (event) => {
  // No skipWaiting here: the page offers the new version and asks for it (SKIP_WAITING), so a release never
  // swaps the code under someone who is in the middle of a recipe.
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(["/", "/manifest.webmanifest", "/icon-192.png"])))
})

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => !KNOWN.includes(key)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  )
})

self.addEventListener("message", (event) => {
  if (event.data === CLEAR_API_CACHE) event.waitUntil(caches.delete(API_CACHE))
  else if (event.data === SKIP_WAITING) void self.skipWaiting()
})

let puts = 0

const trim = async (cache, limit) => {
  const keys = await cache.keys()
  await Promise.all(keys.slice(0, Math.max(0, keys.length - limit)).map((key) => cache.delete(key)))
}

const store = async (cacheName, key, response) => {
  const cache = await caches.open(cacheName)
  const url = new URL(typeof key === "string" ? key : key.url, self.location.origin)
  // A versioned URL (?v=) replaces the earlier versions of the same resource: they can never be asked for again.
  if (url.searchParams.has("v")) {
    for (const other of await cache.keys(key, { ignoreSearch: true })) {
      if (other.url !== url.href) await cache.delete(other)
    }
  }
  await cache.put(key, response)
  if (++puts % TRIM_EVERY === 0) await trim(cache, LIMITS[cacheName])
}

const networkFirst = async (event, request, cacheName, fallbackKey) => {
  const key = fallbackKey ?? request
  const network = fetch(request).then(async (response) => {
    if (response.ok) await store(cacheName, key, response.clone())
    return response
  })
  // The page may be answered before the network is done: the worker stays alive until the copy is refreshed.
  event.waitUntil(network.catch(() => undefined))
  const cached = await (await caches.open(cacheName)).match(key)
  if (cached === undefined) return network
  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT_MS, cached))
  return Promise.race([network.catch(() => cached), timeout])
}

const cacheFirst = async (event, request, cacheName) => {
  const cached = await (await caches.open(cacheName)).match(request)
  if (cached) return cached
  const response = await fetch(request)
  if (response.ok) event.waitUntil(store(cacheName, request, response.clone()))
  return response
}

self.addEventListener("fetch", (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (cachePolicy(request.method, url.pathname) === "never") return

  if (url.pathname.startsWith("/api/")) {
    event.respondWith(networkFirst(event, request, API_CACHE))
    return
  }

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(event, request, SHELL_CACHE, "/"))
    return
  }

  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(cacheFirst(event, request, ASSET_CACHE))
    return
  }

  event.respondWith(networkFirst(event, request, SHELL_CACHE))
})
