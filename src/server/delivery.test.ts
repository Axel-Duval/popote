import { NodeFileSystem, NodeHttpPlatform, NodePath } from "@effect/platform-node"
import { Layer } from "effect"
import { Etag, HttpRouter } from "effect/http"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { gunzipSync } from "node:zlib"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { makeAppLayer } from "./App.ts"
import { Client } from "./test-client.ts"
import type { Handler } from "./test-client.ts"
import { FakeOidcProvider } from "./test-oidc.ts"

const provider = new FakeOidcProvider()

// What the static file server needs from the platform: the real file system, as the production server has.
const platform = NodeHttpPlatform.layer.pipe(Layer.provideMerge(Layer.mergeAll(NodeFileSystem.layer, NodePath.layer, Etag.layerWeak)))

const SCRIPT = `console.log("${"popote ".repeat(2000)}")`
const BROWSER = { accept: "text/html", "accept-encoding": "gzip" }

let handler: Handler
let dispose: () => Promise<void>
let webDir: string

beforeAll(() => {
  webDir = mkdtempSync(join(tmpdir(), "popote-web-"))
  mkdirSync(join(webDir, "assets"))
  writeFileSync(join(webDir, "index.html"), "<!doctype html><title>Popote</title>")
  writeFileSync(join(webDir, "assets", "index-abc123.js"), SCRIPT)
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

describe("delivery", () => {
  it("lets the browser keep the hashed assets forever but revalidate the page", async () => {
    const asset = await new Client(handler).call("GET", "/assets/index-abc123.js", undefined, BROWSER)
    expect(asset.status).toBe(200)
    expect(asset.headers.get("cache-control")).toBe("public, max-age=31536000, immutable")
    const page = await new Client(handler).call("GET", "/", undefined, BROWSER)
    expect(page.headers.get("cache-control")).toBe("no-cache")
  })

  it("does not make a missing asset immutable", async () => {
    const missing = await new Client(handler).call("GET", "/assets/index-gone.js", undefined, BROWSER)
    expect(missing.status).toBe(404)
    expect(missing.headers.get("cache-control") ?? "").not.toContain("immutable")
  })

  it("compresses scripts for browsers that accept it, and only for them", async () => {
    const compressed = await new Client(handler).call("GET", "/assets/index-abc123.js", undefined, BROWSER)
    expect(compressed.headers.get("content-encoding")).toBe("gzip")
    expect(compressed.bytes.length).toBeLessThan(SCRIPT.length / 10)
    expect(gunzipSync(compressed.bytes).toString()).toBe(SCRIPT)
    const plain = await new Client(handler).call("GET", "/assets/index-abc123.js", undefined, { accept: "*/*" })
    expect(plain.headers.get("content-encoding")).toBeNull()
    expect(new TextDecoder().decode(plain.bytes)).toBe(SCRIPT)
  })
})
