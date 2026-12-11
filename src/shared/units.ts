// The single source of truth for ingredient units: canonical names, spellings, and what each unit weighs.
// Pure and dependency-free so the import parser, the nutrition estimate and the web form cannot drift apart.
// The vocabulary is French on purpose: stored recipes, the import parser and nutrition only recognise these names.
import { normalize } from "./search.ts"

// weight and volume convert to grams (volumes are counted at the density of water); a piece is described by the
// ingredient name; a container such as "boîte" has no standard weight.
export type UnitKind = "weight" | "volume" | "piece" | "container"

export interface Unit {
  // Canonical spelling as stored in recipes; "" is the plain count ("3 oeufs").
  readonly name: string
  readonly kind: UnitKind
  readonly grams: number | null
  // Spellings published by recipe sites; the canonical name is always recognised too.
  readonly aliases: ReadonlyArray<string>
}

// Ordered as offered in the form suggestions ("" is never suggested).
export const UNITS: ReadonlyArray<Unit> = [
  { name: "g", kind: "weight", grams: 1, aliases: ["grammes", "gramme", "gr.", "gr", "g"] },
  { name: "kg", kind: "weight", grams: 1000, aliases: ["kilogrammes", "kilogramme", "kilos", "kilo", "kg"] },
  { name: "mg", kind: "weight", grams: 0.001, aliases: ["milligrammes", "milligramme", "mg"] },
  { name: "ml", kind: "volume", grams: 1, aliases: ["millilitres", "millilitre", "ml"] },
  { name: "cl", kind: "volume", grams: 10, aliases: ["centilitres", "centilitre", "cl"] },
  { name: "dl", kind: "volume", grams: 100, aliases: ["décilitres", "décilitre", "dl"] },
  { name: "l", kind: "volume", grams: 1000, aliases: ["litres", "litre", "l"] },
  {
    name: "c. à café",
    kind: "volume",
    grams: 5,
    aliases: [
      "cuillères à café",
      "cuillère à café",
      "cuillerées à café",
      "cuillerée à café",
      "cuil. à café",
      "c. à café",
      "c. à c.",
      "c.à.c.",
      "c.à.c",
      "càc",
      "cc"
    ]
  },
  {
    name: "c. à soupe",
    kind: "volume",
    grams: 15,
    aliases: [
      "cuillères à soupe",
      "cuillère à soupe",
      "cuillerées à soupe",
      "cuillerée à soupe",
      "cuil. à soupe",
      "c. à soupe",
      "c. à s.",
      "c.à.s.",
      "c.à.s",
      "càs",
      "cs"
    ]
  },
  { name: "pincée", kind: "volume", grams: 0.5, aliases: ["pincées", "pincée"] },
  { name: "tasse", kind: "volume", grams: 250, aliases: ["tasses", "tasse"] },
  { name: "verre", kind: "volume", grams: 200, aliases: ["verres", "verre"] },
  { name: "tranche", kind: "piece", grams: null, aliases: ["tranches", "tranche"] },
  { name: "gousse", kind: "piece", grams: null, aliases: ["gousses", "gousse"] },
  { name: "boîte", kind: "container", grams: null, aliases: ["boîtes", "boîte", "boites", "boite"] },
  { name: "sachet", kind: "piece", grams: null, aliases: ["sachets", "sachet"] },
  { name: "", kind: "piece", grams: null, aliases: ["unités", "unité", "pièces", "pièce"] }
]

export const UNIT_SUGGESTIONS: ReadonlyArray<string> = UNITS.filter((unit) => unit.name !== "").map((unit) => unit.name)

// Accent, case and punctuation insensitive key: "C. à S." and "càs" are the same spelling.
const key = (text: string) =>
  normalize(text)
    .replace(/œ/g, "oe")
    .replace(/[^a-z0-9]/g, "")

const BY_KEY = new Map<string, Unit>(
  UNITS.flatMap((unit) => [unit.name, ...unit.aliases].map((spelling) => [key(spelling), unit] as const))
)

// Free-typed spoon units ("cuillère rase à soupe", "grande c. à café") are still read as spoons; soupe wins over cafe.
const LOOSE: ReadonlyArray<readonly [RegExp, string]> = [
  [/soupe/, "c. à soupe"],
  [/cafe/, "c. à café"]
]

// The known unit a free-text unit stands for, or null when it is not part of the vocabulary.
export const resolveUnit = (text: string): Unit | null => {
  const folded = key(text)
  const exact = BY_KEY.get(folded)
  if (exact !== undefined) return exact
  const loose = LOOSE.find(([pattern]) => pattern.test(folded))?.[1]
  return loose === undefined ? null : (BY_KEY.get(key(loose)) ?? null)
}

// Longest spellings first so "cuillères à soupe" is not cut short by "c".
const LEADING = UNITS.flatMap((unit) => unit.aliases.map((alias) => [alias, unit.name] as const)).sort((a, b) => b[0].length - a[0].length)

// Reads the unit at the start of an ingredient line whose quantity was already removed ("g de farine") and returns
// its canonical name with the rest. Without a recognised unit the name is "" and the text is returned unchanged.
export const leadingUnit = (text: string): { readonly unit: string; readonly rest: string } => {
  const lower = text.toLocaleLowerCase("fr")
  for (const [alias, unit] of LEADING) {
    if (!lower.startsWith(alias)) continue
    const next = text.charAt(alias.length)
    if (next !== "" && !/[\s(]/.test(next) && !alias.endsWith(".")) continue
    return { unit, rest: text.slice(alias.length).trim() }
  }
  return { unit: "", rest: text }
}
