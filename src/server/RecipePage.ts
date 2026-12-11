// Reads a recipe out of a web page: the schema.org Recipe that most recipe sites publish as JSON-LD for search
// engines, or else the visible text of the page, for the AI to interpret. Pure, so every rule can be tested directly.
import type { RawIngredient, RawNutrition, RawRecipe } from "../shared/importedRecipe.ts"
import { leadingUnit } from "../shared/units.ts"

export interface PageRecipe {
  readonly title: string
  readonly description: string
  readonly servings: number | null
  readonly prepMinutes: number | null
  readonly cookMinutes: number | null
  // Lines as published, e.g. "200 g de farine".
  readonly ingredientLines: ReadonlyArray<string>
  readonly steps: ReadonlyArray<string>
  readonly tags: ReadonlyArray<string>
  readonly nutrition: RawNutrition | null
  readonly imageUrl: string | null
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  rsquo: "’",
  lsquo: "‘",
  ldquo: "“",
  rdquo: "”",
  laquo: "«",
  raquo: "»",
  hellip: "…",
  ndash: "–",
  mdash: "—",
  deg: "°",
  times: "×",
  frac12: "½",
  frac14: "¼",
  frac34: "¾",
  agrave: "à",
  acirc: "â",
  ccedil: "ç",
  eacute: "é",
  egrave: "è",
  ecirc: "ê",
  euml: "ë",
  icirc: "î",
  iuml: "ï",
  ocirc: "ô",
  ugrave: "ù",
  ucirc: "û",
  uuml: "ü",
  oelig: "œ",
  Agrave: "À",
  Eacute: "É",
  Egrave: "È",
  Ecirc: "Ê",
  Ccedil: "Ç",
  OElig: "Œ"
}

const decodeOnce = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (entity, code: string) => {
    if (code[0] === "#") {
      const value = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : entity
    }
    return NAMED_ENTITIES[code] ?? entity
  })

// Sites often escape twice ("&amp;#x27;"), so a second pass is made when the first one revealed entities.
export const decodeEntities = (text: string): string => {
  const once = decodeOnce(text)
  return once === text ? once : decodeOnce(once)
}

// Plain text from a JSON-LD value, which may contain HTML.
const clean = (value: unknown): string =>
  typeof value === "string" || typeof value === "number"
    ? decodeEntities(String(value).replace(/<[^>]*>/g, " "))
        .replace(/\s+/g, " ")
        .trim()
    : ""

const list = (value: unknown): ReadonlyArray<unknown> =>
  Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]

const isRecipe = (node: Record<string, unknown>) =>
  list(node["@type"]).some((type) => typeof type === "string" && type.replace(/^.*[/:]/, "").toLowerCase() === "recipe")

// Recipes sit at the top level, in an @graph, in mainEntity, or in a list.
const findRecipe = (node: unknown, depth = 0): Record<string, unknown> | null => {
  if (depth > 6 || node === null || typeof node !== "object") return null
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findRecipe(item, depth + 1)
      if (found !== null) return found
    }
    return null
  }
  const record = node as Record<string, unknown>
  if (isRecipe(record)) return record
  for (const value of Object.values(record)) {
    const found = findRecipe(value, depth + 1)
    if (found !== null) return found
  }
  return null
}

const jsonLdBlocks = (html: string): Array<unknown> =>
  [...html.matchAll(/<script\b[^>]*\btype\s*=\s*["']?application\/ld\+json[^>]*>([\s\S]*?)<\/script\s*>/gi)].flatMap((match) => {
    const raw = match[1]!
      .trim()
      .replace(/^<!\[CDATA\[|\]\]>$/g, "")
      .replace(/^<!--|-->$/g, "")
    try {
      return [JSON.parse(raw)]
    } catch {
      // Some sites leave raw line breaks inside strings, which JSON forbids.
      try {
        return [JSON.parse(raw.replace(/[\n\r\t]+/g, " "))]
      } catch {
        return []
      }
    }
  })

// ISO 8601 durations such as "PT1H30M" or "P0DT45M".
export const isoMinutes = (value: unknown): number | null => {
  if (typeof value !== "string") return null
  const match = /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(value.trim())
  if (match === null || match.slice(1).every((part) => part === undefined)) return null
  const [days, hours, minutes, seconds] = match.slice(1).map((part) => Number(part ?? 0)) as [number, number, number, number]
  return Math.min(100_000, Math.round(days * 1440 + hours * 60 + minutes + seconds / 60))
}

const firstNumber = (value: unknown): number | null => {
  const match = /\d+(?:[.,]\d+)?/.exec(clean(value))
  return match === null ? null : Number(match[0].replace(",", "."))
}

const servingsOf = (value: unknown): number | null => {
  for (const item of list(value)) {
    const count = firstNumber(item)
    if (count !== null && count >= 1) return count
  }
  return null
}

const times = (recipe: Record<string, unknown>) => {
  let prep = isoMinutes(recipe["prepTime"])
  let cook = isoMinutes(recipe["cookTime"])
  const total = isoMinutes(recipe["totalTime"])
  if (total !== null) {
    if (prep === null && cook === null) prep = total
    else if (cook === null) cook = Math.max(0, total - prep!)
    else if (prep === null) prep = Math.max(0, total - cook)
  }
  return { prepMinutes: prep, cookMinutes: cook }
}

// French step prefixes ("Étape 2 :") are stripped, since the target sites are mostly French.
const STEP_NUMBER = /^(?:étape\s*)?\d+\s*[.):]\s*/i

const instructionTexts = (value: unknown, depth = 0): Array<string> => {
  if (depth > 5) return []
  if (typeof value === "string") {
    // A single block of text: one step per line or paragraph.
    return value
      .split(/\n+|<br\s*\/?>|<\/(?:p|li|div)>/i)
      .map(clean)
      .filter(Boolean)
  }
  if (Array.isArray(value)) return value.flatMap((item) => instructionTexts(item, depth + 1))
  if (value !== null && typeof value === "object") {
    const node = value as Record<string, unknown>
    // HowToSection groups steps; HowToStep carries its text (or only a name on some sites).
    if (node["itemListElement"] !== undefined) return instructionTexts(node["itemListElement"], depth + 1)
    const text = clean(node["text"]) || clean(node["name"])
    return text === "" ? [] : [text]
  }
  return []
}

const imageOf = (value: unknown, pageUrl: string): string | null => {
  for (const item of list(value)) {
    const candidate =
      typeof item === "string"
        ? item
        : item !== null && typeof item === "object"
          ? ((item as Record<string, unknown>)["url"] ?? (item as Record<string, unknown>)["contentUrl"])
          : null
    const url = typeof candidate === "string" ? absoluteUrl(decodeEntities(candidate), pageUrl) : null
    if (url !== null) return url
  }
  return null
}

const absoluteUrl = (value: string, base: string): string | null => {
  try {
    const url = new URL(value.trim(), base)
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null
  } catch {
    return null
  }
}

// Site categories are only hints, so they are bounded here; their writing is the normalisation's business.
const tagsOf = (recipe: Record<string, unknown>) => {
  const tags = [...list(recipe["recipeCategory"]), ...list(recipe["recipeCuisine"])]
    .flatMap((value) => clean(value).split(","))
    .map((tag) => tag.trim().toLocaleLowerCase("fr"))
    .filter(Boolean)
  return [...new Set(tags)].slice(0, 10)
}

const nutritionOf = (value: unknown): RawNutrition | null => {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null
  const node = value as Record<string, unknown>
  return {
    kcal: firstNumber(node["calories"]),
    proteinG: firstNumber(node["proteinContent"]),
    carbsG: firstNumber(node["carbohydrateContent"]),
    fatG: firstNumber(node["fatContent"])
  }
}

export const extractRecipe = (html: string, pageUrl: string): PageRecipe | null => {
  const recipe = jsonLdBlocks(html)
    .map((block) => findRecipe(block))
    .find((found) => found !== null)
  if (recipe === undefined || recipe === null) return null
  const title = clean(recipe["name"]) || clean(recipe["headline"])
  if (title === "") return null
  return {
    title,
    description: clean(recipe["description"]),
    servings: servingsOf(recipe["recipeYield"] ?? recipe["yield"]),
    ...times(recipe),
    ingredientLines: list(recipe["recipeIngredient"] ?? recipe["ingredients"])
      .map(clean)
      .filter(Boolean),
    steps: instructionTexts(recipe["recipeInstructions"]).map((step) => step.replace(STEP_NUMBER, "")),
    tags: tagsOf(recipe),
    nutrition: nutritionOf(recipe["nutrition"]),
    imageUrl: imageOf(recipe["image"], pageUrl) ?? metaImage(html, pageUrl)
  }
}

const attributes = (tag: string): Record<string, string> =>
  Object.fromEntries(
    [...tag.matchAll(/([a-z:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)].map((m) => [m[1]!.toLowerCase(), decodeEntities(m[2] ?? m[3] ?? "")])
  )

// Picture shown when the page is shared on social networks.
export const metaImage = (html: string, pageUrl: string): string | null => {
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = attributes(tag)
    const key = attrs["property"] ?? attrs["name"]
    if ((key === "og:image" || key === "twitter:image") && attrs["content"] !== undefined) {
      const url = absoluteUrl(attrs["content"], pageUrl)
      if (url !== null) return url
    }
  }
  return null
}

// Visible text of a page, one block per line, for the AI when the page has no structured recipe.
export const pageText = (html: string, maxLength: number): string => {
  const title = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1]
  const body = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|iframe|head|nav|footer|form)\b[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<(?:br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/section|\/article)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
  const lines = decodeEntities(body)
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
  const text = [title === undefined ? "" : clean(title), ...lines].filter(Boolean).join("\n")
  return text.slice(0, maxLength)
}

const VULGAR: Record<string, number> = { "½": 1 / 2, "¼": 1 / 4, "¾": 3 / 4, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 1 / 8 }

const leadingQuantity = (text: string): { readonly quantity: number | null; readonly rest: string } => {
  const patterns: ReadonlyArray<readonly [RegExp, (m: RegExpExecArray) => number]> = [
    [/^(\d+)\s+(\d+)\/(\d+)/, (m) => Number(m[1]) + Number(m[2]) / Number(m[3])],
    [/^(\d+)\/(\d+)/, (m) => Number(m[1]) / Number(m[2])],
    [/^(\d*)\s*([½¼¾⅓⅔⅛])/, (m) => Number(m[1] || 0) + VULGAR[m[2]!]!],
    [/^(\d+(?:[.,]\d+)?)/, (m) => Number(m[1]!.replace(",", "."))]
  ]
  for (const [pattern, read] of patterns) {
    const match = pattern.exec(text)
    if (match === null) continue
    const quantity = read(match)
    // Ranges ("2 à 3", "2-3") keep their lower bound.
    const rest = text.slice(match[0].length).replace(/^\s*(?:-|–|à)\s*\d+(?:[.,]\d+)?/, "")
    return { quantity: Number.isFinite(quantity) ? quantity : null, rest: rest.trim() }
  }
  return { quantity: null, rest: text }
}

// Splits a published line such as "200 g de farine (tamisée)" into quantity, unit, name and note.
// Returns null for section headers ("Pour la sauce :"); lines left without a name are dropped by the normalisation.
export const parseIngredientLine = (line: string): RawIngredient | null => {
  const text = line.replace(/\s+/g, " ").trim()
  if (text.endsWith(":")) return null
  const { quantity, rest: afterQuantity } = leadingQuantity(text)
  const { unit, rest: afterUnit } = quantity === null ? { unit: "", rest: afterQuantity } : leadingUnit(afterQuantity)
  let name = afterUnit.replace(/^(?:de |d['’])/i, "")
  let note = ""
  const parenthesis = /\(([^)]*)\)/.exec(name)
  if (parenthesis !== null) {
    note = parenthesis[1]!
    name = name.replace(parenthesis[0], " ")
  } else if (name.includes(",")) {
    note = name.slice(name.indexOf(",") + 1)
    name = name.slice(0, name.indexOf(","))
  }
  return { quantity, unit, name: name.replace(/\s+/g, " ").trim(), note: note.replace(/\s+/g, " ").trim() }
}

// The page as the normalisation reads it.
export const rawRecipe = (page: PageRecipe): RawRecipe => ({
  ...page,
  ingredients: page.ingredientLines.flatMap((line) => parseIngredientLine(line) ?? [])
})
