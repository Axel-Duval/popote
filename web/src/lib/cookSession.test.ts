import { describe, expect, it } from "vitest"
import { freshSession, loadCookSession, saveCookSession } from "./cookSession.ts"
import type { CookStorage } from "./cookSession.ts"

const recipe = {
  id: "r1",
  servings: 4,
  ingredients: [
    { quantity: 2, unit: "", name: "carrots", note: "" },
    { quantity: 1, unit: "l", name: "water", note: "" },
    { quantity: null, unit: "", name: "salt", note: "" }
  ],
  steps: [
    { id: "a", text: "Peel", photoVersion: null },
    { id: "b", text: "Cook", photoVersion: null }
  ]
}

const memory = (): CookStorage & { readonly data: Map<string, string> } => {
  const data = new Map<string, string>()
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) }
}

describe("cook session", () => {
  it("starts at the checklist with the recipe's servings when nothing was kept", () => {
    expect(loadCookSession(memory(), recipe)).toEqual(freshSession(recipe))
  })

  it("brings back the step, the servings and the ticks", () => {
    const storage = memory()
    saveCookSession(storage, recipe, { page: 1, servings: 6, checked: new Set([0, 2]) })
    expect(loadCookSession(storage, recipe)).toEqual({ page: 1, servings: 6, checked: new Set([0, 2]) })
  })

  it("starts over when the ingredients or the steps changed since", () => {
    const storage = memory()
    saveCookSession(storage, recipe, { page: 1, servings: 6, checked: new Set([0]) })
    const edited = { ...recipe, ingredients: [recipe.ingredients[1]!, ...recipe.ingredients.slice(2)] }
    expect(loadCookSession(storage, edited)).toEqual(freshSession(edited))
    const reordered = { ...recipe, steps: [...recipe.steps].reverse() }
    expect(loadCookSession(storage, reordered)).toEqual(freshSession(reordered))
  })

  it("does not restore the end screen", () => {
    const storage = memory()
    saveCookSession(storage, recipe, { page: recipe.steps.length, servings: 4, checked: new Set([1]) })
    expect(loadCookSession(storage, recipe)).toEqual({ page: -1, servings: 4, checked: new Set([1]) })
  })

  it("ignores values that cannot be right", () => {
    const storage = memory()
    saveCookSession(storage, recipe, { page: 1, servings: 4, checked: new Set([0]) })
    const stored = JSON.parse(storage.data.get("cook:r1")!)
    storage.data.set("cook:r1", JSON.stringify({ ...stored, page: 99, servings: -3, checked: [0, 7, "x", 2.5] }))
    expect(loadCookSession(storage, recipe)).toEqual({ page: -1, servings: 4, checked: new Set([0]) })
  })

  it("survives corrupt, old-format and unavailable storage", () => {
    const storage = memory()
    storage.data.set("cook:r1", "{not json")
    expect(loadCookSession(storage, recipe)).toEqual(freshSession(recipe))
    storage.data.set("cook:r1", JSON.stringify([0, 1]))
    expect(loadCookSession(storage, recipe)).toEqual(freshSession(recipe))
    const refusing: CookStorage = {
      getItem: () => {
        throw new Error("blocked")
      },
      setItem: () => {
        throw new Error("full")
      }
    }
    expect(loadCookSession(refusing, recipe)).toEqual(freshSession(recipe))
    expect(() => saveCookSession(refusing, recipe, freshSession(recipe))).not.toThrow()
    expect(loadCookSession(null, recipe)).toEqual(freshSession(recipe))
  })
})
