import type { Food } from "@shared/foods.ts"
import { describe, expect, it } from "vitest"
import { estimateDraftNutrition, linkFoods, syncNutrition } from "./editorNutrition.ts"
import type { NutritionPorts } from "./editorNutrition.ts"
import { editDraft, emptyIngredient, initialEditor } from "./editorState.ts"

// In-memory stand-in for the foods API. Answers are set per test; every request is logged in `calls` and `requests`.
const fakePorts = () => {
  const calls: Array<string> = []
  const requests: Array<unknown> = []
  const answers = { match: [] as Array<Food | null>, lookup: [] as Array<Food> }
  const ports = {
    foods: {
      match: ({ payload }: { payload: unknown }) => {
        calls.push("match")
        requests.push(payload)
        return Promise.resolve({ foods: answers.match })
      },
      lookup: ({ payload }: { payload: unknown }) => {
        calls.push("lookup")
        requests.push(payload)
        return Promise.resolve(answers.lookup)
      }
    }
  } as unknown as NutritionPorts
  return { ports, calls, requests, answers }
}

describe("nutrition", () => {
  const egg = { code: 22000, name: "Oeuf cru", kcal: 140, proteinG: 12.8, carbsG: 0.06, fatG: 9.83 } as Food
  const milk = { code: 19000, name: "Lait", kcal: 46, proteinG: 3.2, carbsG: 4.8, fatG: 1.5 } as Food
  const start = () =>
    editDraft((draft) => ({
      ...draft,
      servings: "2",
      ingredients: [
        { ...emptyIngredient(), quantity: "4", name: "oeufs", foodCode: 22000 },
        { ...emptyIngredient(), quantity: "1", unit: "boîte", name: "tomates", foodCode: null, grams: "400" },
        { ...emptyIngredient(), quantity: "1,", name: "lait" }
      ]
    }))(initialEditor(undefined)).draft

  it("estimates per serving from the linked foods and writes it to the fields", () => {
    const draft = start()
    const { estimate, rows } = estimateDraftNutrition(draft, new Map([[22000, egg]]))
    expect(rows).toHaveLength(3)
    expect(estimate.perServing).toEqual({ kcal: 140, proteinG: 12.8, carbsG: 0.1, fatG: 9.8 })
    expect(estimate.skipped).toEqual([
      { index: 1, reason: "food" },
      { index: 2, reason: "food" }
    ])
    const synced = syncNutrition(draft, new Map([[22000, egg]]))
    expect(synced).toMatchObject({ kcal: "140", proteinG: "12,8", fatG: "9,8" })
    expect(syncNutrition(synced, new Map([[22000, egg]]))).toBe(synced)
  })

  it("matches the ingredients without a food, then fetches the foods the estimate lacks", async () => {
    const api = fakePorts()
    api.answers.match = [milk]
    api.answers.lookup = [egg]
    const draft = start()
    const linking = await linkFoods(api.ports, draft, new Map())
    expect(api.requests).toEqual([{ names: ["lait"] }, { codes: [22000, 19000] }])
    expect(linking.error).toBeNull()
    expect(linking.foods).toEqual([milk, egg])
    expect(linking.link(draft).ingredients.map((i) => i.foodCode)).toEqual([22000, null, 19000])
  })

  it("records that no food was found, and skips foods already known", async () => {
    const api = fakePorts()
    api.answers.match = [null]
    const draft = start()
    const linking = await linkFoods(api.ports, draft, new Map([[22000, egg]]))
    expect(api.calls).toEqual(["match"])
    expect(linking.link(draft).ingredients.map((i) => i.foodCode)).toEqual([22000, null, null])
  })

  it("keeps the matches when the food lookup fails", async () => {
    const api = fakePorts()
    api.answers.match = [milk]
    const draft = start()
    const failingLookup: NutritionPorts = {
      foods: { ...api.ports.foods, lookup: () => Promise.reject(new Error("Foods unavailable")) }
    }
    const linking = await linkFoods(failingLookup, draft, new Map())
    expect(linking.error).toBe("Foods unavailable")
    expect(linking.foods).toEqual([milk])
    expect(linking.link(draft).ingredients[2]!.foodCode).toBe(19000)
  })
})
