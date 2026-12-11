import { Layer, Redacted } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { makeAppLayer } from "./App.ts"
import type { AppOptions } from "./App.ts"
import { Client } from "./test-client.ts"

interface Call {
  readonly url: string
  readonly key: string | null
  readonly body: any
}

const calls: Array<Call> = []
let reply: () => Response = () => new Response("{}", { status: 500 })

const gemini = (payload: unknown) =>
  new Response(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(payload) }] } }] }), {
    status: 200,
    headers: { "content-type": "application/json" }
  })

const fakeFetch: typeof globalThis.fetch = async (input, init) => {
  const request = new Request(input as string, init)
  calls.push({ url: request.url, key: request.headers.get("x-goog-api-key"), body: JSON.parse(await request.text()) })
  return reply()
}

const GEMINI = { provider: "gemini", model: "test-model", apiKey: Redacted.make("AIza-test-key-123") } as const

const makeWebHandler = (options: Partial<AppOptions>) =>
  HttpRouter.toWebHandler(
    makeAppLayer({ databaseFile: ":memory:", secureCookies: false, fetch: fakeFetch, ...options }).pipe(
      Layer.provide(HttpServer.layerServices)
    )
  )

let handler: (request: Request) => Promise<Response>
let dispose: () => Promise<void>
const admin = () => new Client(handler)

beforeAll(() => {
  const web = makeWebHandler({ ai: GEMINI })
  handler = (request) => web.handler(request)
  dispose = web.dispose
})

afterAll(() => dispose())

describe("AI without settings", () => {
  it("keeps the AI disabled", async () => {
    const web = makeWebHandler({ ai: undefined })
    try {
      const owner = new Client((request) => web.handler(request))
      await owner.call("POST", "/api/auth/setup", { username: "axel", displayName: "Axel", password: "password123" })
      expect((await owner.call("GET", "/api/ai/status")).json).toEqual({ configured: false })
      const refused = await owner.call("POST", "/api/ai/improve-step", { locale: "fr", text: "Melanger", mode: "correct" })
      expect(refused.status).toBe(503)
      expect(refused.json).toMatchObject({ code: "aiNotConfigured", message: expect.stringMatching(/AI_API_KEY/) })
      expect(calls).toHaveLength(0)
      expect((await owner.call("PUT", "/api/ai/key", { apiKey: "AIza-test-key-123" })).status).toBe(404)
    } finally {
      await web.dispose()
    }
  })
})

describe("gemini integration", () => {
  let owner: Client
  let member: Client

  it("is available when the key comes from the environment", async () => {
    owner = admin()
    await owner.call("POST", "/api/auth/setup", { username: "axel", displayName: "Axel", password: "password123" })
    await owner.call("POST", "/api/users", { username: "camille", displayName: "Camille", password: "secret-pass-1", role: "member" })
    member = admin()
    await member.call("POST", "/api/auth/login", { username: "camille", password: "secret-pass-1" })

    expect((await owner.call("GET", "/api/ai/status")).json).toEqual({ configured: true })
    expect((await member.call("GET", "/api/ai/status")).json).toEqual({ configured: true })
    expect((await new Client(handler).call("GET", "/api/ai/status")).status).toBe(401)
  })

  it("corrects a step and sends the key only server-side", async () => {
    reply = () => gemini({ text: "Mélanger la farine" })
    const result = await member.call("POST", "/api/ai/improve-step", {
      locale: "fr",
      text: "melanger la farine",
      mode: "correct",
      ingredients: ["farine de blé"]
    })
    expect(result.json).toEqual({ text: "Mélanger la farine." })
    expect(JSON.stringify(calls.at(-1)!.body.contents)).toContain("farine de blé")
    const call = calls.at(-1)!
    expect(call.url).toBe("https://generativelanguage.googleapis.com/v1beta/models/test-model:generateContent")
    expect(call.key).toBe("AIza-test-key-123")
    expect(call.body.generationConfig.responseMimeType).toBe("application/json")
    expect(JSON.stringify(call.body)).toContain("melanger la farine")
    expect(JSON.stringify(result.json)).not.toContain("AIza")
  })

  it("writes in the interface language of the person asking, whatever the language of the content", async () => {
    reply = () => gemini({ text: "Mix the flour" })
    await member.call("POST", "/api/ai/improve-step", { locale: "en", text: "melanger la farine", mode: "rewrite" })
    const system = (call: Call) => call.body.systemInstruction.parts[0].text as string
    expect(system(calls.at(-1)!)).toContain("in English, translating the content you are given")
    expect(JSON.stringify(calls.at(-1)!.body.contents)).not.toContain('"locale"')

    reply = () => gemini({ description: "Des crêpes légères." })
    await member.call("POST", "/api/ai/describe", { locale: "fr", title: "Pancakes", ingredients: ["flour"], steps: [] })
    expect(system(calls.at(-1)!)).toContain("in French, translating the content you are given")
  })

  it("rewrites ingredients and steps while keeping quantities out of the model", async () => {
    reply = () => gemini({ ingredients: [{ name: "Farine de Blé.", note: "Tamisée." }], steps: ["Mélanger", "Cuire…"] })
    const ok = await member.call("POST", "/api/ai/improve-recipe", {
      locale: "fr",
      mode: "rewrite",
      ingredients: [{ name: "farine", note: "" }],
      steps: ["melanger", "cuire"]
    })
    expect(ok.json).toEqual({ ingredients: [{ name: "farine de blé", note: "tamisée" }], steps: ["Mélanger.", "Cuire…"] })

    reply = () => gemini({ ingredients: [], steps: ["Mélanger."] })
    const mismatch = await member.call("POST", "/api/ai/improve-recipe", {
      locale: "fr",
      mode: "correct",
      ingredients: [{ name: "farine", note: "" }],
      steps: ["melanger", "cuire"]
    })
    expect(mismatch.status).toBe(502)
  })

  it("describes a recipe and suggests normalized tags and seasons", async () => {
    reply = () => gemini({ description: "Des crêpes légères." })
    const described = await member.call("POST", "/api/ai/describe", {
      locale: "fr",
      title: "Crêpes",
      ingredients: ["farine"],
      steps: ["Cuire"]
    })
    expect(described.json).toEqual({ description: "Des crêpes légères." })

    reply = () => gemini({ tags: ["Dessert", "dessert", " Rapide "], seasons: ["winter", "winter"] })
    const suggested = await member.call("POST", "/api/ai/suggest", {
      locale: "fr",
      title: "Crêpes",
      description: "",
      ingredients: ["farine"],
      steps: []
    })
    expect(suggested.json).toEqual({ tags: ["dessert", "rapide"], seasons: ["winter"] })
  })

  it("picks tags among the household's and writes new ones the same way", async () => {
    const recipe = (title: string, tags: Array<string>) => ({
      title,
      description: "",
      servings: 4,
      prepMinutes: null,
      cookMinutes: null,
      ingredients: [],
      steps: [],
      tags,
      seasons: [],
      notes: "",
      nutrition: null
    })
    await member.call("POST", "/api/recipes", recipe("Tarte", ["végétarien", "dessert"]))
    await member.call("POST", "/api/recipes", recipe("Flan", ["dessert"]))

    reply = () => gemini({ tags: ["Desserts", "Vegetariens", "Goûter"], seasons: [] })
    const suggested = await member.call("POST", "/api/ai/suggest", {
      locale: "fr",
      title: "Crêpes",
      description: "",
      ingredients: [],
      steps: []
    })
    expect(suggested.json.tags).toEqual(["dessert", "végétarien", "goûter"])
    const [instruction, data] = calls.at(-1)!.body.contents[0].parts
    expect(instruction.text).toMatch(/knownTags/)
    expect(JSON.parse(data.text.replace(/^[^\n]*\n/, "")).knownTags).toEqual(["dessert", "végétarien"])

    reply = () =>
      gemini({
        title: "Crêpes",
        description: "",
        servings: 4,
        prepMinutes: null,
        cookMinutes: null,
        ingredients: [],
        steps: ["Cuire."],
        tags: ["DESSERT"],
        seasons: [],
        nutrition: null
      })
    const imported = await member.call("POST", "/api/ai/import-recipe", { locale: "fr", text: "Crêpes", image: null })
    expect(imported.json.tags).toEqual(["dessert"])
    expect(calls.at(-1)!.body.contents[0].parts[1].text).toBe('knownTags (JSON): ["dessert","végétarien"]')
  })

  it("imports a recipe from text and a photo and sanitizes the answer", async () => {
    reply = () =>
      gemini({
        title: " Gratin ",
        description: "Bon.",
        servings: 0,
        prepMinutes: -5,
        cookMinutes: 40.4,
        ingredients: [
          { quantity: 500, unit: "g", name: "Pommes de terre.", note: "" },
          { quantity: -1, unit: "", name: "sel", note: "" },
          { quantity: null, unit: "", name: "  ", note: "" }
        ],
        steps: ["Éplucher", "  ", "Cuire."],
        tags: ["Plat"],
        seasons: ["winter"],
        nutrition: { kcal: null, proteinG: null, carbsG: null, fatG: null }
      })
    const imported = await member.call("POST", "/api/ai/import-recipe", {
      locale: "fr",
      text: "Gratin: 500g de pommes de terre",
      image: "QUJD"
    })
    expect(imported.status).toBe(200)
    expect(imported.json).toMatchObject({
      title: "Gratin",
      servings: 4,
      prepMinutes: null,
      cookMinutes: 40,
      steps: ["Éplucher.", "Cuire."],
      tags: ["plat"],
      seasons: ["winter"],
      nutrition: null
    })
    expect(imported.json.ingredients).toEqual([
      { quantity: 500, unit: "g", name: "pommes de terre", note: "" },
      { quantity: null, unit: "", name: "sel", note: "" }
    ])
    const parts = calls.at(-1)!.body.contents[0].parts
    expect(parts.some((part: any) => part.inline_data?.mime_type === "image/jpeg")).toBe(true)

    reply = () =>
      gemini({
        title: "Quiche",
        description: "",
        servings: 6,
        prepMinutes: null,
        cookMinutes: null,
        ingredients: [],
        steps: ["Cuire."],
        tags: [],
        seasons: [],
        nutrition: null
      })
    const pdf = Buffer.from("%PDF-1.4 fake").toString("base64")
    const fromPdf = await member.call("POST", "/api/ai/import-recipe", { locale: "fr", text: null, image: null, pdf })
    expect(fromPdf.json.title).toBe("Quiche")
    expect(calls.at(-1)!.body.contents[0].parts.some((part: any) => part.inline_data?.mime_type === "application/pdf")).toBe(true)

    const before = calls.length
    const notPdf = await member.call("POST", "/api/ai/import-recipe", {
      locale: "fr",
      text: null,
      image: null,
      pdf: Buffer.from("hello").toString("base64")
    })
    expect(notPdf.status).toBe(502)
    expect(notPdf.json).toMatchObject({ code: "notAPdf", message: expect.stringMatching(/PDF/) })
    expect(calls).toHaveLength(before)

    expect((await member.call("POST", "/api/ai/import-recipe", { locale: "fr", text: null, image: null })).status).toBe(502)
  })

  it("reports Gemini failures without leaking details", async () => {
    reply = () => new Response(JSON.stringify({ error: { message: "API key not valid" } }), { status: 400 })
    const rejected = await member.call("POST", "/api/ai/describe", { locale: "fr", title: "Crêpes", ingredients: [], steps: [] })
    expect(rejected.status).toBe(502)
    expect(rejected.json).toMatchObject({ code: "aiRejected", detail: "API key not valid" })
    expect(rejected.json.message).toContain("API key not valid")
    expect(JSON.stringify(rejected.json)).not.toContain("AIza")

    reply = () => new Response("{}", { status: 429 })
    expect((await member.call("POST", "/api/ai/describe", { locale: "fr", title: "Crêpes", ingredients: [], steps: [] })).json.code).toBe(
      "aiQuota"
    )

    reply = () => new Response(JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } }), { status: 200 })
    expect((await member.call("POST", "/api/ai/describe", { locale: "fr", title: "Crêpes", ingredients: [], steps: [] })).status).toBe(502)

    reply = () => gemini({ unexpected: true })
    expect((await member.call("POST", "/api/ai/describe", { locale: "fr", title: "Crêpes", ingredients: [], steps: [] })).status).toBe(502)
  })

  it("lets the AI pick each ingredient's Ciqual food among local candidates only", async () => {
    let sent: Array<{ index: number; ingredient: string; candidates: Array<{ code: number; name: string }> }> = []
    reply = () => {
      sent = JSON.parse(calls.at(-1)!.body.contents[0].parts[1].text.replace(/^[^\n]*\n/, ""))
      const cooked = sent[0]!.candidates.find((food) => food.name === "Poireau, cuit")!
      // Second answer invents a code, third declines: the invented one falls back to the local suggestion.
      return gemini({
        matches: [
          { index: 0, code: cooked.code },
          { index: 1, code: 1 },
          { index: 2, code: null }
        ]
      })
    }
    const result = await member.call("POST", "/api/foods/match", { names: ["poireaux cuits", "œufs", "farce maison"] })
    expect(sent.map((item) => item.ingredient)).toEqual(["poireaux cuits", "œufs", "farce maison"])
    expect(sent[1]!.candidates.length).toBeGreaterThan(1)
    expect(result.json.foods.map((food: { name: string } | null) => food?.name ?? null)).toEqual(["Poireau, cuit", "Oeuf cru", null])

    reply = () => new Response("{}", { status: 500 })
    const fallback = await member.call("POST", "/api/foods/match", { names: ["œufs"] })
    expect(fallback.status).toBe(200)
    expect(fallback.json.foods[0].name).toBe("Oeuf cru")
  })

  it("records the tokens of each answer and reports them to admins only", async () => {
    const answer = (payload: unknown, usageMetadata: object) =>
      new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }], usageMetadata }), {
        status: 200,
        headers: { "content-type": "application/json" }
      })
    const before = (await owner.call("GET", "/api/ai/usage")).json
    expect(before.total).toEqual({ calls: 0, inputTokens: 0, outputTokens: 0 })

    reply = () => answer({ description: "Des crêpes." }, { promptTokenCount: 120, candidatesTokenCount: 30, thoughtsTokenCount: 50 })
    await member.call("POST", "/api/ai/describe", { locale: "fr", title: "Crêpes", ingredients: [], steps: [] })
    // An unusable answer (not matching the schema) is rejected before its tokens are known, so it is not recorded.
    reply = () => answer({ unexpected: true }, { promptTokenCount: 200, candidatesTokenCount: 10 })
    expect((await owner.call("POST", "/api/ai/describe", { locale: "fr", title: "Crêpes", ingredients: [], steps: [] })).status).toBe(502)
    reply = () => answer({ text: "Mélanger." }, { promptTokenCount: 40, candidatesTokenCount: 5 })
    await member.call("POST", "/api/ai/improve-step", { locale: "fr", text: "melanger", mode: "correct" })

    expect((await member.call("GET", "/api/ai/usage")).status).toBe(403)
    const report = (await owner.call("GET", "/api/ai/usage")).json
    expect(report.lastDay).toEqual({ calls: 2, inputTokens: 160, outputTokens: 85 })
    expect(report.total).toEqual(report.lastMonth)
    expect(report.days).toEqual([{ date: new Date().toISOString().slice(0, 10), calls: 2, inputTokens: 160, outputTokens: 85 }])
    expect(report.byFeature).toEqual([
      { feature: "describe", calls: 1, inputTokens: 120, outputTokens: 80 },
      { feature: "improveStep", calls: 1, inputTokens: 40, outputTokens: 5 }
    ])
    expect(report.byUser).toEqual([{ displayName: "Camille", calls: 2, inputTokens: 160, outputTokens: 85 }])
  })
})
