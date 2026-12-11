import { Effect } from "effect"
import { HttpServerRequest, HttpServerResponse } from "effect/http"
import type { PhotoFile } from "./Recipes.ts"

const IMMUTABLE = "private, max-age=31536000, immutable"
const REVALIDATE = "private, no-cache"

const matchesEtag = (header: string | undefined, etag: string) =>
  header !== undefined &&
  header.split(",").some((candidate) => {
    const tag = candidate.trim()
    return tag === "*" || tag.replace(/^W\//, "") === etag.replace(/^W\//, "")
  })

// A photo URL carries its version, so the response is immutable for that exact version and must be revalidated
// otherwise (no `v`, or a stale one). The ETag lets revalidation answer 304.
export const photoResponse = (photo: PhotoFile) =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest
    const requested = new URL(request.url, "http://localhost").searchParams.get("v")
    const etag = `W/"${photo.version}"`
    const headers = {
      "cache-control": requested === String(photo.version) ? IMMUTABLE : REVALIDATE,
      etag
    }
    if (matchesEtag(request.headers["if-none-match"], etag)) return HttpServerResponse.empty({ status: 304, headers })
    return HttpServerResponse.uint8Array(photo.data, { headers, contentType: "image/jpeg" })
  })
