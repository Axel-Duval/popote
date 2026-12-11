import { DEFAULT_LOCALE, LOCALE_TAGS } from "./locale.ts"
import type { Locale } from "./locale.ts"

const FRACTIONS: ReadonlyArray<readonly [number, string]> = [
  [1 / 8, "⅛"],
  [1 / 4, "¼"],
  [1 / 3, "⅓"],
  [3 / 8, "⅜"],
  [1 / 2, "½"],
  [5 / 8, "⅝"],
  [2 / 3, "⅔"],
  [3 / 4, "¾"],
  [7 / 8, "⅞"]
]

const decimal = (value: number, locale: Locale) => new Intl.NumberFormat(LOCALE_TAGS[locale], { maximumFractionDigits: 2 }).format(value)

export const formatQuantity = (value: number, locale: Locale = DEFAULT_LOCALE): string => {
  if (!Number.isFinite(value) || value <= 0) return ""
  if (value >= 100) return decimal(Math.round(value), locale)
  const whole = Math.floor(value)
  const rest = value - whole
  if (rest < 0.03) return decimal(whole, locale)
  if (rest > 0.97) return decimal(whole + 1, locale)
  const fraction = FRACTIONS.find(([amount]) => Math.abs(rest - amount) < 0.03)
  if (fraction !== undefined) return whole === 0 ? fraction[1] : `${whole} ${fraction[1]}`
  return decimal(value, locale)
}

// Accepts "1,5", "1.5", "1/2" and "1 1/2". Returns null for empty input and NaN for invalid input.
export const parseQuantity = (input: string): number | null => {
  const text = input.trim().replace(",", ".")
  if (text === "") return null
  const mixed = /^(\d+)\s+(\d+)\/(\d+)$/.exec(text)
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3])
  const fraction = /^(\d+)\/(\d+)$/.exec(text)
  if (fraction) return Number(fraction[1]) / Number(fraction[2])
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : Number.NaN
}

export const quantityToInput = (value: number | null): string => {
  if (value === null) return ""
  return String(Math.round(value * 1000) / 1000).replace(".", ",")
}

export const scale = (value: number | null, from: number, to: number): number | null => (value === null ? null : (value * to) / from)
