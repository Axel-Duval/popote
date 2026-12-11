import { Context, Effect, Layer, Option, Schema } from "effect"
import { SqlClient, SqlSchema } from "effect/sql"
import { ExportedReview } from "../shared/backup.ts"
import { errorFields, Forbidden, NotFound } from "../shared/errors.ts"
import { RecipeId } from "../shared/recipes.ts"
import { Review, ReviewId } from "../shared/reviews.ts"
import type { ReviewInput } from "../shared/reviews.ts"
import type { User, UserId } from "../shared/users.ts"
import { newId, nowIso } from "./Security.ts"
import { Recipes } from "./Recipes.ts"

export class Reviews extends Context.Service<
  Reviews,
  {
    list(recipeId: RecipeId): Effect.Effect<ReadonlyArray<Review>, NotFound>
    // Each person has at most one review per recipe: saving again replaces it.
    save(recipeId: RecipeId, userId: UserId, input: ReviewInput): Effect.Effect<Review, NotFound>
    remove(reviewId: ReviewId, user: User): Effect.Effect<void, NotFound | Forbidden>
    // Every review keyed by recipe, with reviewers identified by username so a backup stays portable.
    readonly exportAll: Effect.Effect<ReadonlyMap<RecipeId, ReadonlyArray<ExportedReview>>>
    // Attaches backed-up reviews to a recipe, keeping their dates; unknown usernames become deleted-account reviews.
    restore(recipeId: RecipeId, reviews: ReadonlyArray<ExportedReview>): Effect.Effect<void>
  }
>()("popote/server/Reviews") {
  static readonly layer = Layer.effect(
    Reviews,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const recipes = yield* Recipes

      const baseSelect = sql`
        SELECT v.id, v.recipeId, v.userId, u.displayName AS authorName, v.rating, v.comment, v.createdAt, v.updatedAt
        FROM reviews v LEFT JOIN users u ON u.id = v.userId
      `
      const selectForRecipe = SqlSchema.findAll({
        Request: RecipeId,
        Result: Review,
        execute: (recipeId) => sql`${baseSelect} WHERE v.recipeId = ${recipeId} ORDER BY v.updatedAt DESC`
      })
      const selectOne = SqlSchema.findOneOption({
        Request: ReviewId,
        Result: Review,
        execute: (id) => sql`${baseSelect} WHERE v.id = ${id}`
      })

      const notFound = new NotFound(errorFields("reviewNotFound"))

      const list = Effect.fn("Reviews.list")(function* (recipeId: RecipeId) {
        yield* recipes.get(recipeId)
        return yield* selectForRecipe(recipeId).pipe(Effect.orDie)
      })

      const save = Effect.fn("Reviews.save")(function* (recipeId: RecipeId, userId: UserId, input: ReviewInput) {
        yield* recipes.get(recipeId)
        const id = (yield* newId) as ReviewId
        const now = yield* nowIso
        const rows = yield* sql<{ id: ReviewId }>`
          INSERT INTO reviews (id, recipeId, userId, rating, comment, createdAt, updatedAt)
          VALUES (${id}, ${recipeId}, ${userId}, ${input.rating}, ${input.comment.trim()}, ${now}, ${now})
          ON CONFLICT(recipeId, userId) DO UPDATE SET rating = excluded.rating, comment = excluded.comment, updatedAt = excluded.updatedAt
          RETURNING id
        `.pipe(Effect.orDie)
        const saved = yield* selectOne(rows[0]!.id).pipe(Effect.orDie)
        if (Option.isNone(saved)) return yield* notFound
        return saved.value
      })

      const remove = Effect.fn("Reviews.remove")(function* (reviewId: ReviewId, user: User) {
        const review = yield* selectOne(reviewId).pipe(Effect.orDie)
        if (Option.isNone(review)) return yield* notFound
        if (review.value.userId !== user.id && user.role !== "admin") {
          return yield* new Forbidden(errorFields("reviewForbidden"))
        }
        yield* sql`DELETE FROM reviews WHERE id = ${reviewId}`.pipe(Effect.orDie)
      })

      const selectAllForExport = SqlSchema.findAll({
        Request: Schema.Void,
        Result: Schema.Struct({ recipeId: RecipeId, ...ExportedReview.fields }),
        execute: () =>
          sql`
            SELECT v.recipeId, u.username, v.rating, v.comment, v.createdAt, v.updatedAt
            FROM reviews v LEFT JOIN users u ON u.id = v.userId ORDER BY v.createdAt
          `
      })

      const exportAll = Effect.gen(function* () {
        const byRecipe = new Map<RecipeId, Array<ExportedReview>>()
        for (const { recipeId, ...review } of yield* selectAllForExport()) {
          const list = byRecipe.get(recipeId) ?? []
          list.push(new ExportedReview(review))
          byRecipe.set(recipeId, list)
        }
        return byRecipe as ReadonlyMap<RecipeId, ReadonlyArray<ExportedReview>>
      }).pipe(Effect.orDie, Effect.withSpan("Reviews.exportAll"))

      const restore = Effect.fn("Reviews.restore")(function* (recipeId: RecipeId, reviews: ReadonlyArray<ExportedReview>) {
        for (const review of reviews) {
          const id = yield* newId
          // A backup edited by hand could list the same reviewer twice: the first review wins.
          yield* sql`
            INSERT INTO reviews (id, recipeId, userId, rating, comment, createdAt, updatedAt)
            VALUES (${id}, ${recipeId}, (SELECT id FROM users WHERE username = ${review.username}), ${review.rating},
                    ${review.comment.trim()}, ${review.createdAt}, ${review.updatedAt})
            ON CONFLICT(recipeId, userId) DO NOTHING
          `.pipe(Effect.orDie)
        }
      })

      return Reviews.of({ list, save, remove, exportAll, restore })
    })
  )
}
