import type { Locale } from "./locale.ts"

export const SEASONS = ["spring", "summer", "autumn", "winter"] as const
export type Season = (typeof SEASONS)[number]

export const SEASON_LABELS: Record<Locale, Record<Season, string>> = {
  fr: {
    spring: "Printemps",
    summer: "Été",
    autumn: "Automne",
    winter: "Hiver"
  },
  en: {
    spring: "Spring",
    summer: "Summer",
    autumn: "Autumn",
    winter: "Winter"
  }
}

// Meteorological seasons of the northern hemisphere.
export const currentSeason = (date: Date = new Date()): Season => {
  const month = date.getMonth()
  if (month >= 2 && month <= 4) return "spring"
  if (month >= 5 && month <= 7) return "summer"
  if (month >= 8 && month <= 10) return "autumn"
  return "winter"
}

// A recipe without seasons is available all year.
export const matchesSeason = (recipe: { readonly seasons: ReadonlyArray<Season> }, season: Season | null): boolean =>
  season === null || recipe.seasons.length === 0 || recipe.seasons.includes(season)

export const isInSeasonNow = (recipe: { readonly seasons: ReadonlyArray<Season> }, now: Date = new Date()): boolean =>
  recipe.seasons.includes(currentSeason(now))
