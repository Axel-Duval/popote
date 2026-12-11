import { Clock, Context, Effect, Layer, Option, Schema } from "effect"
import { SqlClient, SqlSchema } from "effect/sql"
import { errorFields, TooManyAttempts, Unauthorized } from "../shared/errors.ts"
import { User } from "../shared/users.ts"
import type { UserId } from "../shared/users.ts"
import { newToken, sha256 } from "./Security.ts"
import { Users } from "./Users.ts"

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000
const MAX_FAILURES = 5
const LOCKOUT_MS = 15 * 60 * 1000

interface Attempts {
  failures: number
  lockedUntil: number
}

export class Auth extends Context.Service<
  Auth,
  {
    login(
      username: string,
      password: string
    ): Effect.Effect<{ readonly user: User; readonly token: string }, Unauthorized | TooManyAttempts>
    startSession(userId: UserId): Effect.Effect<string>
    resolve(token: string): Effect.Effect<User, Unauthorized>
    revoke(token: string): Effect.Effect<void>
  }
>()("popote/server/Auth") {
  static readonly layer = Layer.effect(
    Auth,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const users = yield* Users
      // Throttling is per username and held in memory, so a restart clears it.
      const attempts = new Map<string, Attempts>()

      const findUserBySession = SqlSchema.findOneOption({
        Request: Schema.Struct({ tokenHash: Schema.String, now: Schema.Number }),
        Result: User,
        execute: ({ now, tokenHash }) =>
          sql`
            SELECT u.id, u.username, u.displayName, u.role, u.createdAt
            FROM sessions s JOIN users u ON u.id = s.userId
            WHERE s.tokenHash = ${tokenHash} AND s.expiresAt > ${now}
          `
      })

      const startSession = Effect.fn("Auth.startSession")(function* (userId: UserId) {
        const token = yield* newToken
        const now = yield* Clock.currentTimeMillis
        yield* sql`DELETE FROM sessions WHERE expiresAt <= ${now}`.pipe(Effect.orDie)
        yield* sql`INSERT INTO sessions (tokenHash, userId, expiresAt) VALUES (${sha256(token)}, ${userId}, ${now + SESSION_TTL_MS})`.pipe(
          Effect.orDie
        )
        return token
      })

      const login = Effect.fn("Auth.login")(function* (username: string, password: string) {
        const key = username.toLowerCase()
        const now = yield* Clock.currentTimeMillis
        const state = attempts.get(key)
        if (state !== undefined && state.lockedUntil > now) {
          return yield* new TooManyAttempts(errorFields("tooManyAttempts"))
        }
        const user = yield* users.authenticate(key, password).pipe(
          Effect.tapError(() =>
            Effect.sync(() => {
              const failures = (state?.failures ?? 0) + 1
              attempts.set(key, failures >= MAX_FAILURES ? { failures: 0, lockedUntil: now + LOCKOUT_MS } : { failures, lockedUntil: 0 })
            })
          )
        )
        attempts.delete(key)
        const token = yield* startSession(user.id)
        return { user, token }
      })

      const resolve = Effect.fn("Auth.resolve")(function* (token: string) {
        const now = yield* Clock.currentTimeMillis
        const user = yield* findUserBySession({ tokenHash: sha256(token), now }).pipe(Effect.orDie)
        return yield* Option.match(user, {
          onNone: () => Effect.fail(new Unauthorized(errorFields("sessionExpired"))),
          onSome: Effect.succeed
        })
      })

      const revoke = Effect.fn("Auth.revoke")(function* (token: string) {
        yield* sql`DELETE FROM sessions WHERE tokenHash = ${sha256(token)}`.pipe(Effect.orDie)
      })

      return Auth.of({ login, startSession, resolve, revoke })
    })
  )
}
