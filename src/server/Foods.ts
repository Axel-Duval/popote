import { Context, Effect, Layer } from "effect"
import { Food, FoodMatchResult } from "../shared/foods.ts"
import { normalize } from "../shared/search.ts"
import { Ai } from "./Ai.ts"
import { CIQUAL_FOODS } from "./ciqual-foods.ts"

const STOP_WORDS = new Set([
  "a",
  "au",
  "aux",
  "avec",
  "d",
  "de",
  "des",
  "du",
  "en",
  "et",
  "l",
  "la",
  "le",
  "les",
  "ou",
  "pour",
  "sans",
  "un",
  "une"
])

// Words reduced to a comparable form: no accents, ligatures or naive plurals ("Œufs" and "oeuf" match).
const keys = (value: string): Array<string> =>
  normalize(value)
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== "" && !STOP_WORDS.has(word))
    .map((word) => (word.length > 3 ? word.replace(/[sx]$/, "") : word))

interface Entry {
  readonly food: Food
  readonly words: ReadonlyArray<string>
  // Words before the first comma: the food itself, the rest describes its form ("Poireau, cru").
  readonly head: ReadonlyArray<string>
  readonly incomplete: boolean
}

const ENTRIES: ReadonlyArray<Entry> = CIQUAL_FOODS.map(([code, name, kcal, proteinG, carbsG, fatG]) => ({
  food: new Food({ code, name, kcal, proteinG, carbsG, fatG }),
  words: keys(name),
  head: keys(name.split(",")[0] ?? name),
  incomplete: kcal === null || proteinG === null || carbsG === null || fatG === null
}))

const BY_CODE = new Map(ENTRIES.map((entry) => [entry.food.code, entry.food]))

// Generic names that Ciqual splits into many variants: the usual baking choice wins.
const PREFERRED = new Map<string, number>([
  ["sel", 11058],
  ["sel fin", 11058],
  ["farine", 9435],
  ["farine ble", 9435],
  ["lait", 19033],
  ["beurre", 16400],
  ["beurre doux", 16400],
  ["sucre", 31016],
  ["sucre poudre", 31016],
  ["sucre blanc", 31016],
  ["creme", 19410],
  ["creme fraiche", 19410],
  ["creme fraiche epaisse", 19410],
  ["creme liquide", 19417],
  ["creme fraiche liquide", 19417],
  ["huile olive", 17270],
  ["oeuf", 22000],
  ["chocolat", 31085],
  ["chocolat noir", 31085],
  ["chocolat patissier", 31085],
  ["gruyere", 12114],
  ["gruyere rape", 12114],
  ["emmental", 12115],
  ["emmental rape", 12118],
  ["fromage rape", 12118],
  ["riz", 9100],
  ["jambon", 28900],
  ["jambon blanc", 28900],
  ["pate brisee", 23414],
  ["pate feuilletee", 23424]
])

// Words describing how a food is prepared rather than what it is.
const FORM_WORDS = new Set(["cru", "crue", "cuit", "cuite", "frai", "fraiche"])

interface Ranked {
  readonly food: Food
  readonly score: number
  // Every word of the query was found, or at least the food is named after the query's first word.
  readonly confident: boolean
}

// Favors foods named after the query, raw and generic ("aliment moyen") entries, short names and full data,
// since recipe ingredients are usually weighed raw. `prefix` lets partly typed words match while searching.
const rank = (query: string, prefix: boolean): Array<Ranked> => {
  const wanted = keys(query)
  if (wanted.length === 0) return []
  const matches = (word: string, key: string) => word === key || (prefix && word.startsWith(key))
  const preferred = PREFERRED.get(wanted.join(" "))
  const ranked: Array<Ranked> = []
  for (const entry of ENTRIES) {
    const found = wanted.filter((key) => entry.words.some((word) => matches(word, key))).length
    if (found === 0) continue
    const firstWord = entry.words[0] !== undefined && matches(entry.words[0], wanted[0]!)
    const head = entry.head.filter((word) => !FORM_WORDS.has(word))
    const headCoverage = head.length === 0 ? 0 : head.filter((word) => wanted.some((key) => matches(word, key))).length / head.length
    const score =
      (found / wanted.length) * 10 +
      (firstWord ? 4 : 0) +
      headCoverage * 3 +
      (entry.words.includes("cru") || entry.words.includes("crue") ? 2 : 0) +
      (entry.words.includes("moyen") ? 1 : 0) -
      (entry.words.includes("cuit") || entry.words.includes("cuite") ? 1 : 0) -
      (entry.incomplete ? 2 : 0) -
      entry.words.length * 0.3 +
      (entry.food.code === preferred ? 100 : 0)
    ranked.push({ food: entry.food, score, confident: found === wanted.length || firstWord })
  }
  return ranked.sort((a, b) => b.score - a.score || a.food.code - b.food.code)
}

const CANDIDATES = 15

// Candidates offered to the AI: the best matches for the whole name, plus for each word, so "farce à légumes"
// still reaches foods named after a single word.
const candidates = (name: string): Array<Food> => {
  const pool = new Map<number, Food>()
  for (const { food } of rank(name, false).slice(0, 8)) pool.set(food.code, food)
  for (const word of keys(name)) {
    for (const { food } of rank(word, false).slice(0, 3)) if (pool.size < CANDIDATES) pool.set(food.code, food)
  }
  return [...pool.values()]
}

// Without AI, a food is only suggested when it plausibly is the ingredient; otherwise the cook picks one.
const bestLocal = (name: string): Food | null => {
  const [top] = rank(name, false)
  return top !== undefined && top.confident ? top.food : null
}

export class Foods extends Context.Service<
  Foods,
  {
    search(query: string): Array<Food>
    lookup(codes: ReadonlyArray<number>): Array<Food>
    // Best Ciqual food per ingredient name, chosen by the AI among local candidates when it is configured.
    match(names: ReadonlyArray<string>): Effect.Effect<FoodMatchResult>
  }
>()("popote/server/Foods") {
  static readonly layer = Layer.effect(
    Foods,
    Effect.gen(function* () {
      const ai = yield* Ai

      const search = (query: string) =>
        rank(query, true)
          .slice(0, 20)
          .map((ranked) => ranked.food)

      const lookup = (codes: ReadonlyArray<number>) => codes.flatMap((code) => BY_CODE.get(code) ?? [])

      const match = Effect.fn("Foods.match")(function* (names: ReadonlyArray<string>) {
        const local = () => new FoodMatchResult({ foods: names.map(bestLocal) })
        if (names.length === 0 || !(yield* ai.configured)) return local()
        const items = names.map((name) => ({ name, candidates: candidates(name) }))
        return yield* ai.matchFoods(items).pipe(
          Effect.map(
            (codes) =>
              new FoodMatchResult({
                foods: items.map((item, index) => {
                  const code = codes[index]
                  return code === undefined ? bestLocal(item.name) : (item.candidates.find((food) => food.code === code) ?? null)
                })
              })
          ),
          // A failing AI must not block the calculation: the local suggestions are good enough to review.
          Effect.catch(() => Effect.succeed(local()))
        )
      })

      return Foods.of({ search, lookup, match })
    })
  )
}
