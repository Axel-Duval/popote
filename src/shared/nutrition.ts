// Nutrition per serving estimated from ingredients and Ciqual values (per 100 g). Pure, shared with the web form.
import { normalize } from "./search.ts"
import { resolveUnit } from "./units.ts"

export interface NutrientValues {
  readonly kcal: number | null
  readonly proteinG: number | null
  readonly carbsG: number | null
  readonly fatG: number | null
}

export interface WeighedIngredient {
  readonly quantity: number | null
  readonly unit: string
  readonly name: string
  // Weight entered by the cook for the whole quantity; wins over any estimate.
  readonly grams?: number | null | undefined
}

const fold = (value: string) =>
  normalize(value)
    .replace(/œ/g, "oe")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()

// Average edible weight of one piece, for quantities given without a weight unit ("3 oeufs", "2 gousses d'ail").
// Longer keys are tried first so "pomme de terre" is not read as "pomme".
const PIECE_GRAMS: ReadonlyArray<readonly [string, number]> = (
  [
    ["pomme de terre", 150],
    ["oeuf", 50],
    ["jaune d oeuf", 18],
    ["blanc d oeuf", 32],
    ["oignon", 100],
    ["echalote", 25],
    ["ail", 5],
    ["carotte", 100],
    ["pomme", 150],
    ["poire", 150],
    ["tomate", 120],
    ["citron", 100],
    ["orange", 180],
    ["banane", 120],
    ["courgette", 200],
    ["poireau", 150],
    ["poivron", 150],
    ["aubergine", 250],
    ["concombre", 300],
    ["avocat", 150],
    ["navet", 100],
    ["betterave", 150],
    ["champignon", 20],
    ["yaourt", 125],
    ["tranche de jambon", 45],
    ["tranche de pain", 30],
    ["levure chimique", 11],
    ["sucre vanille", 7.5]
  ] as const
)
  .slice()
  .sort((a, b) => b[0].length - a[0].length)

const singular = (words: string) =>
  words
    .split(" ")
    .map((word) => (word.length > 3 ? word.replace(/[sx]$/, "") : word))
    .join(" ")

const pieceGrams = (unit: string, name: string): number | null => {
  // Counting units ("gousse", "tranche", "sachet") describe the piece; plain names do too ("oeufs").
  const subject = singular(fold(unit === "" ? name : `${unit} de ${name}`))
  const named = singular(fold(name))
  for (const [key, grams] of PIECE_GRAMS) {
    const pattern = new RegExp(`(^| )${key}( |$)`)
    if (pattern.test(subject) || pattern.test(named)) return grams
  }
  return null
}

// Weight of the whole quantity in grams, or null when it cannot be derived and must be entered.
export const ingredientGrams = (ingredient: WeighedIngredient): number | null => {
  if (ingredient.grams != null) return ingredient.grams
  if (ingredient.quantity === null) return null
  const unit = resolveUnit(ingredient.unit)
  if (unit?.grams != null) return ingredient.quantity * unit.grams
  // Containers such as "boîte" and unknown units have no standard weight.
  if (unit?.kind !== "piece") return null
  const piece = pieceGrams(fold(ingredient.unit), ingredient.name)
  return piece === null ? null : ingredient.quantity * piece
}

export type SkipReason = "food" | "weight"

export interface NutritionEstimate {
  readonly perServing: { readonly kcal: number; readonly proteinG: number; readonly carbsG: number; readonly fatG: number }
  readonly counted: number
  // Ingredients left out: no Ciqual food linked, or a weight that cannot be derived.
  readonly skipped: ReadonlyArray<{ readonly index: number; readonly reason: SkipReason }>
  // Counted ingredients whose Ciqual entry lacks some values, which then count as zero.
  readonly partial: ReadonlyArray<number>
}

const NUTRIENTS = ["kcal", "proteinG", "carbsG", "fatG"] as const

const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits

export const estimateNutrition = (
  rows: ReadonlyArray<{ readonly ingredient: WeighedIngredient; readonly food: NutrientValues | null }>,
  servings: number
): NutritionEstimate => {
  const totals = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 }
  const skipped: Array<{ index: number; reason: SkipReason }> = []
  const partial: Array<number> = []
  rows.forEach(({ food, ingredient }, index) => {
    if (food === null) return void skipped.push({ index, reason: "food" })
    const grams = ingredientGrams(ingredient)
    if (grams === null) return void skipped.push({ index, reason: "weight" })
    if (NUTRIENTS.some((key) => food[key] === null)) partial.push(index)
    for (const key of NUTRIENTS) totals[key] += ((food[key] ?? 0) * grams) / 100
  })
  const per = Math.max(1, servings)
  return {
    perServing: {
      kcal: Math.round(totals.kcal / per),
      proteinG: round(totals.proteinG / per, 1),
      carbsG: round(totals.carbsG / per, 1),
      fatG: round(totals.fatG / per, 1)
    },
    counted: rows.length - skipped.length,
    skipped,
    partial
  }
}
