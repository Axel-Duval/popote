import { describe, expect, it } from "vitest"
import { mergeRecipes, normalizeRecipe } from "./importedRecipe.ts"
import type { NormalizeOptions, RawRecipe } from "./importedRecipe.ts"

const open: NormalizeOptions = { knownTags: [], newTags: "allow" }
const normalize = (raw: RawRecipe, options = open) => normalizeRecipe(raw, options)!

describe("imported recipe normalisation", () => {
  it("has no recipe without a title", () => {
    expect(normalizeRecipe({ title: "  " }, open)).toBeNull()
    expect(normalizeRecipe({}, open)).toBeNull()
  })

  it("fills a sparse page-shaped recipe with defaults", () => {
    const recipe = normalize({
      title: " Tarte ",
      servings: null,
      steps: ["Étaler la pâte", "2."],
      ingredients: [{ name: "Pâte", quantity: 1 }]
    })
    expect(recipe).toMatchObject({
      title: "Tarte",
      description: "",
      servings: 4,
      prepMinutes: null,
      cookMinutes: null,
      steps: ["Étaler la pâte.", "2."],
      tags: [],
      seasons: [],
      nutrition: null
    })
    expect(recipe.ingredients).toEqual([{ quantity: 1, unit: "", name: "pâte", note: "" }])
  })

  it("bounds figures and lengths", () => {
    expect(normalize({ title: "x".repeat(300), description: "d".repeat(3000) })).toMatchObject({
      title: "x".repeat(200),
      description: "d".repeat(2000)
    })
    expect(normalize({ title: "A", servings: 5000 }).servings).toBe(1000)
    expect(normalize({ title: "A", servings: 2.6 }).servings).toBe(3)
    expect(normalize({ title: "A", servings: 0 }).servings).toBe(4)
    expect(normalize({ title: "A", servings: Number.NaN }).servings).toBe(4)
    expect(normalize({ title: "A", prepMinutes: 12.5, cookMinutes: 999_999 })).toMatchObject({ prepMinutes: 13, cookMinutes: 100_000 })
    expect(normalize({ title: "A", prepMinutes: -1, cookMinutes: Number.POSITIVE_INFINITY })).toMatchObject({
      prepMinutes: null,
      cookMinutes: null
    })
    const many = Array.from({ length: 250 }, (_, index) => ({ name: `item ${index}` }))
    expect(normalize({ title: "A", ingredients: many, steps: many.map((item) => item.name) })).toMatchObject({
      ingredients: expect.toSatisfy((list: Array<unknown>) => list.length === 200),
      steps: expect.toSatisfy((list: Array<unknown>) => list.length === 200)
    })
  })

  it("writes ingredients and steps by the house rules and drops empty ones", () => {
    const recipe = normalize({
      title: "Gratin",
      ingredients: [
        { quantity: 500, unit: "g", name: "Pommes de terre.", note: "Épluchées," },
        { quantity: -1, unit: "", name: "sel", note: "" },
        { quantity: null, unit: "", name: "  ", note: "ignored" },
        { quantity: 2, unit: "", name: ".", note: "" },
        { name: "poivre", unit: "x".repeat(50) }
      ],
      steps: ["Éplucher", "  ", "Cuire !", ""]
    })
    expect(recipe.ingredients).toEqual([
      { quantity: 500, unit: "g", name: "pommes de terre", note: "épluchées" },
      { quantity: null, unit: "", name: "sel", note: "" },
      { quantity: null, unit: "x".repeat(30), name: "poivre", note: "" }
    ])
    expect(recipe.steps).toEqual(["Éplucher.", "Cuire !"])
  })

  it("collapses nutrition without any figure and drops invalid ones", () => {
    expect(normalize({ title: "A", nutrition: { kcal: null, proteinG: null, carbsG: null, fatG: null } }).nutrition).toBeNull()
    expect(normalize({ title: "A", nutrition: { kcal: -3, fatG: Number.NaN } }).nutrition).toBeNull()
    expect(normalize({ title: "A", nutrition: { kcal: 320, fatG: 12.5 } }).nutrition).toEqual({
      kcal: 320,
      proteinG: null,
      carbsG: null,
      fatG: 12.5
    })
  })

  it("keeps each season once", () => {
    expect(normalize({ title: "A", seasons: ["winter", "autumn", "winter"] }).seasons).toEqual(["winter", "autumn"])
  })

  it("writes tags like the household and merges variants", () => {
    const known = ["Plat principal", "Mijoté"]
    expect(
      normalize(
        { title: "A", tags: ["plats principaux", "Mijotés", "plat principal", "Rapide", " "] },
        { knownTags: known, newTags: "allow" }
      ).tags
    ).toEqual(["Plat principal", "Mijoté", "Rapide"])
    expect(normalize({ title: "A", tags: ["Dessert", "Rapide"] }).tags).toEqual(["dessert", "rapide"])
    expect(normalize({ title: "A", tags: Array.from({ length: 40 }, (_, index) => `tag ${index}`) }).tags).toHaveLength(30)
  })

  it("keeps only the household's tags when asked, unless it has none yet", () => {
    const raw = { title: "A", tags: ["plat principal", "française"] }
    expect(normalize(raw, { knownTags: ["Plat principal", "Mijoté"], newTags: "household" }).tags).toEqual(["Plat principal"])
    expect(normalize(raw, { knownTags: [], newTags: "household" }).tags).toEqual(["plat principal", "française"])
  })
})

describe("merging a page with its AI reading", () => {
  const plain = normalize({
    title: "Boeuf",
    description: "Site",
    servings: 4,
    prepMinutes: 15,
    cookMinutes: null,
    ingredients: [{ name: "boeuf" }],
    steps: ["Cuire."],
    nutrition: null
  })

  it("keeps the site's figures and the model's wording", () => {
    const tidied = normalize({
      title: "Bœuf",
      description: "",
      servings: 6,
      prepMinutes: 10,
      cookMinutes: 35,
      ingredients: [{ name: "bœuf" }],
      steps: ["Cuisez."],
      tags: ["mijoté"],
      seasons: ["winter"],
      nutrition: { kcal: 400 }
    })
    expect(mergeRecipes(plain, tidied)).toMatchObject({
      title: "Bœuf",
      description: "Site",
      servings: 4,
      prepMinutes: 15,
      cookMinutes: 35,
      ingredients: [{ name: "bœuf" }],
      steps: ["Cuisez."],
      tags: ["mijoté"],
      seasons: ["winter"],
      nutrition: { kcal: 400 }
    })
  })

  it("falls back on the page when the model returned nothing", () => {
    expect(mergeRecipes(plain, normalize({ title: "Bœuf" }))).toMatchObject({ ingredients: [{ name: "boeuf" }], steps: ["Cuire."] })
  })
})
