import { Effect, Layer, Schema } from "effect"
import { SqlClient } from "effect/sql"
import { describe, expect, it } from "vitest"
import { RecipeInput } from "../shared/recipes.ts"
import type { UserId } from "../shared/users.ts"
import { databaseLayer } from "./Database.ts"
import { Recipes } from "./Recipes.ts"
import { dimensions, makeJpeg } from "./test-jpeg.ts"

const input = Schema.decodeUnknownSync(RecipeInput)({
  title: "Crêpes",
  description: "",
  servings: 4,
  prepMinutes: null,
  cookMinutes: null,
  ingredients: [],
  steps: [],
  tags: [],
  seasons: [],
  notes: "",
  nutrition: null
})

const run = <A>(program: Effect.Effect<A, unknown, Recipes | SqlClient.SqlClient>) =>
  Effect.runPromise(program.pipe(Effect.provide(Recipes.layer.pipe(Layer.provideMerge(databaseLayer(":memory:"))))))

const storedThumb = (sql: SqlClient.SqlClient, id: string) =>
  sql<{ thumb: Uint8Array | null }>`SELECT thumb FROM photos WHERE recipeId = ${id}`.pipe(Effect.map((rows) => rows[0]!.thumb))

describe("recipe thumbnails", () => {
  it("backfills a missing thumbnail on first request and stores it", () =>
    run(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        const recipes = yield* Recipes
        yield* sql`INSERT INTO users (id, issuer, subject, username, displayName, role, createdAt) VALUES ('u1', 'https://id.test', 'sub-axel', 'axel', 'Axel', 'admin', '2026-01-01')`
        const { id } = yield* recipes.create(input, "u1" as UserId)
        const original = yield* Effect.promise(() => makeJpeg(1600, 1200))

        yield* recipes.setPhoto(id, original)
        expect(yield* storedThumb(sql, id)).not.toBeNull()

        // A row stored before thumbnails existed.
        yield* sql`UPDATE photos SET thumb = NULL WHERE recipeId = ${id}`
        expect(yield* storedThumb(sql, id)).toBeNull()
        const first = yield* recipes.getThumbnail(id)
        expect(yield* Effect.promise(() => dimensions(first.data))).toEqual({ width: 640, height: 480, format: "jpeg" })
        expect(first.data.length).toBeLessThan(original.length)
        expect(first.version).toBe((yield* recipes.getPhoto(id)).version)
        expect(Array.from((yield* storedThumb(sql, id))!)).toEqual(Array.from(first.data))
        expect(Array.from((yield* recipes.getThumbnail(id)).data)).toEqual(Array.from(first.data))
      })
    ))
})
