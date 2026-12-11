import type { Msg } from "../types.ts"

// Labels shared by several screens. Keys are prefixed with "common." or "nav.".
export const common = {
  "common.loading": "Chargement…",
  "common.language": "Langue",
  "common.language.fr": "Français",
  "common.language.en": "English",
  "common.slugFallback": "recette",
  "common.offline": "Hors ligne : consultation seule des recettes déjà chargées.",
  "common.serverUnreachable.title": "Serveur injoignable",
  "common.serverUnreachable.body": "Impossible de contacter le serveur. Vérifiez votre connexion.",
  "common.retry": "Réessayer",
  "common.update": "Une nouvelle version de Popote est disponible.",
  "common.update.apply": "Mettre à jour",
  "common.cancel": "Annuler",
  "common.crash.title": "Oups, quelque chose s'est mal passé",
  "common.crash.body": "Une erreur inattendue a interrompu la page. Recharger suffit généralement.",
  "common.crash.reload": "Recharger",
  "common.crash.home": "Retour à l'accueil",
  "common.notFound": "Cette page n'existe pas.",
  "nav.home": "Popote, accueil",
  "nav.recipes": "Recettes",
  "nav.newRecipe": "Nouvelle recette",
  "nav.settings": "Réglages"
} satisfies Record<string, Msg>
