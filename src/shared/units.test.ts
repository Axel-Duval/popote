import { describe, expect, it } from "vitest"
import { ingredientGrams } from "./nutrition.ts"
import { UNIT_SUGGESTIONS, UNITS, leadingUnit, resolveUnit } from "./units.ts"

describe("units", () => {
  it("resolves every spelling the parser can emit to its canonical unit", () => {
    for (const unit of UNITS) {
      for (const spelling of [unit.name, ...unit.aliases]) expect(resolveUnit(spelling)?.name).toBe(unit.name)
      for (const alias of unit.aliases) expect(leadingUnit(`${alias} de farine`).unit).toBe(unit.name)
    }
  })

  it("knows every emitted unit to nutrition, or marks it as not estimable", () => {
    for (const unit of UNITS) {
      const grams = ingredientGrams({ quantity: 2, unit: unit.name, name: "ingrédient inconnu" })
      if (unit.grams !== null) expect(grams).toBeCloseTo(2 * unit.grams)
      else expect(grams).toBeNull()
      expect(unit.grams === null).toBe(unit.kind === "piece" || unit.kind === "container")
    }
  })

  it("only suggests canonical units", () => {
    expect(UNIT_SUGGESTIONS.length).toBeGreaterThan(0)
    for (const suggestion of UNIT_SUGGESTIONS) expect(resolveUnit(suggestion)?.name).toBe(suggestion)
  })

  it("matches spellings regardless of case, accents and punctuation", () => {
    expect(resolveUnit("C. À S.")?.name).toBe("c. à soupe")
    expect(resolveUnit("Décilitres")?.name).toBe("dl")
    expect(resolveUnit("BOITE")?.name).toBe("boîte")
    expect(resolveUnit("cuillère rase à soupe")?.name).toBe("c. à soupe")
    expect(resolveUnit("poignée")).toBeNull()
  })

  it("does not read a unit inside a longer word", () => {
    expect(leadingUnit("gros oignon")).toEqual({ unit: "", rest: "gros oignon" })
    expect(leadingUnit("lardons")).toEqual({ unit: "", rest: "lardons" })
  })
})
