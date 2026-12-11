import { Context, Effect, Layer } from "effect"
import { SqlClient } from "effect/sql"
import { Backup, ExportedRecipe, ExportedStep } from "../shared/backup.ts"
import { BACKUP_FORMAT } from "../shared/backupFormat.ts"
import type { InvalidPhoto } from "../shared/errors.ts"
import { RecipeInput, StepInput } from "../shared/recipes.ts"
import type { UserId } from "../shared/users.ts"
import { Recipes } from "./Recipes.ts"
import { Reviews } from "./Reviews.ts"
import { nowIso } from "./Security.ts"

const toInput = (recipe: Omit<RecipeInput, "steps"> & { readonly steps: ReadonlyArray<{ id: string; text: string }> }) =>
  new RecipeInput({
    title: recipe.title,
    description: recipe.description,
    servings: recipe.servings,
    prepMinutes: recipe.prepMinutes,
    cookMinutes: recipe.cookMinutes,
    ingredients: recipe.ingredients,
    steps: recipe.steps.map((step) => new StepInput({ id: step.id, text: step.text })),
    tags: recipe.tags,
    seasons: recipe.seasons,
    notes: recipe.notes,
    nutrition: recipe.nutrition
  })

// Whole-household JSON backups: every recipe with its photos inlined and its reviews. Shares and accounts are not
// included; reviewers are matched by username on import.
export class Backups extends Context.Service<
  Backups,
  {
    readonly export: Effect.Effect<Backup>
    // Adds the backup's recipes as new recipes owned by `userId`, with their reviews, in one transaction:
    // an invalid photo imports nothing.
    import(backup: Backup, userId: UserId): Effect.Effect<number, InvalidPhoto>
  }
>()("popote/server/Backups") {
  static readonly layer = Layer.effect(
    Backups,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      const recipes = yield* Recipes
      const reviews = yield* Reviews

      const exportAll = Effect.gen(function* () {
        const all = yield* recipes.list
        const reviewsByRecipe = yield* reviews.exportAll
        const exported = yield* Effect.forEach(all, (recipe) =>
          Effect.gen(function* () {
            const photo = recipe.photoVersion === null ? null : (yield* recipes.getPhoto(recipe.id)).data
            const steps = yield* Effect.forEach(recipe.steps, (step) =>
              Effect.gen(function* () {
                const stepPhoto = step.photoVersion === null ? null : (yield* recipes.getStepPhoto(recipe.id, step.id)).data
                return new ExportedStep({ id: step.id, text: step.text, photo: stepPhoto })
              })
            )
            return new ExportedRecipe({ ...toInput(recipe), steps, photo, reviews: reviewsByRecipe.get(recipe.id) ?? [] })
          })
        )
        return new Backup({ format: BACKUP_FORMAT, exportedAt: yield* nowIso, recipes: exported })
      }).pipe(Effect.orDie, Effect.withSpan("Backups.export"))

      const importAll = Effect.fn("Backups.import")(function* (backup: Backup, userId: UserId) {
        return yield* sql
          .withTransaction(
            Effect.gen(function* () {
              const ids = yield* recipes.importAll(
                backup.recipes.map((recipe) => ({
                  input: toInput(recipe),
                  photo: recipe.photo,
                  stepPhotos: new Map(recipe.steps.flatMap((step) => (step.photo === null ? [] : [[step.id, step.photo] as const])))
                })),
                userId
              )
              yield* Effect.forEach(ids, (id, index) => reviews.restore(id, backup.recipes[index]!.reviews))
              return ids.length
            })
          )
          .pipe(Effect.catchTag("SqlError", Effect.die))
      })

      return Backups.of({ export: exportAll, import: importAll })
    })
  )
}
