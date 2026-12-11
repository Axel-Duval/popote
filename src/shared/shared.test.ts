import { describe, expect, it } from "vitest"
import { formatQuantity, parseQuantity, quantityToInput, scale } from "./quantity.ts"
import { currentSeason, isInSeasonNow, matchesSeason } from "./seasons.ts"
import { alignTags, allTags, ingredientsInStep, matchesDuration, matchesTags, matchesText, normalize, tagUsage } from "./search.ts"
import { toMarkdown } from "./markdown.ts"
import { ingredientText, sentence } from "./text.ts"
import { estimateNutrition, ingredientGrams } from "./nutrition.ts"

const recipe = (title: string, ingredients: ReadonlyArray<string>, tags: ReadonlyArray<string> = []) => ({
  title,
  description: "",
  tags,
  ingredients: ingredients.map((name) => ({ name }))
})

describe("search", () => {
  it("normalizes accents, case and apostrophes", () => {
    expect(normalize("  Crème  BRÛLÉE d’été ")).toBe("creme brulee d ete")
  })

  it("matches text across title, tags and ingredients ignoring accents", () => {
    const tarte = recipe("Tarte aux pommes", ["pâte brisée", "pommes"], ["Dessert"])
    expect(matchesText(tarte, "PATE")).toBe(true)
    expect(matchesText(tarte, "tarte dessert")).toBe(true)
    expect(matchesText(tarte, "chocolat")).toBe(false)
    expect(matchesText(tarte, "   ")).toBe(true)
  })

  it("requires every selected tag", () => {
    const tarte = recipe("Tarte", [], ["dessert", "rapide"])
    expect(matchesTags(tarte, ["Dessert"])).toBe(true)
    expect(matchesTags(tarte, ["dessert", "vegan"])).toBe(false)
    expect(matchesTags(tarte, [])).toBe(true)
  })

  it("lists distinct tags", () => {
    expect(allTags([recipe("a", [], ["Dessert", "rapide"]), recipe("b", [], ["dessert", "été"])])).toEqual(["Dessert", "été", "rapide"])
  })

  it("orders the household tags by use, under their most frequent spelling", () => {
    expect(tagUsage([["dessert", "Rapide"], ["Desserts", "été"], ["rapide"], ["été", "rapide"]])).toEqual(["rapide", "dessert", "été"])
    expect(tagUsage([])).toEqual([])
  })

  it("writes generated tags as the household does and merges their variants", () => {
    expect(
      alignTags(
        ["Desserts", "végétariens", "vegetarien", "œufs", "plats principaux", "poireau", "nouveau", " "],
        ["dessert", "végétarien", "oeuf", "plat principal", "poireaux"]
      )
    ).toEqual(["dessert", "végétarien", "oeuf", "plat principal", "poireaux", "nouveau"])
  })

  it("finds the ingredients a step mentions despite plurals, ligatures and apostrophes", () => {
    const ingredients = ["poireaux", "œufs", "huile d'olive", "crème fraîche", "persil frais", "sel"].map((name) => ({ name }))
    expect(ingredientsInStep(ingredients, "Émincer le poireau et le faire revenir dans l’huile.")).toEqual([0, 2])
    expect(ingredientsInStep(ingredients, "Battre l'oeuf avec la crème, saler.")).toEqual([1, 3])
    expect(ingredientsInStep(ingredients, "Ajouter le sel et servir frais.")).toEqual([5])
    expect(ingredientsInStep(ingredients, "Enfourner 30 minutes.")).toEqual([])
  })

  it("filters by total time and leaves untimed recipes out", () => {
    expect(matchesDuration({ prepMinutes: 10, cookMinutes: 20 }, 30)).toBe(true)
    expect(matchesDuration({ prepMinutes: 10, cookMinutes: 21 }, 30)).toBe(false)
    expect(matchesDuration({ prepMinutes: null, cookMinutes: 45 }, 60)).toBe(true)
    expect(matchesDuration({ prepMinutes: null, cookMinutes: null }, 120)).toBe(false)
    expect(matchesDuration({ prepMinutes: null, cookMinutes: null }, null)).toBe(true)
  })
})

describe("quantity", () => {
  it("formats common fractions and decimals in French", () => {
    expect(formatQuantity(0.5)).toBe("½")
    expect(formatQuantity(1.5)).toBe("1 ½")
    expect(formatQuantity(0.333)).toBe("⅓")
    expect(formatQuantity(2)).toBe("2")
    expect(formatQuantity(1.9999)).toBe("2")
    expect(formatQuantity(1.42)).toBe("1,42")
    expect(formatQuantity(1250)).toBe(new Intl.NumberFormat("fr-FR").format(1250))
    expect(formatQuantity(0)).toBe("")
  })

  it("parses user input", () => {
    expect(parseQuantity("")).toBeNull()
    expect(parseQuantity("1,5")).toBe(1.5)
    expect(parseQuantity("1/2")).toBe(0.5)
    expect(parseQuantity("1 1/2")).toBe(1.5)
    expect(parseQuantity("abc")).toBeNaN()
    expect(parseQuantity("-3")).toBeNaN()
  })

  it("round-trips through the form representation", () => {
    expect(quantityToInput(1.5)).toBe("1,5")
    expect(quantityToInput(null)).toBe("")
  })

  it("scales quantities", () => {
    expect(scale(250, 4, 6)).toBe(375)
    expect(scale(null, 4, 6)).toBeNull()
  })
})

describe("markdown", () => {
  const base = {
    title: "Crêpes",
    description: "Simples.",
    servings: 4,
    prepMinutes: 10,
    cookMinutes: 90,
    ingredients: [
      { quantity: 250, unit: "g", name: "farine", note: "" },
      { quantity: 0.5, unit: "l", name: "lait", note: "entier" }
    ],
    steps: [{ text: "Mélanger." }, { text: "Cuire." }],
    tags: ["dessert", "très rapide"],
    seasons: ["summer", "autumn"] as const,
    notes: "Secret.",
    nutrition: { kcal: 320, proteinG: null, carbsG: 40, fatG: null }
  }

  it("renders a recipe scaled to the requested servings", () => {
    const text = toMarkdown(base, 8, "fr")
    expect(text).toContain("# Crêpes")
    expect(text).toContain("#dessert #très-rapide")
    expect(text).toContain("Préparation : 10 min - Cuisson : 1 h 30 - Pour 8 personnes")
    expect(text).toContain("Saisons : Été, Automne")
    expect(text).toContain("- 500 g farine")
    expect(text).toContain("- 1 l lait (entier)")
    expect(text).toContain("1. Mélanger.")
    expect(text).toContain("320 kcal, 40 g de glucides")
    expect(text).toContain("## Notes")
  })

  it("renders the labels in the requested language", () => {
    const text = toMarkdown(base, 1, "en")
    expect(text).toContain("Prep: 10 min - Cook: 1 h 30 - Serves 1")
    expect(text).toContain("Seasons: Summer, Autumn")
    expect(text).toContain("## Ingredients")
    expect(text).toContain("## Method")
  })
})

describe("seasons", () => {
  it("maps months to meteorological seasons", () => {
    expect(currentSeason(new Date(2026, 0, 15))).toBe("winter")
    expect(currentSeason(new Date(2026, 2, 1))).toBe("spring")
    expect(currentSeason(new Date(2026, 7, 31))).toBe("summer")
    expect(currentSeason(new Date(2026, 10, 30))).toBe("autumn")
    expect(currentSeason(new Date(2026, 11, 1))).toBe("winter")
  })

  it("treats recipes without seasons as available all year", () => {
    expect(matchesSeason({ seasons: [] }, "winter")).toBe(true)
    expect(matchesSeason({ seasons: ["summer"] }, "winter")).toBe(false)
    expect(matchesSeason({ seasons: ["summer", "winter"] }, "winter")).toBe(true)
    expect(matchesSeason({ seasons: ["summer"] }, null)).toBe(true)
  })

  it("only highlights recipes explicitly tagged for the current season", () => {
    const july = new Date(2026, 6, 1)
    expect(isInSeasonNow({ seasons: [] }, july)).toBe(false)
    expect(isInSeasonNow({ seasons: ["summer"] }, july)).toBe(true)
  })
})

describe("text conventions", () => {
  it("lowercases ingredients and strips final punctuation", () => {
    expect(ingredientText("  Pommes de Terre. ")).toBe("pommes de terre")
    expect(ingredientText("Crème fraîche,")).toBe("crème fraîche")
    expect(ingredientText("Œufs !")).toBe("œufs")
    expect(ingredientText("émincé (finement)")).toBe("émincé (finement)")
  })

  it("always ends a step with punctuation", () => {
    expect(sentence("Mélanger la farine")).toBe("Mélanger la farine.")
    expect(sentence("Mélanger la farine,")).toBe("Mélanger la farine.")
    expect(sentence("Cuire 10 min !")).toBe("Cuire 10 min !")
    expect(sentence("Servir…")).toBe("Servir…")
    expect(sentence("Ajouter le « sel. »")).toBe("Ajouter le « sel. »")
    expect(sentence("  ")).toBe("")
  })
})

describe("nutrition", () => {
  const line = (quantity: number | null, unit: string, name: string, grams?: number | null) => ({ quantity, unit, name, grams })

  it("converts quantities to grams from units, pieces or an entered weight", () => {
    expect(ingredientGrams(line(1.5, "kg", "farine"))).toBe(1500)
    expect(ingredientGrams(line(20, "cl", "lait"))).toBe(200)
    expect(ingredientGrams(line(2, "c. à soupe", "huile d'olive"))).toBe(30)
    expect(ingredientGrams(line(3, "", "œufs"))).toBe(150)
    expect(ingredientGrams(line(2, "", "jaunes d'oeufs"))).toBe(36)
    expect(ingredientGrams(line(2, "gousses", "ail"))).toBe(10)
    expect(ingredientGrams(line(4, "", "pommes de terre"))).toBe(600)
    expect(ingredientGrams(line(1, "boîte", "tomates pelées"))).toBeNull()
    expect(ingredientGrams(line(1, "boîte", "tomates pelées", 400))).toBe(400)
    expect(ingredientGrams(line(null, "", "sel"))).toBeNull()
  })

  it("sums Ciqual values per serving and reports what was left out", () => {
    const flour = { kcal: 350, proteinG: 10, carbsG: 74, fatG: 1 }
    const leek = { kcal: null, proteinG: 0.8, carbsG: null, fatG: 0 }
    const estimate = estimateNutrition(
      [
        { ingredient: line(200, "g", "farine"), food: flour },
        { ingredient: line(1, "", "poireau"), food: leek },
        { ingredient: line(1, "boîte", "tomates"), food: flour },
        { ingredient: line(null, "", "persil"), food: null }
      ],
      4
    )
    expect(estimate.perServing).toEqual({ kcal: 175, proteinG: 5.3, carbsG: 37, fatG: 0.5 })
    expect(estimate.counted).toBe(2)
    expect(estimate.skipped).toEqual([
      { index: 2, reason: "weight" },
      { index: 3, reason: "food" }
    ])
    expect(estimate.partial).toEqual([1])
  })
})
