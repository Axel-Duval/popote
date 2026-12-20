import { Context, Effect, Layer, Option, Schema } from "effect"
import { SqlClient, SqlSchema } from "effect/sql"
import { Conflict, errorFields, NotFound } from "../shared/errors.ts"
import { User } from "../shared/users.ts"
import type { Role, UserId } from "../shared/users.ts"
import { newId, nowIso } from "./Security.ts"

// What the OpenID Connect provider says about the person signing in.
export interface Identity {
  readonly issuer: string
  readonly subject: string
  // `preferred_username`, then the local part of `email`: the seed of the Popote username.
  readonly username: string | undefined
  // `name`, kept in sync on every sign-in.
  readonly displayName: string | undefined
}

const USERNAME_MAX = 32
const DISPLAY_NAME_MAX = 60

// Usernames are what backups match reviewers by: lowercase, a-z 0-9 . _ -, 2 to 32 characters.
export const toUsername = (seed: string): string => {
  const cleaned = seed
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[-._]+|[-._]+$/g, "")
    .slice(0, USERNAME_MAX)
  return cleaned.length >= 2 ? cleaned : "user"
}

const withSuffix = (base: string, n: number): string => {
  const suffix = `-${n}`
  return `${base.slice(0, USERNAME_MAX - suffix.length)}${suffix}`
}

export class Users extends Context.Service<
  Users,
  {
    readonly list: Effect.Effect<ReadonlyArray<User>>
    // The account of this identity, created on its first sign-in: the very first account is the administrator.
    signIn(identity: Identity): Effect.Effect<User>
    // Only administrators change roles and remove accounts, and never their own: so there is always an administrator left.
    setRole(id: UserId, role: Role, actingUserId: UserId): Effect.Effect<User, NotFound | Conflict>
    remove(id: UserId, actingUserId: UserId): Effect.Effect<void, NotFound | Conflict>
  }
>()("popote/server/Users") {
  static readonly layer = Layer.effect(
    Users,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient

      const columns = sql`id, username, displayName, role, createdAt`

      const selectAll = SqlSchema.findAll({
        Request: Schema.Void,
        Result: User,
        execute: () => sql`SELECT ${columns} FROM users ORDER BY displayName COLLATE NOCASE`
      })
      const selectById = SqlSchema.findOneOption({
        Request: Schema.String,
        Result: User,
        execute: (id) => sql`SELECT ${columns} FROM users WHERE id = ${id}`
      })
      const selectByIdentity = SqlSchema.findOneOption({
        Request: Schema.Struct({ issuer: Schema.String, subject: Schema.String }),
        Result: User,
        execute: ({ issuer, subject }) => sql`SELECT ${columns} FROM users WHERE issuer = ${issuer} AND subject = ${subject}`
      })
      const selectUsernames = SqlSchema.findAll({
        Request: Schema.String,
        Result: Schema.Struct({ username: Schema.String }),
        // `_` is a LIKE wildcard: the exact matches are picked out afterwards.
        execute: (base) =>
          sql`SELECT username FROM users WHERE username = ${base} OR username LIKE ${`${base.slice(0, USERNAME_MAX - 2)}%`}`
      })

      const list = selectAll().pipe(Effect.orDie)

      const freeUsername = Effect.fnUntraced(function* (seed: string | undefined) {
        const base = toUsername(seed ?? "")
        const taken = new Set((yield* selectUsernames(base)).map((row) => row.username))
        if (!taken.has(base)) return base
        for (let n = 2; ; n++) {
          const candidate = withSuffix(base, n)
          if (!taken.has(candidate)) return candidate
        }
      })

      const signIn = Effect.fn("Users.signIn")(function* (identity: Identity) {
        const displayName = (identity.displayName ?? "").trim().slice(0, DISPLAY_NAME_MAX)
        const existing = yield* selectByIdentity(identity).pipe(Effect.orDie)
        if (Option.isSome(existing)) {
          if (displayName === "" || displayName === existing.value.displayName) return existing.value
          yield* sql`UPDATE users SET displayName = ${displayName} WHERE id = ${existing.value.id}`.pipe(Effect.orDie)
          return new User({ ...existing.value, displayName })
        }
        const created = yield* Effect.gen(function* () {
          const id = yield* newId
          const createdAt = yield* nowIso
          const username = yield* freeUsername(identity.username)
          // The role is decided in the same statement as the insert, so two first sign-ins cannot both become admin.
          // A concurrent first sign-in of the same identity is absorbed by the conflict clause.
          yield* sql`
            INSERT INTO users (id, issuer, subject, username, displayName, role, createdAt)
            VALUES (
              ${id}, ${identity.issuer}, ${identity.subject}, ${username}, ${displayName === "" ? username : displayName},
              CASE WHEN EXISTS (SELECT 1 FROM users) THEN 'member' ELSE 'admin' END, ${createdAt}
            )
            ON CONFLICT (issuer, subject) DO NOTHING
          `
          return yield* selectByIdentity(identity)
        }).pipe(sql.withTransaction, Effect.orDie)
        return yield* Option.match(created, {
          onNone: () => Effect.die(new Error("the account of a new identity was not stored")),
          onSome: Effect.succeed
        })
      })

      const findTarget = Effect.fnUntraced(function* (id: UserId) {
        const target = yield* selectById(id).pipe(Effect.orDie)
        if (Option.isNone(target)) return yield* new NotFound(errorFields("userNotFound"))
        return target.value
      })

      const setRole = Effect.fn("Users.setRole")(function* (id: UserId, role: Role, actingUserId: UserId) {
        if (id === actingUserId) return yield* new Conflict(errorFields("cannotChangeOwnRole"))
        const target = yield* findTarget(id)
        if (target.role === role) return target
        yield* sql`UPDATE users SET role = ${role} WHERE id = ${id}`.pipe(Effect.orDie)
        return new User({ ...target, role })
      })

      const remove = Effect.fn("Users.remove")(function* (id: UserId, actingUserId: UserId) {
        if (id === actingUserId) return yield* new Conflict(errorFields("cannotDeleteSelf"))
        yield* findTarget(id)
        yield* sql`DELETE FROM users WHERE id = ${id}`.pipe(Effect.orDie)
      })

      return Users.of({ list, signIn, setRole, remove })
    })
  )
}
