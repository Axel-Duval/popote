import { Duration, Effect, Layer } from "effect"
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http"
import { SESSION_COOKIE } from "../shared/api.ts"
import { Auth, SESSION_TTL_MS } from "./Auth.ts"
import { Settings } from "./Http.ts"
import { CALLBACK_PATH, Oidc } from "./Oidc.ts"
import type { OidcError } from "./Oidc.ts"
import { Users } from "./Users.ts"

const START_PATH = "/api/auth/oidc/start"
// Holds the sign-in in progress; scoped to the callback, the only route that reads it.
const ATTEMPT_COOKIE = "popote_oidc"
const ATTEMPT_TTL = Duration.minutes(10)

// Sign-in is a round trip through the provider's own pages, so these are browser navigations answered with
// redirects, not JSON endpoints. A failure lands on the sign-in screen with its reason in `signInError`.
export const OidcRoutes = Layer.unwrap(
  Effect.gen(function* () {
    const oidc = yield* Oidc
    const users = yield* Users
    const auth = yield* Auth
    const { secureCookies } = yield* Settings
    const cookie = { httpOnly: true, sameSite: "lax", secure: secureCookies } as const

    const failed = (error: OidcError) =>
      Effect.logWarning(`Sign-in failed: ${error.reason}`, error.cause).pipe(
        Effect.as(HttpServerResponse.redirect(`/?signInError=${error.reason}`)),
        Effect.flatMap(HttpServerResponse.expireCookie(ATTEMPT_COOKIE, { ...cookie, path: CALLBACK_PATH }))
      )

    const start = HttpRouter.add(
      "GET",
      START_PATH,
      Effect.fnUntraced(
        function* (request: HttpServerRequest.HttpServerRequest) {
          const returnTo = new URL(request.url, "http://localhost").searchParams.get("returnTo") ?? "/"
          const { attempt, url } = yield* oidc.begin(returnTo)
          return yield* HttpServerResponse.redirect(url, { headers: { "cache-control": "no-store" } }).pipe(
            HttpServerResponse.setCookie(ATTEMPT_COOKIE, attempt, { ...cookie, path: CALLBACK_PATH, maxAge: ATTEMPT_TTL })
          )
        },
        Effect.catchTag("OidcError", failed),
        Effect.orDie
      )
    )

    const callback = HttpRouter.add(
      "GET",
      CALLBACK_PATH,
      Effect.fnUntraced(
        function* (request: HttpServerRequest.HttpServerRequest) {
          const query = new URL(request.url, "http://localhost").searchParams
          const { identity, returnTo } = yield* oidc.complete(request.cookies[ATTEMPT_COOKIE], query)
          const user = yield* users.signIn(identity)
          const token = yield* auth.startSession(user.id)
          return yield* HttpServerResponse.redirect(returnTo, { headers: { "cache-control": "no-store" } }).pipe(
            HttpServerResponse.setCookie(SESSION_COOKIE, token, { ...cookie, path: "/", maxAge: Duration.millis(SESSION_TTL_MS) }),
            Effect.flatMap(HttpServerResponse.expireCookie(ATTEMPT_COOKIE, { ...cookie, path: CALLBACK_PATH }))
          )
        },
        Effect.catchTag("OidcError", failed),
        Effect.orDie
      )
    )

    return Layer.mergeAll(start, callback)
  })
)
