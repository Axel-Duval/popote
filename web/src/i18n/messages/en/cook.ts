import type { Translate } from "../types.ts"
import type { cook as fr } from "../fr/cook.ts"

export const cook: Translate<typeof fr> = {
  "cook.exit": "Exit",
  "cook.progress": "Progress",
  "cook.stepLabel": "Step {step}",
  "cook.stepCounter": "Step {step} of {total}",
  "cook.servings": "Servings",
  "cook.servings.less": "Fewer servings",
  "cook.servings.more": "More servings",
  "cook.ingredients": "Ingredients",
  "cook.ingredients.hint": "Tick what you have set out.",
  "cook.ingredients.empty": "No ingredients listed.",
  "cook.ingredients.forStep": "Ingredients for this step",
  "cook.drawer.close": "Close",
  "cook.done.title": "Enjoy your meal!",
  "cook.done.back": "Back to the recipe",
  "cook.done.restart": "Start over",
  "cook.nav.previous": "Previous",
  "cook.nav.next": "Next",
  "cook.nav.start": "Start",
  "cook.nav.finish": "Finish",
  "cook.notFound": "Recipe not found.",
  "cook.backToRecipes": "Back to recipes",
  "cook.timer": "Preparation time"
}
