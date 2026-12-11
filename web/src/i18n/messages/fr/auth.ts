import type { Msg } from "../types.ts"

export const auth = {
  "auth.setup.intro": "Bienvenue ! Créez le compte administrateur du foyer.",
  "auth.login.intro": "Connectez-vous pour retrouver vos recettes.",
  "auth.username": "Nom d'utilisateur",
  "auth.displayName": "Nom affiché",
  "auth.password": "Mot de passe",
  "auth.setup.hint": "8 caractères minimum. Le nom d'utilisateur accepte a-z, 0-9, point, tiret et underscore.",
  "auth.setup.submit": "Créer le compte",
  "auth.login.submit": "Se connecter",
  "auth.expired.title": "Session expirée",
  "auth.expired.body": "Reconnectez-vous pour continuer : ce que vous étiez en train de faire est conservé.",
  "auth.expired.signOut": "Se déconnecter"
} satisfies Record<string, Msg>
