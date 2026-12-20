import { Context, Data, Effect, Layer, Redacted, Schema } from "effect"
import * as client from "openid-client"
import type { Identity } from "./Users.ts"

export interface OidcSettings {
  // Issuer identifier of the provider, e.g. https://id.example.com: its configuration is discovered from there.
  readonly issuer: string
  readonly clientId: string
  readonly clientSecret: Redacted.Redacted<string>
  // Address Popote is reached at, e.g. https://popote.example.com: the redirect URI is built from it.
  readonly publicUrl: string
  // Overrides the global fetch used to talk to the provider (tests).
  readonly fetch?: typeof globalThis.fetch | undefined
}

export const CALLBACK_PATH = "/api/auth/oidc/callback"
const SCOPES = "openid profile email"

// Why a sign-in did not go through. The web client shows a translated message for each.
export const OIDC_FAILURES = ["providerUnreachable", "loginDenied", "loginExpired", "loginFailed"] as const
export type OidcFailure = (typeof OIDC_FAILURES)[number]

export class OidcError extends Data.TaggedError("OidcError")<{ readonly reason: OidcFailure; readonly cause?: unknown }> {}

// Where to go back after signing in: only a path of this site, never another origin (`//host` or `/\host`).
export const safeReturnTo = (value: string | null | undefined): string =>
  value !== null && value !== undefined && /^\/(?![/\\])/.test(value) && value.length <= 2000 ? value : "/"

// A sign-in in progress, held by the browser in a short-lived httpOnly cookie between the redirect to the provider and
// the way back. `state` ties the answer to this browser, `nonce` the ID token to this request, `verifier` is PKCE.
const Attempt = Schema.Struct({
  state: Schema.String,
  nonce: Schema.String,
  verifier: Schema.String,
  returnTo: Schema.String
})
const AttemptJson = Schema.fromJsonString(Attempt)
// Base64url keeps the cookie value within the characters a cookie may hold.
const encodeAttempt = (attempt: typeof Attempt.Type) => Buffer.from(Schema.encodeSync(AttemptJson)(attempt)).toString("base64url")
const decodeAttempt = (cookie: string) => Schema.decodeUnknownOption(AttemptJson)(Buffer.from(cookie, "base64url").toString())

const text = (value: unknown): string | undefined => (typeof value === "string" && value.trim() !== "" ? value.trim() : undefined)

export class Oidc extends Context.Service<
  Oidc,
  {
    // The provider's sign-in page to send the browser to, and the attempt to keep in a cookie until it comes back.
    begin(returnTo: string): Effect.Effect<{ readonly url: string; readonly attempt: string }, OidcError>
    // Checks the provider's answer (the callback query) against the attempt and tells who signed in.
    complete(
      attempt: string | undefined,
      query: URLSearchParams
    ): Effect.Effect<{ readonly identity: Identity; readonly returnTo: string }, OidcError>
  }
>()("popote/server/Oidc") {
  static readonly layer = (settings: OidcSettings) =>
    Layer.effect(
      Oidc,
      Effect.gen(function* () {
        const redirectUri = new URL(CALLBACK_PATH, settings.publicUrl).href
        // openid-client only talks https unless told otherwise: an http issuer is the administrator's explicit choice, for
        // a provider reached on a trusted network or on this machine.
        const insecure = new URL(settings.issuer).protocol === "http:"
        if (insecure) yield* Effect.logWarning(`OIDC_ISSUER is not https (${settings.issuer}): tokens travel unencrypted to the provider`)

        // Discovered on first use and kept once it succeeds: Popote starts even while the provider is down, and the next
        // sign-in tries again.
        let configuration: Promise<client.Configuration> | undefined
        const discover = Effect.tryPromise({
          try: () => {
            configuration ??= client
              .discovery(
                new URL(settings.issuer),
                settings.clientId,
                undefined,
                client.ClientSecretBasic(Redacted.value(settings.clientSecret)),
                {
                  ...(settings.fetch === undefined ? {} : { [client.customFetch]: settings.fetch }),
                  ...(insecure ? { execute: [client.allowInsecureRequests] } : {})
                }
              )
              .catch((error: unknown) => {
                configuration = undefined
                throw error
              })
            return configuration
          },
          catch: (cause) => new OidcError({ reason: "providerUnreachable", cause })
        })

        const begin = Effect.fn("Oidc.begin")(function* (returnTo: string) {
          const config = yield* discover
          const attempt = {
            state: client.randomState(),
            nonce: client.randomNonce(),
            verifier: client.randomPKCECodeVerifier(),
            returnTo: safeReturnTo(returnTo)
          }
          const challenge = yield* Effect.promise(() => client.calculatePKCECodeChallenge(attempt.verifier))
          const url = client.buildAuthorizationUrl(config, {
            redirect_uri: redirectUri,
            scope: SCOPES,
            state: attempt.state,
            nonce: attempt.nonce,
            code_challenge: challenge,
            code_challenge_method: "S256"
          })
          return { url: url.href, attempt: encodeAttempt(attempt) }
        })

        const complete = Effect.fn("Oidc.complete")(function* (cookie: string | undefined, query: URLSearchParams) {
          // The person declined, or the provider refused them (for example not in a group allowed to use Popote).
          if (query.has("error")) {
            return yield* new OidcError({ reason: "loginDenied", cause: `${query.get("error")}: ${query.get("error_description") ?? ""}` })
          }
          const attempt = decodeAttempt(cookie ?? "")
          if (attempt._tag === "None") return yield* new OidcError({ reason: "loginExpired", cause: "no sign-in attempt cookie" })
          const { nonce, returnTo, state, verifier } = attempt.value
          if (query.get("state") !== state) return yield* new OidcError({ reason: "loginExpired", cause: "state mismatch" })

          const config = yield* discover
          // The redirect URI sent to the token endpoint is taken from this URL, so it must be exactly the registered one.
          const callbackUrl = new URL(redirectUri)
          callbackUrl.search = query.toString()
          const tokens = yield* Effect.tryPromise({
            try: () =>
              client.authorizationCodeGrant(config, callbackUrl, {
                expectedState: state,
                expectedNonce: nonce,
                pkceCodeVerifier: verifier
              }),
            catch: (cause) => new OidcError({ reason: "loginFailed", cause })
          })
          const claims = tokens.claims()
          if (claims === undefined) return yield* new OidcError({ reason: "loginFailed", cause: "no ID token" })

          // Providers may leave the profile out of the ID token and only serve it from the userinfo endpoint.
          let profile: Record<string, unknown> = claims
          if (text(claims["preferred_username"]) === undefined || text(claims["name"]) === undefined) {
            profile = yield* Effect.tryPromise({
              try: async () => ({ ...(await client.fetchUserInfo(config, tokens.access_token, claims.sub)), ...claims }),
              catch: (cause) => new OidcError({ reason: "loginFailed", cause })
            })
          }

          const email = text(profile["email"])
          const identity: Identity = {
            issuer: claims.iss,
            subject: claims.sub,
            username: text(profile["preferred_username"]) ?? email?.split("@")[0],
            displayName: text(profile["name"]) ?? text(profile["given_name"])
          }
          return { identity, returnTo }
        })

        return Oidc.of({ begin, complete })
      })
    )
}
