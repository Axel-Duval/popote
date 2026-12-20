import { SqliteClient, SqliteMigrator } from "@effect/sql-sqlite-node"
import { Effect, Layer } from "effect"
import { SqlClient } from "effect/sql"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { databaseLayer, migrations } from "./Database.ts"

let dir: string
let file: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "popote-db-"))
  file = join(dir, "popote.db")
})

afterEach(() => rmSync(dir, { recursive: true, force: true }))

// A database as the last version with passwords left it: two accounts, a recipe, a review and a session.
const beforeOidc = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient
  yield* sql`PRAGMA foreign_keys = ON`
  yield* sql`INSERT INTO users (id, username, displayName, passwordHash, role, createdAt) VALUES
    ('u1', 'axel', 'Axel', 'scrypt$x', 'admin', '2026-01-01'), ('u2', 'camille', 'Camille', 'scrypt$y', 'member', '2026-01-02')`
  yield* sql`INSERT INTO sessions (tokenHash, userId, expiresAt) VALUES ('h', 'u1', 9999999999999)`
  yield* sql`INSERT INTO recipes (id, title, description, servings, ingredients, steps, tags, notes, createdBy, createdAt, updatedAt)
    VALUES ('r1', 'Crêpes', '', 4, '[]', '[]', '[]', 'secret', 'u1', '2026-01-03', '2026-01-03')`
  yield* sql`INSERT INTO reviews (id, recipeId, userId, rating, comment, createdAt, updatedAt)
    VALUES ('v1', 'r1', 'u2', 5, 'Parfait', '2026-01-04', '2026-01-04')`
})

const previous = Object.fromEntries(Object.entries(migrations).filter(([name]) => name < "0007"))

describe("migration to OpenID Connect accounts", () => {
  it("removes the password accounts and their sessions, and keeps recipes and reviews without author", async () => {
    await Effect.runPromise(
      beforeOidc.pipe(
        Effect.provide(
          SqliteMigrator.layer({ loader: SqliteMigrator.fromRecord(previous) }).pipe(
            Layer.provideMerge(SqliteClient.layer({ filename: file }))
          )
        )
      )
    )

    const after = await Effect.runPromise(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        return {
          users: yield* sql`SELECT * FROM users`,
          sessions: yield* sql`SELECT * FROM sessions`,
          recipes: yield* sql`SELECT id, title, createdBy FROM recipes`,
          reviews: yield* sql`SELECT id, userId, rating FROM reviews`,
          columns: (yield* sql<{ name: string }>`PRAGMA table_info(users)`).map((column) => column.name)
        }
      }).pipe(Effect.provide(databaseLayer(file)))
    )

    expect(after.users).toEqual([])
    expect(after.sessions).toEqual([])
    expect(after.recipes).toEqual([{ id: "r1", title: "Crêpes", createdBy: null }])
    expect(after.reviews).toEqual([{ id: "v1", userId: null, rating: 5 }])
    expect(after.columns).toEqual(["id", "issuer", "subject", "username", "displayName", "role", "createdAt"])
  })
})
