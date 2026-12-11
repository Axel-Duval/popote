import type { Msg } from "../types.ts"

export const list = {
  "list.retry": "Réessayer",
  "list.search.placeholder": "Rechercher une recette…",
  "list.search.label": "Rechercher",
  "list.random.label": "Recette au hasard",
  "list.random.title": "Une recette au hasard parmi celles affichées",
  "list.filters": "Filtres",
  "list.season": "Saison",
  "list.season.filter": "Filtrer par saison",
  "list.season.current": "Saison en cours",
  "list.season.now": "en cours",
  "list.season.hint": "Les recettes sans saison sont valables toute l'année et restent affichées.",
  "list.duration": "Durée",
  "list.duration.filter": "Filtrer par durée totale",
  "list.duration.30": "30 min max",
  "list.duration.60": "1 h max",
  "list.duration.120": "2 h max",
  "list.duration.hint": "Préparation et cuisson comprises. Les recettes sans durée sont masquées.",
  "list.tags": "Tags",
  "list.tags.filter": "Filtrer par tag",
  "list.empty": "Aucune recette pour le moment.",
  "list.empty.add": "Ajouter la première recette",
  "list.noMatch": "Aucune recette ne correspond."
} satisfies Record<string, Msg>
