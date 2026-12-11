import { Context, Effect, Layer, Option, Schema } from "effect"
import { SqlClient, SqlSchema } from "effect/sql"
import { Conflict, errorFields, NotFound, Unauthorized } from "../shared/errors.ts"
import { User } from "../shared/users.ts"
import type { CreateUserInput, Role, UserId } from "../shared/users.ts"
import { hashPassword, newId, nowIso, verifyPassword } from "./Security.ts"

const CredentialRow = Schema.Struct({ id: Schema.String, passwordHash: Schema.String })

export class Users extends Context.Service<
  Users,
  {
    readonly list: Effect.Effect<ReadonlyArray<User>>
    readonly hasAny: Effect.Effect<boolean>
    createInitialAdmin(input: Omit<typeof CreateUserInput.Type, "role">): Effect.Effect<User, Conflict>
    create(input: typeof CreateUserInput.Type): Effect.Effect<User, Conflict>
    authenticate(username: string, password: string): Effect.Effect<User, Unauthorized>
    verifyPassword(id: UserId, password: string): Effect.Effect<boolean>
    setPassword(id: UserId, password: string): Effect.Effect<void, NotFound>
    remove(id: UserId, actingUserId: UserId): Effect.Effect<void, NotFound | Conflict>
  }
>()("popote/server/Users") {
  static readonly layer = Layer.effect(
    Users,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      // Burned on unknown usernames so response time does not reveal which accounts exist.
      const dummyHash = yield* hashPassword("popote-dummy-password")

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
      const selectByUsername = SqlSchema.findOneOption({
        Request: Schema.String,
        Result: User,
        execute: (username) => sql`SELECT ${columns} FROM users WHERE username = ${username}`
      })
      const selectCredential = SqlSchema.findOneOption({
        Request: Schema.String,
        Result: CredentialRow,
        execute: (username) => sql`SELECT id, passwordHash FROM users WHERE username = ${username}`
      })
      const selectCredentialById = SqlSchema.findOneOption({
        Request: Schema.String,
        Result: CredentialRow,
        execute: (id) => sql`SELECT id, passwordHash FROM users WHERE id = ${id}`
      })
      const countAdmins = SqlSchema.findOne({
        Request: Schema.Void,
        Result: Schema.Struct({ count: Schema.Int }),
        execute: () => sql`SELECT COUNT(*) AS count FROM users WHERE role = 'admin'`
      })
      const countUsers = SqlSchema.findOne({
        Request: Schema.Void,
        Result: Schema.Struct({ count: Schema.Int }),
        execute: () => sql`SELECT COUNT(*) AS count FROM users`
      })

      const list = selectAll().pipe(Effect.orDie)
      const hasAny = countUsers().pipe(
        Effect.map((row) => row.count > 0),
        Effect.orDie
      )

      const insert = Effect.fnUntraced(function* (input: Omit<typeof CreateUserInput.Type, "role">, role: Role, onlyIfEmpty: boolean) {
        const id = yield* newId
        const createdAt = yield* nowIso
        const passwordHash = yield* hashPassword(input.password)
        const inserted = onlyIfEmpty
          ? yield* sql`
              INSERT INTO users (id, username, displayName, passwordHash, role, createdAt)
              SELECT ${id}, ${input.username}, ${input.displayName}, ${passwordHash}, ${role}, ${createdAt}
              WHERE NOT EXISTS (SELECT 1 FROM users)
              RETURNING id
            `
          : yield* sql`
              INSERT INTO users (id, username, displayName, passwordHash, role, createdAt)
              VALUES (${id}, ${input.username}, ${input.displayName}, ${passwordHash}, ${role}, ${createdAt})
              RETURNING id
            `
        return inserted.length > 0
          ? Option.some(new User({ id: id as UserId, username: input.username, displayName: input.displayName, role, createdAt }))
          : Option.none()
      })

      const create = Effect.fn("Users.create")(function* (input: typeof CreateUserInput.Type) {
        const existing = yield* selectByUsername(input.username).pipe(Effect.orDie)
        if (Option.isSome(existing)) {
          return yield* new Conflict(errorFields("usernameTaken"))
        }
        const created = yield* insert(input, input.role, false).pipe(Effect.orDie)
        return yield* Option.match(created, {
          onNone: () => Effect.die(new Error("insert returned no row")),
          onSome: Effect.succeed
        })
      })

      const createInitialAdmin = Effect.fn("Users.createInitialAdmin")(function* (input: Omit<typeof CreateUserInput.Type, "role">) {
        const created = yield* insert(input, "admin", true).pipe(Effect.orDie)
        return yield* Option.match(created, {
          onNone: () => Effect.fail(new Conflict(errorFields("alreadyConfigured"))),
          onSome: Effect.succeed
        })
      })

      const authenticate = Effect.fn("Users.authenticate")(function* (username: string, password: string) {
        const credential = yield* selectCredential(username).pipe(Effect.orDie)
        const valid = yield* verifyPassword(
          password,
          Option.match(credential, {
            onNone: () => dummyHash,
            onSome: (row) => row.passwordHash
          })
        )
        if (Option.isNone(credential) || !valid) {
          return yield* new Unauthorized(errorFields("invalidCredentials"))
        }
        const user = yield* selectById(credential.value.id).pipe(Effect.orDie)
        return yield* Option.match(user, {
          onNone: () => Effect.fail(new Unauthorized(errorFields("invalidCredentials"))),
          onSome: Effect.succeed
        })
      })

      const verify = Effect.fn("Users.verifyPassword")(function* (id: UserId, password: string) {
        const credential = yield* selectCredentialById(id).pipe(Effect.orDie)
        const valid = yield* verifyPassword(
          password,
          Option.match(credential, {
            onNone: () => dummyHash,
            onSome: (row) => row.passwordHash
          })
        )
        return valid && Option.isSome(credential)
      })

      const setPassword = Effect.fn("Users.setPassword")(function* (id: UserId, password: string) {
        const passwordHash = yield* hashPassword(password)
        const updated = yield* sql`UPDATE users SET passwordHash = ${passwordHash} WHERE id = ${id} RETURNING id`.pipe(Effect.orDie)
        if (updated.length === 0) {
          return yield* new NotFound(errorFields("userNotFound"))
        }
        yield* sql`DELETE FROM sessions WHERE userId = ${id}`.pipe(Effect.orDie)
      })

      const remove = Effect.fn("Users.remove")(function* (id: UserId, actingUserId: UserId) {
        if (id === actingUserId) {
          return yield* new Conflict(errorFields("cannotDeleteSelf"))
        }
        const target = yield* selectById(id).pipe(Effect.orDie)
        if (Option.isNone(target)) {
          return yield* new NotFound(errorFields("userNotFound"))
        }
        if (target.value.role === "admin") {
          const { count } = yield* countAdmins().pipe(Effect.orDie)
          if (count <= 1) {
            return yield* new Conflict(errorFields("cannotDeleteLastAdmin"))
          }
        }
        yield* sql`DELETE FROM users WHERE id = ${id}`.pipe(Effect.orDie)
      })

      return Users.of({
        list,
        hasAny,
        createInitialAdmin,
        create,
        authenticate,
        verifyPassword: verify,
        setPassword,
        remove
      })
    })
  )
}
