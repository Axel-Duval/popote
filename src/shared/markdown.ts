import { DEFAULT_LOCALE } from "./locale.ts"
import type { Locale } from "./locale.ts"
import { formatQuantity, scale } from "./quantity.ts"
import { SEASON_LABELS } from "./seasons.ts"
import type { Season } from "./seasons.ts"

interface MarkdownRecipe {
  readonly title: string
  readonly description: string
  readonly servings: number
  readonly prepMinutes: number | null
  readonly cookMinutes: number | null
  readonly ingredients: ReadonlyArray<{
    readonly quantity: number | null
    readonly unit: string
    readonly name: string
    readonly note: string
  }>
  readonly steps: ReadonlyArray<{ readonly text: string }>
  readonly tags: ReadonlyArray<string>
  readonly seasons: ReadonlyArray<Season>
  readonly notes?: string | undefined
  readonly nutrition: {
    readonly kcal: number | null
    readonly proteinG: number | null
    readonly carbsG: number | null
    readonly fatG: number | null
  } | null
}

interface MarkdownLabels {
  readonly colon: string
  readonly prep: string
  readonly cook: string
  readonly servings: (count: number) => string
  readonly seasons: string
  readonly ingredients: string
  readonly steps: string
  readonly protein: string
  readonly carbs: string
  readonly fat: string
  readonly nutrition: string
  readonly notes: string
}

const LABELS: Record<Locale, MarkdownLabels> = {
  fr: {
    colon: " : ",
    prep: "Préparation",
    cook: "Cuisson",
    servings: (count) => `Pour ${count} personne${count > 1 ? "s" : ""}`,
    seasons: "Saisons",
    ingredients: "Ingrédients",
    steps: "Préparation",
    protein: "de protéines",
    carbs: "de glucides",
    fat: "de lipides",
    nutrition: "Valeurs nutritionnelles (par portion)",
    notes: "Notes"
  },
  en: {
    colon: ": ",
    prep: "Prep",
    cook: "Cook",
    servings: (count) => `Serves ${count}`,
    seasons: "Seasons",
    ingredients: "Ingredients",
    steps: "Method",
    protein: "protein",
    carbs: "carbs",
    fat: "fat",
    nutrition: "Nutrition (per serving)",
    notes: "Notes"
  }
}

export const formatMinutes = (minutes: number): string => {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, "0")}`
}

export const ingredientLine = (
  ingredient: MarkdownRecipe["ingredients"][number],
  from: number,
  to: number,
  locale: Locale = DEFAULT_LOCALE
): string => {
  const quantity = scale(ingredient.quantity, from, to)
  const parts = [quantity === null ? "" : formatQuantity(quantity, locale), ingredient.unit, ingredient.name].filter((part) => part !== "")
  const line = parts.join(" ")
  return ingredient.note === "" ? line : `${line} (${ingredient.note})`
}

export const toMarkdown = (recipe: MarkdownRecipe, servings: number = recipe.servings, locale: Locale = DEFAULT_LOCALE): string => {
  const label = LABELS[locale]
  const lines: Array<string> = [`# ${recipe.title}`, ""]
  if (recipe.tags.length > 0) lines.push(recipe.tags.map((tag) => `#${tag.replace(/\s+/g, "-")}`).join(" "), "")
  if (recipe.description !== "") lines.push(recipe.description, "")
  const times = [
    recipe.prepMinutes === null ? null : `${label.prep}${label.colon}${formatMinutes(recipe.prepMinutes)}`,
    recipe.cookMinutes === null ? null : `${label.cook}${label.colon}${formatMinutes(recipe.cookMinutes)}`,
    label.servings(servings)
  ].filter((part) => part !== null)
  lines.push(times.join(" - "), "")
  if (recipe.seasons.length > 0) {
    lines.push(`${label.seasons}${label.colon}${recipe.seasons.map((season) => SEASON_LABELS[locale][season]).join(", ")}`, "")
  }
  if (recipe.ingredients.length > 0) {
    lines.push(`## ${label.ingredients}`, "")
    for (const ingredient of recipe.ingredients) {
      lines.push(`- ${ingredientLine(ingredient, recipe.servings, servings, locale)}`)
    }
    lines.push("")
  }
  if (recipe.steps.length > 0) {
    lines.push(`## ${label.steps}`, "")
    recipe.steps.forEach((step, index) => lines.push(`${index + 1}. ${step.text}`))
    lines.push("")
  }
  if (recipe.nutrition !== null) {
    const { carbsG, fatG, kcal, proteinG } = recipe.nutrition
    const parts = [
      kcal === null ? null : `${kcal} kcal`,
      proteinG === null ? null : `${proteinG} g ${label.protein}`,
      carbsG === null ? null : `${carbsG} g ${label.carbs}`,
      fatG === null ? null : `${fatG} g ${label.fat}`
    ].filter((part) => part !== null)
    if (parts.length > 0) lines.push(`## ${label.nutrition}`, "", parts.join(", "), "")
  }
  if (recipe.notes !== undefined && recipe.notes !== "") lines.push(`## ${label.notes}`, "", recipe.notes, "")
  return lines.join("\n")
}
