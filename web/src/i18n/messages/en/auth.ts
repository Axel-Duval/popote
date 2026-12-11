import type { Translate } from "../types.ts"
import type { auth as fr } from "../fr/auth.ts"

export const auth: Translate<typeof fr> = {
  "auth.setup.intro": "Welcome! Create the household's administrator account.",
  "auth.login.intro": "Sign in to find your recipes.",
  "auth.username": "Username",
  "auth.displayName": "Display name",
  "auth.password": "Password",
  "auth.setup.hint": "At least 8 characters. The username accepts a-z, 0-9, dot, dash and underscore.",
  "auth.setup.submit": "Create account",
  "auth.login.submit": "Sign in",
  "auth.expired.title": "Session expired",
  "auth.expired.body": "Sign in again to continue: what you were doing is kept.",
  "auth.expired.signOut": "Sign out"
}
