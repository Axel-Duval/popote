// Where the cook stands in a recipe (step, servings, ingredients ticked), kept for the tab so a reload or an accidental
// navigation does not send them back to the start. Free of React and of the browser: the storage is passed in.
import type { Recipe } from "@shared/recipes.ts"

export interface CookSession {
  // -1 is the ingredients checklist, then one page per step.
  readonly page: number
  readonly servings: number
  readonly checked: ReadonlySet<number>
}

// The part of Storage that is used.
export interface CookStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

type Cookable = Pick<Recipe, "servings" | "ingredients" | "steps"> & { readonly id: string }

const keyOf = (recipe: Cookable) => `cook:${recipe.id}`

// What the progress is about: ticks are positions, so they only make sense for the ingredients and steps they were made on.
// A recipe edited since (or a leftover in an older format) starts over rather than ticking the wrong lines.
const signatureOf = (recipe: Cookable): string =>
  JSON.stringify([
    recipe.servings,
    recipe.ingredients.map((ingredient) => [ingredient.quantity, ingredient.unit, ingredient.name]),
    recipe.steps.map((step) => step.id)
  ])

export const freshSession = (recipe: Cookable): CookSession => ({ page: -1, servings: recipe.servings, checked: new Set() })

const isIndex = (value: unknown, length: number): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value < length

export const loadCookSession = (storage: CookStorage | null, recipe: Cookable): CookSession => {
  try {
    const raw = storage?.getItem(keyOf(recipe)) ?? null
    if (raw === null) return freshSession(recipe)
    const stored: unknown = JSON.parse(raw)
    if (typeof stored !== "object" || stored === null) return freshSession(recipe)
    const { checked, page, servings, signature } = stored as Record<string, unknown>
    if (signature !== signatureOf(recipe) || !Array.isArray(checked)) return freshSession(recipe)
    return {
      // The end screen is not a place to come back to: the cook starts the recipe over.
      page: isIndex(page, recipe.steps.length) ? page : -1,
      servings:
        typeof servings === "number" && Number.isInteger(servings) && servings >= 1 && servings <= 1000 ? servings : recipe.servings,
      checked: new Set(checked.filter((index) => isIndex(index, recipe.ingredients.length)))
    }
  } catch {
    return freshSession(recipe)
  }
}

export const saveCookSession = (storage: CookStorage | null, recipe: Cookable, session: CookSession): void => {
  try {
    storage?.setItem(
      keyOf(recipe),
      JSON.stringify({ signature: signatureOf(recipe), page: session.page, servings: session.servings, checked: [...session.checked] })
    )
  } catch {
    // Storage full or refused (private mode): the progress just is not kept.
  }
}

// Reading `sessionStorage` itself can throw when the browser blocks storage.
export const tabStorage = (): CookStorage | null => {
  try {
    return window.sessionStorage
  } catch {
    return null
  }
}
