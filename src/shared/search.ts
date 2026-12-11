// Pure helpers shared by the web app and tests. Kept free of runtime dependencies.
import { clip } from "./text.ts"

export interface Searchable {
  readonly title: string
  readonly description: string
  readonly tags: ReadonlyArray<string>
  readonly ingredients: ReadonlyArray<{ readonly name: string }>
}

export const normalize = (value: string): string =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[’']/g, " ")
    .replace(/\s+/g, " ")
    .trim()

export const matchesText = (recipe: Searchable, query: string): boolean => {
  const needles = normalize(query).split(" ").filter(Boolean)
  if (needles.length === 0) return true
  const haystack = normalize(
    [recipe.title, recipe.description, recipe.tags.join(" "), recipe.ingredients.map((i) => i.name).join(" ")].join(" ")
  )
  return needles.every((needle) => haystack.includes(needle))
}

export const matchesTags = (recipe: Searchable, selected: ReadonlyArray<string>): boolean => {
  if (selected.length === 0) return true
  const own = new Set(recipe.tags.map(normalize))
  return selected.every((tag) => own.has(normalize(tag)))
}

export const allTags = (recipes: ReadonlyArray<Searchable>): Array<string> => {
  const byKey = new Map<string, string>()
  for (const recipe of recipes) {
    for (const tag of recipe.tags) {
      if (!byKey.has(normalize(tag))) byKey.set(normalize(tag), tag)
    }
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b, "fr"))
}

// Same key for spellings of one tag: case, accents, ligatures, punctuation and naive plurals
// ("Végétariens" and "vegetarien", "plats principaux" and "plat principal").
export const tagKey = (tag: string): string =>
  normalize(tag)
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((word) => (word.length > 3 ? word.replace(/[sx]$/, "").replace(/al$/, "au") : word))
    .join(" ")

// Tags of the household from the most to the least used, each under its most frequent spelling.
export const tagUsage = (tagLists: ReadonlyArray<ReadonlyArray<string>>): Array<string> => {
  const byKey = new Map<string, { recipes: number; spellings: Map<string, number> }>()
  for (const tags of tagLists) {
    for (const key of new Set(tags.map(tagKey))) {
      if (key === "") continue
      const entry = byKey.get(key) ?? { recipes: 0, spellings: new Map<string, number>() }
      entry.recipes++
      byKey.set(key, entry)
    }
    for (const tag of tags) {
      const spellings = byKey.get(tagKey(tag))?.spellings
      spellings?.set(tag, (spellings.get(tag) ?? 0) + 1)
    }
  }
  return [...byKey.values()]
    .map((entry) => ({ recipes: entry.recipes, tag: [...entry.spellings].sort((a, b) => b[1] - a[1])[0]![0] }))
    .sort((a, b) => b.recipes - a.recipes || a.tag.localeCompare(b.tag, "fr"))
    .map((entry) => entry.tag)
}

// Writes each tag as the household already does; variants of one tag are merged.
export const alignTags = (tags: ReadonlyArray<string>, known: ReadonlyArray<string>): Array<string> => {
  const knownByKey = new Map(known.map((tag) => [tagKey(tag), tag]))
  const aligned = new Map<string, string>()
  for (const tag of tags) {
    const key = tagKey(tag)
    if (key !== "" && !aligned.has(key)) aligned.set(key, knownByKey.get(key) ?? tag)
  }
  return [...aligned.values()]
}

// Tags written by a model or a site: new ones are lowercased like the household's, unless it capitalizes some of its own.
export const tidyTags = (tags: ReadonlyArray<string>, known: ReadonlyArray<string>, max: number): Array<string> => {
  const lower = known.every((tag) => tag === tag.toLocaleLowerCase("fr"))
  const cleaned = tags
    .map((tag) => clip(tag, 40))
    .map((tag) => (lower ? tag.toLocaleLowerCase("fr") : tag))
    .filter(Boolean)
  return alignTags(cleaned, known).slice(0, max)
}

// Words that describe an ingredient without identifying it: matching them would link unrelated steps.
const NOT_INGREDIENT_WORDS = new Set([
  "aux",
  "avec",
  "des",
  "les",
  "pour",
  "sans",
  "sur",
  "une",
  "bio",
  "doux",
  "douce",
  "entier",
  "entiere",
  "fin",
  "fine",
  "frais",
  "fraiche",
  "gros",
  "grosse",
  "hache",
  "hachee",
  "liquide",
  "moulu",
  "moulue",
  "moyen",
  "moyenne",
  "petit",
  "petite",
  "poudre",
  "rape",
  "rapee",
  "sec",
  "seche"
])

// Folds ligatures and naive plurals so "œufs" matches "l'oeuf" and "poireaux" matches "poireau".
const wordKeys = (value: string): Array<string> =>
  normalize(value)
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3 && !NOT_INGREDIENT_WORDS.has(word))
    .map((word) => (word.length > 3 ? word.replace(/[sx]$/, "") : word))

// Indexes of the ingredients a step mentions, found by name since steps carry no explicit link to ingredients.
export const ingredientsInStep = (ingredients: ReadonlyArray<{ readonly name: string }>, step: string): Array<number> => {
  const words = new Set(wordKeys(step))
  return ingredients.flatMap((ingredient, index) => (wordKeys(ingredient.name).some((key) => words.has(key)) ? [index] : []))
}

export interface Timed {
  readonly prepMinutes: number | null
  readonly cookMinutes: number | null
}

export const totalMinutes = (recipe: Timed): number | null =>
  recipe.prepMinutes === null && recipe.cookMinutes === null ? null : (recipe.prepMinutes ?? 0) + (recipe.cookMinutes ?? 0)

export const DURATION_LIMITS = [30, 60, 120] as const
export type DurationLimit = (typeof DURATION_LIMITS)[number]

// Recipes without any time are excluded: nothing says they fit the limit.
export const matchesDuration = (recipe: Timed, limit: DurationLimit | null): boolean => {
  if (limit === null) return true
  const total = totalMinutes(recipe)
  return total !== null && total <= limit
}
