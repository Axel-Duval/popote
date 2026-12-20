import { Clock, Context, Effect, Layer, Option, Schema } from "effect"
import { SqlClient, SqlSchema } from "effect/sql"
import { errorFields, Unauthorized } from "../shared/errors.ts"
import { User } from "../shared/users.ts"
import type { UserId } from "../shared/users.ts"
import { newToken, sha256 } from "./Security.ts"

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000

export class Auth extends Context.Service<
  Auth,
  {
    startSession(userId: UserId): Effect.Effect<string>
    resolve(token: string): Effect.Effect<User, Unauthorized>
    revoke(token: string): Effect.Effect<void>
  }
>()("popote/server/Auth") {
  static readonly layer = Layer.effect(
    Auth,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient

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

      return Auth.of({ startSession, resolve, revoke })
    })
  )
}
