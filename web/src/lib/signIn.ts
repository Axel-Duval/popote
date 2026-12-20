// Signing in is a round trip through the household's OpenID Connect provider (Pocket ID, Authelia...): the browser goes
// to /api/auth/oidc/start, signs in there, and the server sends it back to `returnTo` with a session cookie.

// Where the provider's answer lands when signing in again from a popup, to keep the page that asked untouched.
export const SIGN_IN_DONE_PATH = "/auth/done"

export const signInUrl = (returnTo: string): string => `/api/auth/oidc/start?returnTo=${encodeURIComponent(returnTo)}`

// Mirrors OIDC_FAILURES in src/server/Oidc.ts: why the server sent the browser back without a session.
export const SIGN_IN_ERRORS = ["providerUnreachable", "loginDenied", "loginExpired", "loginFailed"] as const
export type SignInError = (typeof SIGN_IN_ERRORS)[number]

const ERROR_PARAM = "signInError"

// Reads the failure the server reported in the address, and the address to show without it.
export const readSignInError = (location: { readonly pathname: string; readonly search: string; readonly hash: string }) => {
  const params = new URLSearchParams(location.search)
  const raw = params.get(ERROR_PARAM)
  params.delete(ERROR_PARAM)
  const search = params.size === 0 ? "" : `?${params}`
  return {
    error: raw === null ? null : (SIGN_IN_ERRORS as ReadonlyArray<string>).includes(raw) ? (raw as SignInError) : "loginFailed",
    cleanPath: `${location.pathname}${search}${location.hash}`
  }
}

const CHANNEL = "popote-sign-in"

// Tells the other tabs of this site that a sign-in just went through.
export const announceSignedIn = () => {
  const channel = new BroadcastChannel(CHANNEL)
  channel.postMessage("signed-in")
  channel.close()
}

export const onSignedInElsewhere = (listener: () => void): (() => void) => {
  const channel = new BroadcastChannel(CHANNEL)
  channel.onmessage = listener
  return () => channel.close()
}

// Opens the provider in a popup so the page under it, and whatever is being typed there, survives. Returns false when
// the browser blocked the popup.
export const openSignInPopup = (): boolean =>
  window.open(signInUrl(SIGN_IN_DONE_PATH), "popote-sign-in", "popup,width=480,height=720") !== null
