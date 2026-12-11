import type { Translate } from "../types.ts"
import type { common as fr } from "../fr/common.ts"

export const common: Translate<typeof fr> = {
  "common.loading": "Loading…",
  "common.language": "Language",
  "common.language.fr": "Français",
  "common.language.en": "English",
  "common.slugFallback": "recipe",
  "common.offline": "Offline: read-only access to recipes that were already loaded.",
  "common.serverUnreachable.title": "Server unreachable",
  "common.serverUnreachable.body": "Unable to reach the server. Check your connection.",
  "common.retry": "Try again",
  "common.update": "A new version of Popote is available.",
  "common.update.apply": "Update",
  "common.cancel": "Cancel",
  "common.crash.title": "Something went wrong",
  "common.crash.body": "An unexpected error interrupted the page. Reloading usually fixes it.",
  "common.crash.reload": "Reload",
  "common.crash.home": "Back to home",
  "common.notFound": "This page does not exist.",
  "nav.home": "Popote, home",
  "nav.recipes": "Recipes",
  "nav.newRecipe": "New recipe",
  "nav.settings": "Settings"
}
