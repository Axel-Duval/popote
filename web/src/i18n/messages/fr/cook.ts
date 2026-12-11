import type { Msg } from "../types.ts"

export const cook = {
  "cook.exit": "Quitter",
  "cook.progress": "Progression",
  "cook.stepLabel": "Étape {step}",
  "cook.stepCounter": "Étape {step} sur {total}",
  "cook.servings": "Portions",
  "cook.servings.less": "Moins de portions",
  "cook.servings.more": "Plus de portions",
  "cook.ingredients": "Ingrédients",
  "cook.ingredients.hint": "Cochez ce que vous avez sorti.",
  "cook.ingredients.empty": "Aucun ingrédient renseigné.",
  "cook.ingredients.forStep": "Ingrédients de cette étape",
  "cook.drawer.close": "Fermer",
  "cook.done.title": "Bon appétit !",
  "cook.done.back": "Retour à la recette",
  "cook.done.restart": "Recommencer",
  "cook.nav.previous": "Précédent",
  "cook.nav.next": "Suivant",
  "cook.nav.start": "Commencer",
  "cook.nav.finish": "Terminer",
  "cook.notFound": "Recette introuvable.",
  "cook.backToRecipes": "Retour aux recettes",
  "cook.timer": "Temps de préparation"
} satisfies Record<string, Msg>
