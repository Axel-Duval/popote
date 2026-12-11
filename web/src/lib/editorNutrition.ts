// Nutrition of the draft: estimate per serving from the Ciqual foods linked to the ingredients, and the linking itself.
import type { Food } from "@shared/foods.ts"
import { estimateNutrition } from "@shared/nutrition.ts"
import type { NutritionEstimate } from "@shared/nutrition.ts"
import { parseQuantity, quantityToInput } from "@shared/quantity.ts"
import type { ApiClient } from "./api-types.ts"
import { filledIngredients } from "./editorState.ts"
import type { RecipeDraft } from "./editorState.ts"
import { errorMessage } from "./util.ts"

// What food linking needs from the outside: the HTTP API.
export interface NutritionPorts {
  readonly foods: Pick<ApiClient["foods"], "match" | "lookup">
}

// Nutrition per serving from the Ciqual foods linked to the ingredients. Unparsable numbers count as unknown, so
// the estimate keeps working while the cook is typing; `rows` follows the non-empty ingredients.
export const estimateDraftNutrition = (draft: RecipeDraft, foods: ReadonlyMap<number, Food>) => {
  const rows = filledIngredients(draft)
  const parse = (value: string) => {
    const parsed = parseQuantity(value)
    return parsed === null || Number.isNaN(parsed) ? null : parsed
  }
  const estimate: NutritionEstimate = estimateNutrition(
    rows.map((row) => ({
      ingredient: { quantity: parse(row.quantity), unit: row.unit, name: row.name, grams: parse(row.grams) },
      food: row.foodCode == null ? null : (foods.get(row.foodCode) ?? null)
    })),
    parse(draft.servings) ?? 1
  )
  return { rows, estimate }
}

// Fills the nutrition fields from the estimate; the draft is returned as is when they already hold it.
export const syncNutrition = (draft: RecipeDraft, foods: ReadonlyMap<number, Food>): RecipeDraft => {
  const { perServing } = estimateDraftNutrition(draft, foods).estimate
  const next = {
    ...draft,
    kcal: quantityToInput(perServing.kcal),
    proteinG: quantityToInput(perServing.proteinG),
    carbsG: quantityToInput(perServing.carbsG),
    fatG: quantityToInput(perServing.fatG)
  }
  const same = next.kcal === draft.kcal && next.proteinG === draft.proteinG && next.carbsG === draft.carbsG && next.fatG === draft.fatG
  return same ? draft : next
}

interface FoodLinking {
  // Foods to remember, for the estimate to use.
  readonly foods: ReadonlyArray<Food>
  // Records on the ingredients the foods that were matched.
  readonly link: (draft: RecipeDraft) => RecipeDraft
  // Set when a request failed: `foods` and `link` then hold what was learned before it.
  readonly error: string | null
}

// Matches the ingredients without a food yet, then fetches the foods the estimate does not know about.
export const linkFoods = async (ports: NutritionPorts, draft: RecipeDraft, known: ReadonlyMap<number, Food>): Promise<FoodLinking> => {
  const rows = filledIngredients(draft)
  const unmatched = rows.filter((row) => row.foodCode === undefined)
  const codes = new Map(rows.map((row) => [row.key, row.foodCode]))
  let foods: ReadonlyArray<Food> = []
  let link = (current: RecipeDraft) => current
  try {
    if (unmatched.length > 0) {
      const { foods: found } = await ports.foods.match({ payload: { names: unmatched.map((row) => row.name.trim()) } })
      unmatched.forEach((row, index) => codes.set(row.key, found[index]?.code ?? null))
      foods = found.flatMap((food) => food ?? [])
      link = (current) => ({
        ...current,
        ingredients: current.ingredients.map((i) =>
          i.foodCode === undefined && codes.has(i.key) ? { ...i, foodCode: codes.get(i.key) } : i
        )
      })
    }
    const missing = [...codes.values()].filter((code): code is number => code != null && !known.has(code))
    if (missing.length > 0) foods = [...foods, ...(await ports.foods.lookup({ payload: { codes: missing } }))]
    return { foods, link, error: null }
  } catch (cause) {
    return { foods, link, error: errorMessage(cause) }
  }
}
