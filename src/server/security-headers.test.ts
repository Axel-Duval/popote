import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { NodeFileSystem, NodeHttpPlatform, NodePath } from "@effect/platform-node"
import { Layer } from "effect"
import { Etag, HttpRouter } from "effect/http"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { makeAppLayer } from "./App.ts"
import { securityHeaders } from "./SecurityHeaders.ts"
import { Client } from "./test-client.ts"
import type { Handler } from "./test-client.ts"
import { FakeOidcProvider } from "./test-oidc.ts"

const provider = new FakeOidcProvider()

// What the static file server needs from the platform: the real file system, as the production server has.
const platform = NodeHttpPlatform.layer.pipe(Layer.provideMerge(Layer.mergeAll(NodeFileSystem.layer, NodePath.layer, Etag.layerWeak)))

// The web app falls back to index.html only for requests that accept HTML, as a browser navigation does.
const BROWSER = { accept: "text/html" }

let handler: Handler
let dispose: () => Promise<void>
let webDir: string

beforeAll(() => {
  webDir = mkdtempSync(join(tmpdir(), "popote-web-"))
  writeFileSync(join(webDir, "index.html"), "<!doctype html><title>Popote</title>")
  const web = HttpRouter.toWebHandler(
    makeAppLayer({ databaseFile: ":memory:", oidc: provider.settings, webDir }).pipe(Layer.provide(platform))
  )
  handler = (request) => web.handler(request)
  dispose = web.dispose
})

afterAll(async () => {
  await dispose()
  rmSync(webDir, { recursive: true, force: true })
})

describe("security headers", () => {
  it("restricts every response to the app's own origin and hides the referrer", async () => {
    for (const path of ["/", "/recipes/anything", "/api/health"]) {
      const { headers, status } = await new Client(handler).call("GET", path, undefined, BROWSER)
      expect(status, path).toBeLessThan(300)
      expect(headers.get("content-security-policy"), path).toContain("default-src 'self'")
      expect(headers.get("content-security-policy"), path).toContain("frame-ancestors 'none'")
      expect(headers.get("referrer-policy"), path).toBe("no-referrer")
      expect(headers.get("x-content-type-options"), path).toBe("nosniff")
      expect(headers.get("x-robots-tag"), path).toBeNull()
    }
  })

  it("keeps share links out of search engines, page and API alike, even for a revoked link", async () => {
    for (const path of ["/s/some-token", "/api/shared/some-token", "/api/shared/some-token/photo"]) {
      const { headers } = await new Client(handler).call("GET", path, undefined, BROWSER)
      expect(headers.get("x-robots-tag"), path).toBe("noindex, nofollow")
      expect(headers.get("referrer-policy"), path).toBe("no-referrer")
    }
  })

  it("only treats paths under /s/ and /api/shared/ as share links", () => {
    expect(securityHeaders("/s/abc")["x-robots-tag"]).toBeDefined()
    expect(securityHeaders("/settings")["x-robots-tag"]).toBeUndefined()
    expect(securityHeaders("/api/shared-things")["x-robots-tag"]).toBeUndefined()
  })
})
