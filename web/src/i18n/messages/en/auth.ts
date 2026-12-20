import type { Translate } from "../types.ts"
import type { auth as fr } from "../fr/auth.ts"

export const auth: Translate<typeof fr> = {
  "auth.login.intro": "Sign in to find your recipes.",
  "auth.login.submit": "Sign in",
  "auth.error.providerUnreachable": "The sign-in service cannot be reached. Try again in a moment.",
  "auth.error.loginDenied": "Sign-in was cancelled or refused. If you have no access to Popote, ask the household's administrator.",
  "auth.error.loginExpired": "Sign-in took too long or was started elsewhere. Try again.",
  "auth.error.loginFailed": "Sign-in did not go through. Try again.",
  "auth.expired.title": "Session expired",
  "auth.expired.body": "Sign in again as {name} to continue: what you were doing is kept.",
  "auth.expired.signOut": "Sign out",
  "auth.done.body": "You are signed in. You can close this window.",
  "auth.done.open": "Open Popote"
}
