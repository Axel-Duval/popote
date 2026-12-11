import { Context, Effect, Layer, Option, Schema } from "effect"
import { SqlClient, SqlSchema } from "effect/sql"
import { errorFields, NotFound } from "../shared/errors.ts"
import { Recipe, RecipeId } from "../shared/recipes.ts"
import { Share, ShareId } from "../shared/shares.ts"
import { newId, newToken, nowIso } from "./Security.ts"
import { Recipes } from "./Recipes.ts"

export class Shares extends Context.Service<
  Shares,
  {
    list(recipeId: RecipeId): Effect.Effect<ReadonlyArray<Share>, NotFound>
    create(recipeId: RecipeId): Effect.Effect<Share, NotFound>
    revoke(shareId: ShareId): Effect.Effect<void, NotFound>
    recipeForToken(token: string): Effect.Effect<Recipe, NotFound>
  }
>()("popote/server/Shares") {
  static readonly layer = Layer.effect(
    Shares,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const recipes = yield* Recipes

      const selectForRecipe = SqlSchema.findAll({
        Request: RecipeId,
        Result: Share,
        execute: (recipeId) => sql`SELECT id, recipeId, token, createdAt FROM shares WHERE recipeId = ${recipeId} ORDER BY createdAt`
      })
      const selectRecipeIdByToken = SqlSchema.findOneOption({
        Request: Schema.String,
        Result: Schema.Struct({ recipeId: RecipeId }),
        execute: (token) => sql`SELECT recipeId FROM shares WHERE token = ${token}`
      })

      const list = Effect.fn("Shares.list")(function* (recipeId: RecipeId) {
        yield* recipes.get(recipeId)
        return yield* selectForRecipe(recipeId).pipe(Effect.orDie)
      })

      const create = Effect.fn("Shares.create")(function* (recipeId: RecipeId) {
        yield* recipes.get(recipeId)
        const id = (yield* newId) as ShareId
        const token = yield* newToken
        const createdAt = yield* nowIso
        yield* sql`INSERT INTO shares (id, recipeId, token, createdAt) VALUES (${id}, ${recipeId}, ${token}, ${createdAt})`.pipe(
          Effect.orDie
        )
        return new Share({ id, recipeId, token, createdAt })
      })

      const revoke = Effect.fn("Shares.revoke")(function* (shareId: ShareId) {
        const removed = yield* sql`DELETE FROM shares WHERE id = ${shareId} RETURNING id`.pipe(Effect.orDie)
        if (removed.length === 0) {
          return yield* new NotFound(errorFields("linkNotFound"))
        }
      })

      const recipeForToken = Effect.fn("Shares.recipeForToken")(function* (token: string) {
        const row = yield* selectRecipeIdByToken(token).pipe(Effect.orDie)
        if (Option.isNone(row)) {
          return yield* new NotFound(errorFields("linkRevoked"))
        }
        return yield* recipes.get(row.value.recipeId)
      })

      return Shares.of({ list, create, revoke, recipeForToken })
    })
  )
}
