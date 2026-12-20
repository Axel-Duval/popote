import type { Msg } from "../types.ts"

export const auth = {
  "auth.login.intro": "Connectez-vous pour retrouver vos recettes.",
  "auth.login.submit": "Se connecter",
  "auth.error.providerUnreachable": "Le service de connexion est injoignable. Réessayez dans un instant.",
  "auth.error.loginDenied":
    "La connexion a été annulée ou refusée. Si vous n'avez pas accès à Popote, demandez-le à l'administrateur du foyer.",
  "auth.error.loginExpired": "La connexion a pris trop de temps ou a été lancée ailleurs. Réessayez.",
  "auth.error.loginFailed": "La connexion n'a pas abouti. Réessayez.",
  "auth.expired.title": "Session expirée",
  "auth.expired.body": "Reconnectez-vous en tant que {name} pour continuer : ce que vous étiez en train de faire est conservé.",
  "auth.expired.signOut": "Se déconnecter",
  "auth.done.body": "Vous êtes connecté. Vous pouvez fermer cette fenêtre.",
  "auth.done.open": "Ouvrir Popote"
} satisfies Record<string, Msg>
