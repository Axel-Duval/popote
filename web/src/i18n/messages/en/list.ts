import type { Translate } from "../types.ts"
import type { list as fr } from "../fr/list.ts"

export const list: Translate<typeof fr> = {
  "list.retry": "Retry",
  "list.search.placeholder": "Search for a recipe…",
  "list.search.label": "Search",
  "list.random.label": "Random recipe",
  "list.random.title": "A random recipe among those shown",
  "list.filters": "Filters",
  "list.season": "Season",
  "list.season.filter": "Filter by season",
  "list.season.current": "Current season",
  "list.season.now": "now",
  "list.season.hint": "Recipes without a season are available all year and stay visible.",
  "list.duration": "Time",
  "list.duration.filter": "Filter by total time",
  "list.duration.30": "30 min max",
  "list.duration.60": "1 h max",
  "list.duration.120": "2 h max",
  "list.duration.hint": "Prep and cooking included. Recipes without a time are hidden.",
  "list.tags": "Tags",
  "list.tags.filter": "Filter by tag",
  "list.empty": "No recipes yet.",
  "list.empty.add": "Add the first recipe",
  "list.noMatch": "No recipes match."
}
