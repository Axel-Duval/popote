// The one place where a recipe read from outside (a web page's structured data, an AI answer) becomes an ImportedRecipe:
// limits, ingredient and step writing rules, tags written like the household's, seasons, nutrition. Readers only
// have to produce a loosely-typed RawRecipe; every rule lives here.
import { ImportedRecipe } from "./importing.ts"
import { Ingredient, Nutrition } from "./recipes.ts"
import { tidyTags } from "./search.ts"
import type { Season } from "./seasons.ts"
import { clip, ingredientText, sentence } from "./text.ts"

export interface RawIngredient {
  readonly quantity?: number | null
  readonly unit?: string | null
  readonly name?: string | null
  readonly note?: string | null
}

export interface RawNutrition {
  readonly kcal?: number | null
  readonly proteinG?: number | null
  readonly carbsG?: number | null
  readonly fatG?: number | null
}

export interface RawRecipe {
  readonly title?: string | null
  readonly description?: string | null
  readonly servings?: number | null
  readonly prepMinutes?: number | null
  readonly cookMinutes?: number | null
  readonly ingredients?: ReadonlyArray<RawIngredient>
  readonly steps?: ReadonlyArray<string>
  readonly tags?: ReadonlyArray<string>
  readonly seasons?: ReadonlyArray<Season>
  readonly nutrition?: RawNutrition | null
}

export interface NormalizeOptions {
  // The household's tags, the most used first.
  readonly knownTags: ReadonlyArray<string>
  // "household": only the household's own tags are kept, under its spelling; a household without tags takes them all.
  readonly newTags: "allow" | "household"
}

const MAX_TAGS = 30
const DEFAULT_SERVINGS = 4

const amount = (value: number | null | undefined) =>
  value !== null && value !== undefined && Number.isFinite(value) && value >= 0 ? value : null
const minutes = (value: number | null | undefined) => {
  const valid = amount(value)
  return valid === null ? null : Math.min(100_000, Math.round(valid))
}

const nutritionOf = (raw: RawNutrition | null | undefined): Nutrition | null => {
  if (raw === null || raw === undefined) return null
  const nutrition = new Nutrition({
    kcal: amount(raw.kcal),
    proteinG: amount(raw.proteinG),
    carbsG: amount(raw.carbsG),
    fatG: amount(raw.fatG)
  })
  return Object.values(nutrition).every((value) => value === null) ? null : nutrition
}

const tagsOf = (raw: ReadonlyArray<string>, options: NormalizeOptions) => {
  const { knownTags } = options
  const tidied = tidyTags(raw, knownTags, MAX_TAGS)
  return options.newTags === "household" && knownTags.length > 0 ? tidied.filter((tag) => knownTags.includes(tag)) : tidied
}

// Null when the title is empty: there is no recipe to import.
export const normalizeRecipe = (raw: RawRecipe, options: NormalizeOptions): ImportedRecipe | null => {
  const title = clip(raw.title ?? "", 200)
  if (title === "") return null
  return new ImportedRecipe({
    title,
    description: clip(raw.description ?? "", 2000),
    servings: Math.min(1000, Math.max(1, Math.round(raw.servings ?? 0) || DEFAULT_SERVINGS)),
    prepMinutes: minutes(raw.prepMinutes),
    cookMinutes: minutes(raw.cookMinutes),
    ingredients: (raw.ingredients ?? [])
      .flatMap((item) => {
        const name = ingredientText(clip(item.name ?? "", 200))
        return name === ""
          ? []
          : [
              new Ingredient({
                quantity: amount(item.quantity),
                unit: clip(item.unit ?? "", 30),
                name,
                note: ingredientText(clip(item.note ?? "", 200))
              })
            ]
      })
      .slice(0, 200),
    steps: (raw.steps ?? [])
      .map((step) => sentence(clip(step, 5000)))
      .filter(Boolean)
      .slice(0, 200),
    tags: tagsOf(raw.tags ?? [], options),
    seasons: [...new Set(raw.seasons ?? [])],
    nutrition: nutritionOf(raw.nutrition)
  })
}

// A recipe read from a page, then tidied by the AI: the figures published by the site are kept over the model's reading
// of them, the model's wording over the site's.
export const mergeRecipes = (plain: ImportedRecipe, tidied: ImportedRecipe): ImportedRecipe =>
  new ImportedRecipe({
    title: tidied.title || plain.title,
    description: tidied.description || plain.description,
    servings: plain.servings,
    prepMinutes: plain.prepMinutes ?? tidied.prepMinutes,
    cookMinutes: plain.cookMinutes ?? tidied.cookMinutes,
    ingredients: tidied.ingredients.length > 0 ? tidied.ingredients : plain.ingredients,
    steps: tidied.steps.length > 0 ? tidied.steps : plain.steps,
    tags: tidied.tags,
    seasons: tidied.seasons,
    nutrition: plain.nutrition ?? tidied.nutrition
  })
