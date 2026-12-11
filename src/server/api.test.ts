import { Layer } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { makeAppLayer } from "./App.ts"
import { Client } from "./test-client.ts"
import type { Handler } from "./test-client.ts"
import { dimensions, makeJpeg } from "./test-jpeg.ts"

const recipeBody = {
  title: "Crêpes",
  description: "Simples",
  servings: 4,
  prepMinutes: 10,
  cookMinutes: 20,
  ingredients: [{ quantity: 250, unit: "g", name: "farine", note: "" }],
  steps: [
    { id: "s1", text: "Mélanger" },
    { id: "s2", text: "Cuire" }
  ],
  tags: ["dessert"],
  seasons: ["summer"],
  notes: "secret",
  nutrition: { kcal: 300, proteinG: null, carbsG: null, fatG: null }
}

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9])

let handler: Handler
let dispose: () => Promise<void>

beforeAll(() => {
  const web = HttpRouter.toWebHandler(
    makeAppLayer({ databaseFile: ":memory:", secureCookies: false }).pipe(Layer.provide(HttpServer.layerServices))
  )
  handler = (request) => web.handler(request)
  dispose = web.dispose
})

afterAll(() => dispose())

describe("household api", () => {
  it("requires setup, then authentication for private routes", async () => {
    const admin = new Client(handler)
    expect((await admin.call("GET", "/api/auth/status")).json).toEqual({ needsSetup: true })
    expect((await admin.call("GET", "/api/recipes")).status).toBe(401)

    const setup = await admin.call("POST", "/api/auth/setup", { username: "axel", displayName: "Axel", password: "password123" })
    expect(setup.status).toBe(200)
    expect(setup.json).toMatchObject({ username: "axel", role: "admin" })
    expect(setup.headers.get("set-cookie")).toMatch(/HttpOnly/i)
    expect((await admin.call("GET", "/api/auth/status")).json).toEqual({ needsSetup: false })
    expect((await admin.call("GET", "/api/auth/me")).json).toMatchObject({ username: "axel" })

    const second = await new Client(handler).call("POST", "/api/auth/setup", {
      username: "mallory",
      displayName: "M",
      password: "password123"
    })
    expect(second.status).toBe(409)
    expect(second.json.code).toBe("alreadyConfigured")
  })

  it("validates login credentials and locks out repeated failures", async () => {
    const anon = new Client(handler)
    const wrong = await anon.call("POST", "/api/auth/login", { username: "axel", password: "wrong-password" })
    expect(wrong.status).toBe(401)
    expect(wrong.json.code).toBe("invalidCredentials")
    expect((await anon.call("POST", "/api/auth/login", { username: "ghost", password: "whatever123" })).status).toBe(401)
    const ok = await anon.call("POST", "/api/auth/login", { username: "AXEL", password: "password123" })
    expect(ok.status).toBe(200)

    const attacker = new Client(handler)
    for (let i = 0; i < 5; i++) {
      await attacker.call("POST", "/api/auth/login", { username: "locked", password: "nope-nope-nope" })
    }
    expect((await attacker.call("POST", "/api/auth/login", { username: "locked", password: "nope-nope-nope" })).status).toBe(429)
  })

  it("manages users as an admin only", async () => {
    const admin = new Client(handler)
    await admin.call("POST", "/api/auth/login", { username: "axel", password: "password123" })
    const created = await admin.call("POST", "/api/users", {
      username: "camille",
      displayName: "Camille",
      password: "secret-pass-1",
      role: "member"
    })
    expect(created.status).toBe(200)
    expect((await admin.call("POST", "/api/users", { ...created.json, password: "secret-pass-1", role: "member" })).status).toBe(409)

    const member = new Client(handler)
    expect((await member.call("POST", "/api/auth/login", { username: "camille", password: "secret-pass-1" })).status).toBe(200)
    expect((await member.call("GET", "/api/users")).status).toBe(403)
    expect((await member.call("DELETE", `/api/users/${created.json.id}`)).status).toBe(403)

    const me = (await admin.call("GET", "/api/auth/me")).json
    const selfDelete = await admin.call("DELETE", `/api/users/${me.id}`)
    expect(selfDelete.status).toBe(409)
    expect(selfDelete.json.code).toBe("cannotDeleteSelf")

    expect((await admin.call("POST", `/api/users/${created.json.id}/password`, { newPassword: "brand-new-pass" })).status).toBe(204)
    expect((await member.call("GET", "/api/auth/me")).status).toBe(401)
    expect((await member.call("POST", "/api/auth/login", { username: "camille", password: "brand-new-pass" })).status).toBe(200)

    expect((await admin.call("DELETE", `/api/users/${created.json.id}`)).status).toBe(204)
    expect((await member.call("GET", "/api/auth/me")).status).toBe(401)
  })

  it("changes password and ends the session on logout", async () => {
    const client = new Client(handler)
    await client.call("POST", "/api/auth/login", { username: "axel", password: "password123" })
    expect((await client.call("POST", "/api/auth/password", { currentPassword: "nope", newPassword: "another-pass-1" })).status).toBe(401)
    expect(
      (await client.call("POST", "/api/auth/password", { currentPassword: "password123", newPassword: "another-pass-1" })).status
    ).toBe(204)
    expect((await client.call("GET", "/api/auth/me")).status).toBe(200)
    expect((await client.call("POST", "/api/auth/logout")).status).toBe(204)
    expect((await client.call("GET", "/api/auth/me")).status).toBe(401)
    expect((await new Client(handler).call("POST", "/api/auth/login", { username: "axel", password: "password123" })).status).toBe(401)
    expect((await client.call("POST", "/api/auth/login", { username: "axel", password: "another-pass-1" })).status).toBe(200)
  })

  it("covers recipe CRUD, photos, shares and backups", async () => {
    const client = new Client(handler)
    await client.call("POST", "/api/auth/login", { username: "axel", password: "another-pass-1" })

    expect((await client.call("POST", "/api/recipes", { ...recipeBody, servings: 0 })).status).toBe(400)
    expect((await client.call("POST", "/api/recipes", { ...recipeBody, title: "" })).status).toBe(400)

    const created = await client.call("POST", "/api/recipes", recipeBody)
    expect(created.status).toBe(200)
    const id: string = created.json.id
    expect(created.json).toMatchObject({
      title: "Crêpes",
      photoVersion: null,
      authorName: "Axel",
      tags: ["dessert"],
      seasons: ["summer"],
      steps: [
        { id: "s1", text: "Mélanger", photoVersion: null },
        { id: "s2", text: "Cuire", photoVersion: null }
      ]
    })

    const updated = await client.call("PUT", `/api/recipes/${id}`, { ...recipeBody, title: "Crêpes bretonnes", nutrition: null })
    expect(updated.json).toMatchObject({ title: "Crêpes bretonnes", nutrition: null })
    expect((await client.call("PUT", "/api/recipes/missing", recipeBody)).status).toBe(404)

    expect((await client.call("PUT", `/api/recipes/${id}/photo`, new Uint8Array([1, 2, 3, 4]))).status).toBe(422)
    const withPhoto = await client.call("PUT", `/api/recipes/${id}/photo`, JPEG)
    expect(withPhoto.status).toBe(200)
    expect(withPhoto.json.photoVersion).toBeTypeOf("number")
    const photo = await client.call("GET", `/api/recipes/${id}/photo`)
    expect(photo.headers.get("content-type")).toBe("image/jpeg")
    expect(Array.from(photo.bytes)).toEqual(Array.from(JPEG))

    expect((await client.call("PUT", `/api/recipes/${id}/steps/s1/photo`, new Uint8Array([1, 2, 3, 4]))).status).toBe(422)
    expect((await client.call("PUT", `/api/recipes/${id}/steps/nope/photo`, JPEG)).status).toBe(404)
    const withStepPhoto = await client.call("PUT", `/api/recipes/${id}/steps/s1/photo`, JPEG)
    expect(withStepPhoto.json.steps[0].photoVersion).toBeTypeOf("number")
    expect(withStepPhoto.json.steps[1].photoVersion).toBeNull()
    expect(Array.from((await client.call("GET", `/api/recipes/${id}/steps/s1/photo`)).bytes)).toEqual(Array.from(JPEG))
    expect((await client.call("GET", `/api/recipes/${id}/steps/s2/photo`)).status).toBe(404)

    // Reordering keeps photos attached to their step, deleting a step drops its photo.
    const reordered = await client.call("PUT", `/api/recipes/${id}`, {
      ...recipeBody,
      title: "Crêpes bretonnes",
      steps: [
        { id: "s2", text: "Cuire" },
        { id: "s1", text: "Mélanger" },
        { id: "s3", text: "Servir" }
      ]
    })
    expect(reordered.json.steps.map((s: { id: string; photoVersion: number | null }) => [s.id, s.photoVersion !== null])).toEqual([
      ["s2", false],
      ["s1", true],
      ["s3", false]
    ])
    const dropped = await client.call("PUT", `/api/recipes/${id}`, {
      ...recipeBody,
      title: "Crêpes bretonnes",
      steps: [{ id: "s2", text: "Cuire" }]
    })
    expect(dropped.json.steps).toHaveLength(1)
    expect((await client.call("GET", `/api/recipes/${id}/steps/s1/photo`)).status).toBe(404)
    const restored = await client.call("PUT", `/api/recipes/${id}`, { ...recipeBody, title: "Crêpes bretonnes", nutrition: null })
    expect(restored.json.steps.every((step: { photoVersion: number | null }) => step.photoVersion === null)).toBe(true)
    await client.call("PUT", `/api/recipes/${id}/steps/s1/photo`, JPEG)
    expect((await client.call("DELETE", `/api/recipes/${id}/steps/s1/photo`)).json.steps[0].photoVersion).toBeNull()
    await client.call("PUT", `/api/recipes/${id}/steps/s1/photo`, JPEG)

    expect((await client.call("POST", "/api/recipes", { ...recipeBody, seasons: ["monsoon"] })).status).toBe(400)
    expect((await client.call("POST", "/api/recipes", { ...recipeBody, steps: [{ id: "bad id!", text: "x" }] })).status).toBe(400)

    const list = await client.call("GET", "/api/recipes")
    expect(list.json).toHaveLength(1)

    const share = await client.call("POST", `/api/recipes/${id}/shares`)
    expect(share.status).toBe(200)
    const anon = new Client(handler)
    const shared = await anon.call("GET", `/api/shared/${share.json.token}`)
    expect(shared.status).toBe(200)
    expect(shared.json).toMatchObject({ title: "Crêpes bretonnes", hasPhoto: true })
    expect(shared.json).not.toHaveProperty("notes")
    expect(shared.json.seasons).toEqual(["summer"])
    expect((await anon.call("GET", `/api/shared/${share.json.token}/steps/s1/photo`)).bytes.length).toBe(JPEG.length)
    expect((await anon.call("GET", `/api/shared/other/steps/s1/photo`)).status).toBe(404)
    expect((await anon.call("GET", `/api/shared/${share.json.token}/photo`)).bytes.length).toBe(JPEG.length)
    expect((await anon.call("GET", `/api/recipes/${id}`)).status).toBe(401)
    expect((await anon.call("GET", "/api/shared/not-a-token")).status).toBe(404)

    const backup = await client.call("GET", "/api/data/export")
    expect(backup.status).toBe(200)
    expect(backup.json.format).toBe("popote/v1")
    expect(backup.json.recipes[0]).toMatchObject({ title: "Crêpes bretonnes", notes: "secret" })
    expect(backup.json.recipes[0].photo).toBeTypeOf("string")

    const imported = await client.call("POST", "/api/data/import", backup.json)
    expect(imported.json).toEqual({ imported: 1 })
    const afterImport = (await client.call("GET", "/api/recipes")).json
    expect(afterImport).toHaveLength(2)
    expect(afterImport.every((r: { photoVersion: number | null }) => r.photoVersion !== null)).toBe(true)
    const imported1 = afterImport.find((r: { id: string }) => r.id !== id)
    expect(imported1.steps.find((step: { id: string; photoVersion: number | null }) => step.id === "s1").photoVersion).not.toBeNull()
    expect(imported1.seasons).toEqual(["summer"])

    expect((await client.call("DELETE", `/api/recipes/shares/${share.json.id}`)).status).toBe(204)
    expect((await anon.call("GET", `/api/shared/${share.json.token}`)).status).toBe(404)

    expect((await client.call("DELETE", `/api/recipes/${id}/photo`)).json.photoVersion).toBeNull()
    expect((await client.call("GET", `/api/recipes/${id}/photo`)).status).toBe(404)

    expect((await client.call("DELETE", `/api/recipes/${id}`)).status).toBe(204)
    expect((await client.call("DELETE", `/api/recipes/${id}`)).status).toBe(404)
    expect((await client.call("GET", "/api/recipes")).json).toHaveLength(1)
  })

  it("caches photo responses for a version-matched URL and revalidates otherwise", async () => {
    const client = new Client(handler)
    await client.call("POST", "/api/auth/login", { username: "axel", password: "another-pass-1" })
    const id: string = (await client.call("POST", "/api/recipes", recipeBody)).json.id
    const jpeg = await makeJpeg(800, 600)
    const version: number = (await client.call("PUT", `/api/recipes/${id}/photo`, jpeg)).json.photoVersion
    const stepVersion: number = (await client.call("PUT", `/api/recipes/${id}/steps/s1/photo`, jpeg)).json.steps[0].photoVersion
    const token: string = (await client.call("POST", `/api/recipes/${id}/shares`)).json.token
    const anon = new Client(handler)
    const immutable = "private, max-age=31536000, immutable"
    const revalidate = "private, no-cache"

    const cases = [
      { caller: client, path: `/api/recipes/${id}/photo`, version },
      { caller: client, path: `/api/recipes/${id}/thumbnail`, version },
      { caller: client, path: `/api/recipes/${id}/steps/s1/photo`, version: stepVersion },
      { caller: anon, path: `/api/shared/${token}/photo`, version },
      { caller: anon, path: `/api/shared/${token}/steps/s1/photo`, version: stepVersion }
    ]
    for (const { caller, path, version } of cases) {
      const current = await caller.call("GET", `${path}?v=${version}`)
      expect([path, current.status, current.headers.get("content-type"), current.headers.get("cache-control")]).toEqual([
        path,
        200,
        "image/jpeg",
        immutable
      ])
      const etag = current.headers.get("etag")
      expect(etag).toBe(`W/"${version}"`)

      expect((await caller.call("GET", path)).headers.get("cache-control")).toBe(revalidate)
      expect((await caller.call("GET", `${path}?v=${version - 1}`)).headers.get("cache-control")).toBe(revalidate)
      expect((await caller.call("GET", `${path}?v=abc`)).headers.get("cache-control")).toBe(revalidate)
      expect((await caller.call("GET", path)).headers.get("etag")).toBe(etag)

      const revalidated = await caller.call("GET", path, undefined, { "if-none-match": etag! })
      expect([revalidated.status, revalidated.bytes.length, revalidated.headers.get("etag")]).toEqual([304, 0, etag])
      expect(revalidated.headers.get("cache-control")).toBe(revalidate)
      expect((await caller.call("GET", `${path}?v=${version}`, undefined, { "if-none-match": `"other", ${etag}` })).status).toBe(304)
      expect((await caller.call("GET", path, undefined, { "if-none-match": `W/"${version - 1}"` })).status).toBe(200)
    }

    expect(
      (await client.call("GET", `/api/recipes/${id}/photo?v=${version}`, undefined, { "if-none-match": `W/"${version}"` })).headers.get(
        "cache-control"
      )
    ).toBe(immutable)
    // Photo errors are not cached.
    expect((await client.call("GET", `/api/recipes/${id}/steps/s2/photo?v=${stepVersion}`)).headers.get("cache-control")).toBeNull()
    expect((await anon.call("GET", `/api/recipes/${id}/photo`)).status).toBe(401)

    // A replaced photo gets a new version, so the previous URL is no longer immutable.
    await new Promise((resolve) => setTimeout(resolve, 5))
    const replaced: number = (await client.call("PUT", `/api/recipes/${id}/photo`, await makeJpeg(640, 480))).json.photoVersion
    expect(replaced).not.toBe(version)
    expect((await client.call("GET", `/api/recipes/${id}/photo?v=${version}`)).headers.get("cache-control")).toBe(revalidate)
    expect((await client.call("GET", `/api/recipes/${id}/photo?v=${replaced}`)).headers.get("cache-control")).toBe(immutable)

    await client.call("DELETE", `/api/recipes/${id}`)
  })

  it("serves a list thumbnail made at upload, replaced with the photo, and carried through backups", async () => {
    const client = new Client(handler)
    await client.call("POST", "/api/auth/login", { username: "axel", password: "another-pass-1" })
    const id: string = (await client.call("POST", "/api/recipes", recipeBody)).json.id
    expect((await client.call("GET", `/api/recipes/${id}/thumbnail`)).status).toBe(404)
    expect((await client.call("GET", "/api/recipes/missing/thumbnail")).status).toBe(404)

    const landscape = await makeJpeg(1600, 1200)
    await client.call("PUT", `/api/recipes/${id}/photo`, landscape)
    const thumbnail = await client.call("GET", `/api/recipes/${id}/thumbnail`)
    expect(thumbnail.status).toBe(200)
    expect(thumbnail.headers.get("content-type")).toBe("image/jpeg")
    expect(await dimensions(thumbnail.bytes)).toEqual({ width: 640, height: 480, format: "jpeg" })
    expect(thumbnail.bytes.length).toBeLessThan(landscape.length)
    expect(Array.from((await client.call("GET", `/api/recipes/${id}/photo`)).bytes)).toEqual(Array.from(landscape))

    // Replacing the photo replaces the thumbnail; a small photo is never enlarged and EXIF rotation is applied.
    const portrait = await makeJpeg(1200, 1600)
    await client.call("PUT", `/api/recipes/${id}/photo`, portrait)
    expect(await dimensions((await client.call("GET", `/api/recipes/${id}/thumbnail`)).bytes)).toMatchObject({ width: 480, height: 640 })
    await client.call("PUT", `/api/recipes/${id}/photo`, await makeJpeg(400, 300, 6))
    expect(await dimensions((await client.call("GET", `/api/recipes/${id}/thumbnail`)).bytes)).toMatchObject({ width: 300, height: 400 })
    await client.call("PUT", `/api/recipes/${id}/photo`, landscape)

    const backup = (await client.call("GET", "/api/data/export")).json
    expect(JSON.stringify(backup)).not.toContain("thumb")
    const exported = backup.recipes.find(
      (recipe: { photo: string | null; title: string }) => recipe.photo !== null && recipe.title === "Crêpes"
    )
    const before = new Set((await client.call("GET", "/api/recipes")).json.map((recipe: { id: string }) => recipe.id))
    await client.call("POST", "/api/data/import", { ...backup, recipes: [exported] })
    const copy: string = (await client.call("GET", "/api/recipes")).json.find((recipe: { id: string }) => !before.has(recipe.id)).id
    const copied = await client.call("GET", `/api/recipes/${copy}/thumbnail`)
    expect(await dimensions(copied.bytes)).toEqual({ width: 640, height: 480, format: "jpeg" })
    expect(copied.bytes.length).toBeLessThan(landscape.length)

    // A JPEG that cannot be decoded is stored anyway: no thumbnail, so the full photo is served.
    await client.call("PUT", `/api/recipes/${copy}/photo`, JPEG)
    expect((await client.call("PUT", `/api/recipes/${id}/photo`, JPEG)).status).toBe(200)
    expect(Array.from((await client.call("GET", `/api/recipes/${id}/thumbnail`)).bytes)).toEqual(Array.from(JPEG))
    expect(Array.from((await client.call("GET", `/api/recipes/${copy}/thumbnail`)).bytes)).toEqual(Array.from(JPEG))

    expect((await client.call("DELETE", `/api/recipes/${id}/photo`)).json.photoVersion).toBeNull()
    expect((await client.call("GET", `/api/recipes/${id}/thumbnail`)).status).toBe(404)
    await client.call("DELETE", `/api/recipes/${id}`)
    await client.call("DELETE", `/api/recipes/${copy}`)
  })

  it("rejects a backup containing a non-JPEG photo without importing anything", async () => {
    const client = new Client(handler)
    await client.call("POST", "/api/auth/login", { username: "axel", password: "another-pass-1" })
    const before = (await client.call("GET", "/api/recipes")).json.length
    const bad = await client.call("POST", "/api/data/import", {
      format: "popote/v1",
      exportedAt: "2026-01-01T00:00:00.000Z",
      recipes: [
        { ...recipeBody, steps: [{ id: "s1", text: "x", photo: null }], photo: Buffer.from("not an image").toString("base64"), reviews: [] }
      ]
    })
    expect(bad.status).toBe(422)
    expect((await client.call("GET", "/api/recipes")).json).toHaveLength(before)
  })

  it("searches the Ciqual table and suggests a food per ingredient without AI", async () => {
    const client = new Client(handler)
    await client.call("POST", "/api/auth/login", { username: "axel", password: "another-pass-1" })
    expect((await new Client(handler).call("GET", "/api/foods?q=poireau")).status).toBe(401)

    const typed = (await client.call("GET", `/api/foods?q=${encodeURIComponent("poir")}`)).json.map((f: { name: string }) => f.name)
    expect(typed.slice(0, 4)).toEqual(expect.arrayContaining(["Poireau, cru", "Poire, chair, crue (aliment moyen)"]))

    const names = ["Poireaux", "œufs", "lait", "pommes de terre", "huile d'olive", "xyz inconnu"]
    const matched = (await client.call("POST", "/api/foods/match", { names })).json.foods
    expect(matched.map((food: { name: string } | null) => food?.name ?? null)).toEqual([
      "Poireau, cru",
      "Oeuf cru",
      "Lait demi-écrémé (aliment moyen)",
      "Pomme de terre, sans peau, crue",
      "Huile d'olive vierge extra",
      null
    ])
    expect(matched[1]).toMatchObject({ code: 22000, kcal: 140, proteinG: 12.8 })

    const looked = (await client.call("POST", "/api/foods/lookup", { codes: [22000, 999999] })).json
    expect(looked.map((food: { code: number }) => food.code)).toEqual([22000])
  })

  it("stores the Ciqual food and weight chosen for an ingredient", async () => {
    const client = new Client(handler)
    await client.call("POST", "/api/auth/login", { username: "axel", password: "another-pass-1" })
    const created = await client.call("POST", "/api/recipes", {
      ...recipeBody,
      ingredients: [{ quantity: 1, unit: "boîte", name: "tomates pelées", note: "", foodCode: 20047, grams: 400 }]
    })
    expect(created.json.ingredients[0]).toMatchObject({ foodCode: 20047, grams: 400 })
    // Ingredients saved before the Ciqual link existed keep working.
    expect(
      (await client.call("GET", "/api/recipes")).json.every((r: { ingredients: Array<unknown> }) => Array.isArray(r.ingredients))
    ).toBe(true)
    await client.call("DELETE", `/api/recipes/${created.json.id}`)
  })

  it("keeps one review per person, averages ratings and restricts deletion", async () => {
    const admin = new Client(handler)
    await admin.call("POST", "/api/auth/login", { username: "axel", password: "another-pass-1" })
    const memberUser = (
      await admin.call("POST", "/api/users", {
        username: "dominique",
        displayName: "Dominique",
        password: "secret-pass-2",
        role: "member"
      })
    ).json
    const member = new Client(handler)
    await member.call("POST", "/api/auth/login", { username: "dominique", password: "secret-pass-2" })
    const id: string = (await admin.call("POST", "/api/recipes", recipeBody)).json.id
    const rated = () => admin.call("GET", "/api/recipes").then((r) => r.json.find((recipe: { id: string }) => recipe.id === id).rating)

    expect(await rated()).toBeNull()
    expect((await admin.call("PUT", `/api/recipes/${id}/reviews`, { rating: 6, comment: "" })).status).toBe(400)
    const mine = await admin.call("PUT", `/api/recipes/${id}/reviews`, { rating: 2, comment: "  Trop sucré  " })
    expect(mine.json).toMatchObject({ rating: 2, comment: "Trop sucré", authorName: "Axel" })
    const replaced = await admin.call("PUT", `/api/recipes/${id}/reviews`, { rating: 4, comment: "" })
    expect(replaced.json.id).toBe(mine.json.id)
    const theirs = await member.call("PUT", `/api/recipes/${id}/reviews`, { rating: 5, comment: "Parfait" })
    expect(await rated()).toEqual({ average: 4.5, count: 2 })
    expect((await member.call("GET", `/api/recipes/${id}/reviews`)).json).toHaveLength(2)

    expect((await member.call("DELETE", `/api/recipes/reviews/${mine.json.id}`)).status).toBe(403)
    expect((await admin.call("DELETE", `/api/users/${memberUser.id}`)).status).toBe(204)
    const orphan = (await admin.call("GET", `/api/recipes/${id}/reviews`)).json.find((r: { id: string }) => r.id === theirs.json.id)
    expect(orphan).toMatchObject({ userId: null, authorName: null, rating: 5 })

    // Backups carry reviews with the reviewer's username; restoring matches it to the local account.
    const backup = (await admin.call("GET", "/api/data/export")).json
    const exported = backup.recipes.find((r: { title: string; reviews: Array<unknown> }) => r.title === "Crêpes" && r.reviews.length > 0)
    expect(exported.reviews).toEqual([
      expect.objectContaining({ username: "axel", rating: 4, comment: "", createdAt: mine.json.createdAt }),
      expect.objectContaining({ username: null, rating: 5, comment: "Parfait" })
    ])
    const before = new Set((await admin.call("GET", "/api/recipes")).json.map((r: { id: string }) => r.id))
    expect((await admin.call("POST", "/api/data/import", { ...backup, recipes: [exported] })).json).toEqual({ imported: 1 })
    const copy = (await admin.call("GET", "/api/recipes")).json.find((r: { id: string }) => !before.has(r.id))
    expect(copy.rating).toEqual({ average: 4.5, count: 2 })
    const restored = (await admin.call("GET", `/api/recipes/${copy.id}/reviews`)).json
    expect(restored.map((r: { authorName: string | null; createdAt: string }) => [r.authorName, r.createdAt])).toEqual(
      expect.arrayContaining([
        ["Axel", mine.json.createdAt],
        [null, theirs.json.createdAt]
      ])
    )

    expect((await admin.call("DELETE", `/api/recipes/reviews/${theirs.json.id}`)).status).toBe(204)
    expect(await rated()).toEqual({ average: 4, count: 1 })

    expect((await admin.call("DELETE", `/api/recipes/${id}`)).status).toBe(204)
    expect((await admin.call("GET", `/api/recipes/${id}/reviews`)).status).toBe(404)
    expect((await admin.call("DELETE", `/api/recipes/reviews/${mine.json.id}`)).status).toBe(404)
  })
})
