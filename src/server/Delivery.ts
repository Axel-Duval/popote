import { Effect, Layer } from "effect"
import { HttpMiddleware, HttpPlatform, HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http"

// The build names every file under /assets after its content, so a given URL never changes. The rest of the web app
// (index.html, the service worker) keeps the static server's "no-cache": it is revalidated on every load.
const IMMUTABLE = "public, max-age=31536000, immutable"

const ImmutableAssets = HttpRouter.middleware(
  (httpEffect) =>
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest
      const response = yield* httpEffect
      const { pathname } = new URL(request.url, "http://localhost")
      return response.status === 200 && pathname.startsWith("/assets/")
        ? HttpServerResponse.setHeader(response, "cache-control", IMMUTABLE)
        : response
    }),
  { global: true }
)

// Brotli or gzip for the text responses (scripts, styles, JSON, SVG) when the browser accepts it. Photos are JPEG and
// are left alone. A reverse proxy that compresses by itself sees the encoding already set and does not do it twice.
const Compression = HttpRouter.middleware(
  Effect.gen(function* () {
    const platform = yield* HttpPlatform.HttpPlatform
    const compress = HttpMiddleware.compression()
    return (httpEffect) => Effect.provideService(compress(httpEffect), HttpPlatform.HttpPlatform, platform)
  }),
  { global: true }
)

export const Delivery = Layer.mergeAll(ImmutableAssets, Compression)
