import { Layer, Redacted } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { AppOptions } from "./App.ts"
import { makeAppLayer } from "./App.ts"
import { extractRecipe, isoMinutes, pageText, parseIngredientLine } from "./RecipePage.ts"
import { Client } from "./test-client.ts"
import { FakeOidcProvider, signIn } from "./test-oidc.ts"

const provider = new FakeOidcProvider()

const ingredient = (line: string) => {
  const parsed = parseIngredientLine(line)
  return parsed === null ? null : { quantity: parsed.quantity, unit: parsed.unit, name: parsed.name, note: parsed.note }
}

describe("recipe pages", () => {
  it("splits published ingredient lines into quantity, unit, name and note", () => {
    expect(ingredient("800 g boeuf pour bourguignon")).toEqual({ quantity: 800, unit: "g", name: "boeuf pour bourguignon", note: "" })
    expect(ingredient("2 cuillère à soupe farine")).toEqual({ quantity: 2, unit: "c. à soupe", name: "farine", note: "" })
    expect(ingredient("250g de Farine (tamisée)")).toEqual({ quantity: 250, unit: "g", name: "Farine", note: "tamisée" })
    expect(ingredient("1 1/2 c.à.c. de sel")).toEqual({ quantity: 1.5, unit: "c. à café", name: "sel", note: "" })
    expect(ingredient("½ citron, pressé")).toEqual({ quantity: 0.5, unit: "", name: "citron", note: "pressé" })
    expect(ingredient("2 à 3 gousses d'ail")).toEqual({ quantity: 2, unit: "gousse", name: "ail", note: "" })
    expect(ingredient("1 gros oignon")).toEqual({ quantity: 1, unit: "", name: "gros oignon", note: "" })
    expect(ingredient("3 lardons")).toEqual({ quantity: 3, unit: "", name: "lardons", note: "" })
    expect(ingredient("1 unité citron jaune")).toEqual({ quantity: 1, unit: "", name: "citron jaune", note: "" })
    expect(ingredient("sel et poivre")).toEqual({ quantity: null, unit: "", name: "sel et poivre", note: "" })
    expect(ingredient("Pour la sauce :")).toBeNull()
  })

  it("reads ISO 8601 durations", () => {
    expect(isoMinutes("PT1H30M")).toBe(90)
    expect(isoMinutes("P0DT0H45M")).toBe(45)
    expect(isoMinutes("PT0M")).toBe(0)
    expect(isoMinutes("PT")).toBeNull()
    expect(isoMinutes("45 min")).toBeNull()
  })

  it("finds a schema.org Recipe in a JSON-LD graph", () => {
    const graph = {
      "@context": "https://schema.org",
      "@graph": [
        { "@type": "WebPage", name: "Accueil" },
        {
          "@type": ["Recipe", "NewsArticle"],
          name: "Tarte d&#x27;été",
          description: "<p>Une tarte &amp;amp; des fruits</p>",
          image: [{ "@type": "ImageObject", url: "/photos/tarte.jpg" }],
          recipeYield: ["6", "6 parts"],
          prepTime: "PT20M",
          totalTime: "PT1H",
          recipeIngredient: ["1 pâte brisée", "500 g d'abricots"],
          recipeInstructions: [
            { "@type": "HowToSection", name: "Pâte", itemListElement: [{ "@type": "HowToStep", text: "1. Étaler la pâte" }] },
            { "@type": "HowToStep", text: "Ajouter les fruits<br>Cuire 40 min" }
          ],
          recipeCategory: "Dessert",
          recipeCuisine: ["Française"],
          nutrition: { "@type": "NutritionInformation", calories: "320 kcal", fatContent: "12,5 g" }
        }
      ]
    }
    const html = `<html><head><script type="application/ld+json">${JSON.stringify(graph)}</script></head></html>`
    expect(extractRecipe(html, "https://site.example/tarte")).toEqual({
      title: "Tarte d'été",
      description: "Une tarte & des fruits",
      servings: 6,
      prepMinutes: 20,
      cookMinutes: 40,
      ingredientLines: ["1 pâte brisée", "500 g d'abricots"],
      steps: ["Étaler la pâte", "Ajouter les fruits Cuire 40 min"],
      tags: ["dessert", "française"],
      nutrition: { kcal: 320, proteinG: null, carbsG: null, fatG: 12.5 },
      imageUrl: "https://site.example/photos/tarte.jpg"
    })
    expect(extractRecipe("<html><p>Pas de recette</p></html>", "https://site.example/")).toBeNull()
  })

  it("keeps the visible text of a page for the AI", () => {
    const html =
      "<html><head><title>Gratin</title><style>p{}</style></head><body><nav>Menu</nav><h1>Gratin</h1><p>500 g de pommes&nbsp;de terre</p><script>track()</script></body></html>"
    expect(pageText(html, 1000)).toBe("Gratin\nGratin\n500 g de pommes de terre")
  })
})

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9])

const recipePage = (recipe: object) =>
  `<html><head><meta charset="utf-8"><script type="application/ld+json">${JSON.stringify(recipe)}</script></head><body></body></html>`

const BOURGUIGNON = {
  "@context": "http://schema.org/",
  "@type": "Recipe",
  name: "Boeuf bourguignon express au Cookeo",
  description: "Un délicieux boeuf bourguignon réalisé en moins d&#x27;une heure!",
  image: ["https://cuisine.example/bourguignon.jpg"],
  recipeYield: ["4", "4 personnes"],
  prepTime: "PT15M",
  cookTime: "PT35M",
  recipeIngredient: ["800 g boeuf pour bourguignon", "3  carotte", "sel et poivre"],
  recipeInstructions: [
    { "@type": "HowToStep", text: "Pelez et coupez." },
    { "@type": "HowToStep", text: "Cuire 35 minutes" }
  ],
  recipeCategory: ["Plat principal"],
  recipeCuisine: "Française"
}

const HOSTS: Record<string, string> = {
  "cuisine.example": "93.184.215.14",
  "texte.example": "93.184.215.15",
  "box.example": "192.168.1.1",
  "court.example": "93.184.215.16"
}

const requested: Array<string> = []
let geminiReply: unknown = null
let geminiBodies: Array<any> = []

const fakeFetch: typeof globalThis.fetch = async (input, init) => {
  const request = new Request(input as string, init)
  const url = new URL(request.url)
  requested.push(request.url)
  if (url.hostname === "generativelanguage.googleapis.com") {
    geminiBodies.push(JSON.parse(await request.text()))
    return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(geminiReply) }] } }] })
  }
  switch (request.url) {
    case "https://cuisine.example/bourguignon/":
      return new Response(recipePage(BOURGUIGNON), { headers: { "content-type": "text/html; charset=utf-8" } })
    case "https://cuisine.example/bourguignon.jpg":
      return new Response(JPEG, { headers: { "content-type": "image/jpeg" } })
    case "https://texte.example/gratin":
      return new Response("<html><body><h1>Gratin</h1><p>500 g de pommes de terre</p></body></html>", {
        headers: { "content-type": "text/html" }
      })
    case "https://court.example/r":
      return new Response(null, { status: 302, headers: { location: "https://box.example/admin" } })
    case "https://court.example/ok":
      return new Response(null, { status: 301, headers: { location: "https://cuisine.example/bourguignon/" } })
  }
  return new Response("not found", { status: 404 })
}

let handler: (request: Request) => Promise<Response>
let aiHandler: (request: Request) => Promise<Response>
let disposeAll: () => Promise<unknown>

const makeWeb = (ai: AppOptions["ai"]) =>
  HttpRouter.toWebHandler(
    makeAppLayer({
      databaseFile: ":memory:",
      oidc: provider.settings,
      fetch: fakeFetch,
      resolveHost: async (hostname) => (HOSTS[hostname] === undefined ? [] : [HOSTS[hostname]]),
      ai
    }).pipe(Layer.provide(HttpServer.layerServices))
  )

// Two apps: one without AI settings, one with them, since the AI provider only comes from the environment.
beforeAll(() => {
  const plain = makeWeb(undefined)
  const keyed = makeWeb({ provider: "gemini", model: "test-model", apiKey: Redacted.make("AIza-test-key-123") })
  handler = (request) => plain.handler(request)
  aiHandler = (request) => keyed.handler(request)
  disposeAll = () => Promise.all([plain.dispose(), keyed.dispose()])
})

afterAll(() => disposeAll())

describe("import from a link", () => {
  let cook: Client
  let withAi: Client

  it("reads a recipe page without AI, with its photo", async () => {
    cook = new Client(handler)
    await signIn(cook, provider, { sub: "sub-axel", preferred_username: "axel", name: "Axel" })
    expect(
      (await new Client(handler).call("POST", "/api/recipes/import-url", { locale: "fr", url: "https://cuisine.example/bourguignon/" }))
        .status
    ).toBe(401)

    const imported = await cook.call("POST", "/api/recipes/import-url", { locale: "fr", url: " https://court.example/ok " })
    expect(imported.status).toBe(200)
    expect(imported.json).toMatchObject({
      sourceUrl: "https://cuisine.example/bourguignon/",
      recipe: {
        title: "Boeuf bourguignon express au Cookeo",
        description: "Un délicieux boeuf bourguignon réalisé en moins d'une heure!",
        servings: 4,
        prepMinutes: 15,
        cookMinutes: 35,
        steps: ["Pelez et coupez.", "Cuire 35 minutes."],
        tags: ["plat principal", "française"],
        seasons: [],
        nutrition: null
      },
      photo: { contentType: "image/jpeg", base64: Buffer.from(JPEG).toString("base64") }
    })
    expect(imported.json.recipe.ingredients).toEqual([
      { quantity: 800, unit: "g", name: "boeuf pour bourguignon", note: "" },
      { quantity: 3, unit: "", name: "carotte", note: "" },
      { quantity: null, unit: "", name: "sel et poivre", note: "" }
    ])
    expect(geminiBodies).toHaveLength(0)
  })

  it("refuses private addresses, even behind a redirect", async () => {
    requested.length = 0
    const direct = await cook.call("POST", "/api/recipes/import-url", { locale: "fr", url: "http://box.example/" })
    expect(direct.status).toBe(422)
    expect(direct.json).toMatchObject({ code: "privateAddress", message: expect.stringMatching(/private address/) })
    expect((await cook.call("POST", "/api/recipes/import-url", { locale: "fr", url: "http://127.0.0.1:4242/api/recipes" })).status).toBe(
      422
    )
    expect((await cook.call("POST", "/api/recipes/import-url", { locale: "fr", url: "http://[::1]/" })).status).toBe(422)
    const redirected = await cook.call("POST", "/api/recipes/import-url", { locale: "fr", url: "https://court.example/r" })
    expect(redirected.status).toBe(422)
    expect(requested).toEqual(["https://court.example/r"])

    expect((await cook.call("POST", "/api/recipes/import-url", { locale: "fr", url: "file:///etc/passwd" })).status).toBe(422)
    expect((await cook.call("POST", "/api/recipes/import-url", { locale: "fr", url: "pas un lien" })).status).toBe(422)
  })

  it("keeps only the site's categories the household already uses, without AI", async () => {
    await cook.call("POST", "/api/recipes", {
      title: "Blanquette",
      description: "",
      servings: 4,
      prepMinutes: null,
      cookMinutes: null,
      ingredients: [],
      steps: [],
      tags: ["Plat principal", "Mijoté"],
      seasons: [],
      notes: "",
      nutrition: null
    })
    await cook.call("POST", "/api/recipes", {
      title: "Pot-au-feu",
      description: "",
      servings: 4,
      prepMinutes: null,
      cookMinutes: null,
      ingredients: [],
      steps: [],
      tags: ["Plat principal"],
      seasons: [],
      notes: "",
      nutrition: null
    })
    const imported = await cook.call("POST", "/api/recipes/import-url", { locale: "fr", url: "https://cuisine.example/bourguignon/" })
    expect(imported.json.recipe.tags).toEqual(["Plat principal"])
  })

  it("needs the AI for pages without structured recipe", async () => {
    const refused = await cook.call("POST", "/api/recipes/import-url", { locale: "fr", url: "https://texte.example/gratin" })
    expect(refused.status).toBe(422)
    expect(refused.json).toMatchObject({ code: "noStructuredData", message: expect.stringMatching(/AI_API_KEY/) })
  })

  it("imports pages without structured recipe through the AI", async () => {
    withAi = new Client(aiHandler)
    await signIn(withAi, provider, { sub: "sub-axel", preferred_username: "axel", name: "Axel" })
    for (const tags of [["Plat principal", "Mijoté"], ["Plat principal"]]) {
      await withAi.call("POST", "/api/recipes", {
        title: `Recipe ${tags.length}`,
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
    }
    geminiReply = {
      title: "Gratin",
      description: "",
      servings: 4,
      prepMinutes: null,
      cookMinutes: null,
      ingredients: [{ quantity: 500, unit: "g", name: "pommes de terre", note: "" }],
      steps: ["Cuire."],
      tags: [],
      seasons: ["winter"],
      nutrition: null
    }
    const imported = await withAi.call("POST", "/api/recipes/import-url", { locale: "en", url: "https://texte.example/gratin" })
    expect(imported.status).toBe(200)
    expect(imported.json).toMatchObject({ recipe: { title: "Gratin", seasons: ["winter"] }, photo: null })
    expect(JSON.stringify(geminiBodies.at(-1))).toContain("500 g de pommes de terre")
    // The page is French, but the recipe is written in the language of the person importing it.
    expect(geminiBodies.at(-1).systemInstruction.parts[0].text).toContain("in English")
  })

  it("lets the AI tidy a structured recipe but keeps the figures published by the site", async () => {
    geminiReply = {
      title: "Bœuf bourguignon express au Cookeo",
      description: "Un bourguignon en moins d'une heure.",
      servings: 6,
      prepMinutes: 10,
      cookMinutes: null,
      ingredients: [
        { quantity: 800, unit: "g", name: "bœuf à bourguignon", note: "" },
        { quantity: 3, unit: "", name: "carottes", note: "" }
      ],
      steps: ["Pelez et coupez les légumes.", "Cuisez 35 minutes."],
      tags: ["plats principaux", "mijotés"],
      seasons: ["winter", "autumn"],
      nutrition: null
    }
    const imported = await withAi.call("POST", "/api/recipes/import-url", { locale: "fr", url: "https://cuisine.example/bourguignon/" })
    expect(imported.json.recipe).toMatchObject({
      title: "Bœuf bourguignon express au Cookeo",
      servings: 4,
      prepMinutes: 15,
      cookMinutes: 35,
      steps: ["Pelez et coupez les légumes.", "Cuisez 35 minutes."],
      tags: ["Plat principal", "Mijoté"],
      seasons: ["winter", "autumn"]
    })
    const parts = geminiBodies.at(-1).contents[0].parts
    expect(parts[1].text).toBe('knownTags (JSON): ["Plat principal","Mijoté"]')
    const prompt = JSON.stringify(parts)
    expect(prompt).toContain("- 800 g boeuf pour bourguignon")
    expect(prompt).toContain("Cook time: 35 min")
    expect(prompt).toContain("Site categories: plat principal, française")

    geminiReply = { broken: true }
    const fallback = await withAi.call("POST", "/api/recipes/import-url", { locale: "fr", url: "https://cuisine.example/bourguignon/" })
    expect(fallback.status).toBe(200)
    expect(fallback.json.recipe.title).toBe("Boeuf bourguignon express au Cookeo")
  })
})
