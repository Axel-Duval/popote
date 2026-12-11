import { Clock, Context, Effect, Layer, Option, Schema } from "effect"
import { SqlClient, SqlSchema } from "effect/sql"
import { errorFields, InvalidPhoto, NotFound } from "../shared/errors.ts"
import { Ingredient, Nutrition, RatingSummary, Recipe, RecipeId, Season, Step } from "../shared/recipes.ts"
import type { RecipeInput } from "../shared/recipes.ts"
import type { UserId } from "../shared/users.ts"
import { tagUsage } from "../shared/search.ts"
import { newId, nowIso } from "./Security.ts"
import { makeThumbnail } from "./Thumbnails.ts"

export const MAX_PHOTO_BYTES = 8 * 1024 * 1024

const RecipeRow = Schema.Struct({
  id: RecipeId,
  title: Schema.String,
  description: Schema.String,
  servings: Schema.Int,
  prepMinutes: Schema.NullOr(Schema.Int),
  cookMinutes: Schema.NullOr(Schema.Int),
  ingredients: Schema.fromJsonString(Schema.Array(Ingredient)),
  steps: Schema.fromJsonString(Schema.Array(Schema.Struct({ id: Schema.String, text: Schema.String }))),
  tags: Schema.fromJsonString(Schema.Array(Schema.String)),
  seasons: Schema.fromJsonString(Schema.Array(Season)),
  notes: Schema.String,
  nutrition: Schema.NullOr(Schema.fromJsonString(Nutrition)),
  photoVersion: Schema.NullOr(Schema.Int),
  createdBy: Schema.NullOr(Schema.String),
  authorName: Schema.NullOr(Schema.String),
  ratingAverage: Schema.NullOr(Schema.Number),
  ratingCount: Schema.NullOr(Schema.Int),
  createdAt: Schema.String,
  updatedAt: Schema.String
})

const StepPhotoVersionRow = Schema.Struct({ recipeId: Schema.String, stepId: Schema.String, updatedAt: Schema.Int })

const PhotoRow = Schema.Struct({ data: Schema.Uint8Array, updatedAt: Schema.Int })

const ThumbnailRow = Schema.Struct({ data: Schema.Uint8Array, thumb: Schema.NullOr(Schema.Uint8Array), updatedAt: Schema.Int })

const isJpeg = (bytes: Uint8Array) => bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff

export interface PhotoFile {
  readonly data: Uint8Array
  // Milliseconds timestamp of the last write; clients put it in the `v` query parameter of the photo URL.
  readonly version: number
}

export interface RecipeBundle {
  readonly input: RecipeInput
  readonly photo: Uint8Array | null
  readonly stepPhotos: ReadonlyMap<string, Uint8Array>
}

export class Recipes extends Context.Service<
  Recipes,
  {
    readonly list: Effect.Effect<ReadonlyArray<Recipe>>
    // Tags in use, the most used first.
    readonly tags: Effect.Effect<ReadonlyArray<string>>
    get(id: RecipeId): Effect.Effect<Recipe, NotFound>
    create(input: RecipeInput, userId: UserId): Effect.Effect<Recipe>
    update(id: RecipeId, input: RecipeInput): Effect.Effect<Recipe, NotFound>
    remove(id: RecipeId): Effect.Effect<void, NotFound>
    getPhoto(id: RecipeId): Effect.Effect<PhotoFile, NotFound>
    // The photo scaled down for lists. Made on first request when missing (photos stored before thumbnails existed,
    // or a failed generation); the full photo when it cannot be made. Same version as the photo.
    getThumbnail(id: RecipeId): Effect.Effect<PhotoFile, NotFound>
    setPhoto(id: RecipeId, bytes: Uint8Array): Effect.Effect<Recipe, NotFound | InvalidPhoto>
    removePhoto(id: RecipeId): Effect.Effect<Recipe, NotFound>
    getStepPhoto(id: RecipeId, stepId: string): Effect.Effect<PhotoFile, NotFound>
    setStepPhoto(id: RecipeId, stepId: string, bytes: Uint8Array): Effect.Effect<Recipe, NotFound | InvalidPhoto>
    removeStepPhoto(id: RecipeId, stepId: string): Effect.Effect<Recipe, NotFound>
    // Inserts every bundle in one transaction and returns the new ids, in the same order.
    importAll(bundles: ReadonlyArray<RecipeBundle>, userId: UserId): Effect.Effect<ReadonlyArray<RecipeId>, InvalidPhoto>
  }
>()("popote/server/Recipes") {
  static readonly layer = Layer.effect(
    Recipes,
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient

      const baseSelect = sql`
        SELECT r.id, r.title, r.description, r.servings, r.prepMinutes, r.cookMinutes, r.ingredients, r.steps,
               r.tags, r.seasons, r.notes, r.nutrition, p.updatedAt AS photoVersion, r.createdBy, u.displayName AS authorName, r.createdAt,
               r.updatedAt, rv.average AS ratingAverage, rv.count AS ratingCount
        FROM recipes r LEFT JOIN photos p ON p.recipeId = r.id LEFT JOIN users u ON u.id = r.createdBy
        LEFT JOIN (SELECT recipeId, AVG(rating) AS average, COUNT(*) AS count FROM reviews GROUP BY recipeId) rv ON rv.recipeId = r.id
      `

      const selectAll = SqlSchema.findAll({
        Request: Schema.Void,
        Result: RecipeRow,
        execute: () => sql`${baseSelect} ORDER BY r.title COLLATE NOCASE`
      })
      const selectOne = SqlSchema.findOneOption({
        Request: RecipeId,
        Result: RecipeRow,
        execute: (id) => sql`${baseSelect} WHERE r.id = ${id}`
      })
      const selectTags = SqlSchema.findAll({
        Request: Schema.Void,
        Result: Schema.Struct({ tags: Schema.fromJsonString(Schema.Array(Schema.String)) }),
        execute: () => sql`SELECT tags FROM recipes`
      })
      const selectStepPhotoVersions = SqlSchema.findAll({
        Request: Schema.Void,
        Result: StepPhotoVersionRow,
        execute: () => sql`SELECT recipeId, stepId, updatedAt FROM step_photos`
      })
      const selectStepPhotoVersionsFor = SqlSchema.findAll({
        Request: RecipeId,
        Result: StepPhotoVersionRow,
        execute: (id) => sql`SELECT recipeId, stepId, updatedAt FROM step_photos WHERE recipeId = ${id}`
      })
      const selectPhoto = SqlSchema.findOneOption({
        Request: RecipeId,
        Result: PhotoRow,
        execute: (id) => sql`SELECT data, updatedAt FROM photos WHERE recipeId = ${id}`
      })
      const selectThumbnail = SqlSchema.findOneOption({
        Request: RecipeId,
        Result: ThumbnailRow,
        execute: (id) => sql`SELECT data, thumb, updatedAt FROM photos WHERE recipeId = ${id}`
      })
      const selectStepPhoto = SqlSchema.findOneOption({
        Request: Schema.Struct({ id: RecipeId, stepId: Schema.String }),
        Result: PhotoRow,
        execute: ({ id, stepId }) => sql`SELECT data, updatedAt FROM step_photos WHERE recipeId = ${id} AND stepId = ${stepId}`
      })

      const toRecipe = ({ ratingAverage, ratingCount, ...row }: typeof RecipeRow.Type, versions: ReadonlyMap<string, number>) =>
        new Recipe({
          ...row,
          steps: row.steps.map((step) => new Step({ ...step, photoVersion: versions.get(`${row.id}/${step.id}`) ?? null })),
          rating: ratingAverage === null || ratingCount === null ? null : new RatingSummary({ average: ratingAverage, count: ratingCount })
        })

      const versionMap = (rows: ReadonlyArray<typeof StepPhotoVersionRow.Type>) =>
        new Map(rows.map((row) => [`${row.recipeId}/${row.stepId}`, row.updatedAt] as const))

      const notFound = new NotFound(errorFields("recipeNotFound"))

      const list = Effect.gen(function* () {
        const rows = yield* selectAll()
        const versions = versionMap(yield* selectStepPhotoVersions())
        return rows.map((row) => toRecipe(row, versions))
      }).pipe(Effect.orDie)

      const tags = selectTags().pipe(
        Effect.map((rows) => tagUsage(rows.map((row) => row.tags))),
        Effect.orDie
      )

      const get = Effect.fn("Recipes.get")(function* (id: RecipeId) {
        const row = yield* selectOne(id).pipe(Effect.orDie)
        if (Option.isNone(row)) return yield* notFound
        const versions = versionMap(yield* selectStepPhotoVersionsFor(id).pipe(Effect.orDie))
        return toRecipe(row.value, versions)
      })

      const serializeSteps = (input: RecipeInput) => JSON.stringify(input.steps.map(({ id, text }) => ({ id, text })))

      const insertRecipe = Effect.fnUntraced(function* (input: RecipeInput, userId: UserId) {
        const id = (yield* newId) as RecipeId
        const now = yield* nowIso
        yield* sql`
          INSERT INTO recipes (id, title, description, servings, prepMinutes, cookMinutes, ingredients, steps, tags,
                               seasons, notes, nutrition, createdBy, createdAt, updatedAt)
          VALUES (${id}, ${input.title}, ${input.description}, ${input.servings}, ${input.prepMinutes},
                  ${input.cookMinutes}, ${JSON.stringify(input.ingredients)}, ${serializeSteps(input)},
                  ${JSON.stringify(input.tags)}, ${JSON.stringify(input.seasons)}, ${input.notes},
                  ${input.nutrition === null ? null : JSON.stringify(input.nutrition)}, ${userId}, ${now}, ${now})
        `
        return id
      })

      const create = Effect.fn("Recipes.create")(function* (input: RecipeInput, userId: UserId) {
        const id = yield* insertRecipe(input, userId).pipe(Effect.orDie)
        return yield* get(id).pipe(Effect.orDie)
      })

      const update = Effect.fn("Recipes.update")(function* (id: RecipeId, input: RecipeInput) {
        const now = yield* nowIso
        const updated = yield* sql`
          UPDATE recipes SET title = ${input.title}, description = ${input.description},
            servings = ${input.servings}, prepMinutes = ${input.prepMinutes}, cookMinutes = ${input.cookMinutes},
            ingredients = ${JSON.stringify(input.ingredients)}, steps = ${serializeSteps(input)},
            tags = ${JSON.stringify(input.tags)}, seasons = ${JSON.stringify(input.seasons)}, notes = ${input.notes},
            nutrition = ${input.nutrition === null ? null : JSON.stringify(input.nutrition)}, updatedAt = ${now}
          WHERE id = ${id} RETURNING id
        `.pipe(Effect.orDie)
        if (updated.length === 0) return yield* notFound
        // Photos of deleted steps are dropped with them.
        const kept = input.steps.map((step) => step.id)
        yield* (
          kept.length === 0
            ? sql`DELETE FROM step_photos WHERE recipeId = ${id}`
            : sql`DELETE FROM step_photos WHERE recipeId = ${id} AND NOT (${sql.in("stepId", kept)})`
        ).pipe(Effect.orDie)
        return yield* get(id)
      })

      const remove = Effect.fn("Recipes.remove")(function* (id: RecipeId) {
        const removed = yield* sql`DELETE FROM recipes WHERE id = ${id} RETURNING id`.pipe(Effect.orDie)
        if (removed.length === 0) return yield* notFound
      })

      const getPhoto = Effect.fn("Recipes.getPhoto")(function* (id: RecipeId) {
        const row = yield* selectPhoto(id).pipe(Effect.orDie)
        if (Option.isNone(row)) return yield* notFound
        return { data: row.value.data, version: row.value.updatedAt }
      })

      // A failed generation never fails the request: the list falls back to the full photo, which is regenerated on
      // the next thumbnail request.
      const thumbnailOrNull = Effect.fnUntraced(function* (label: string, bytes: Uint8Array) {
        return yield* makeThumbnail(bytes).pipe(
          Effect.catch((error) =>
            Effect.logWarning(
              `Thumbnail generation failed for ${label}: ${error.cause instanceof Error ? error.cause.message : "unknown error"}`
            ).pipe(Effect.as(null))
          )
        )
      })

      const getThumbnail = Effect.fn("Recipes.getThumbnail")(function* (id: RecipeId) {
        const row = yield* selectThumbnail(id).pipe(Effect.orDie)
        if (Option.isNone(row)) return yield* notFound
        const { data, thumb, updatedAt } = row.value
        if (thumb !== null) return { data: thumb, version: updatedAt }
        const made = yield* thumbnailOrNull(`recipe ${id}`, data)
        if (made === null) return { data, version: updatedAt }
        // Only while the photo is still the one the thumbnail was made from.
        yield* sql`UPDATE photos SET thumb = ${made} WHERE recipeId = ${id} AND updatedAt = ${updatedAt}`.pipe(Effect.orDie)
        return { data: made, version: updatedAt }
      })

      const writePhoto = Effect.fnUntraced(function* (id: RecipeId, bytes: Uint8Array, thumb: Uint8Array | null) {
        const now = yield* Clock.currentTimeMillis
        yield* sql`
          INSERT INTO photos (recipeId, data, thumb, updatedAt) VALUES (${id}, ${bytes}, ${thumb}, ${now})
          ON CONFLICT(recipeId) DO UPDATE SET data = excluded.data, thumb = excluded.thumb, updatedAt = excluded.updatedAt
        `
      })

      const writeStepPhoto = Effect.fnUntraced(function* (id: RecipeId, stepId: string, bytes: Uint8Array) {
        const now = yield* Clock.currentTimeMillis
        yield* sql`
          INSERT INTO step_photos (recipeId, stepId, data, updatedAt) VALUES (${id}, ${stepId}, ${bytes}, ${now})
          ON CONFLICT(recipeId, stepId) DO UPDATE SET data = excluded.data, updatedAt = excluded.updatedAt
        `
      })

      const validatePhoto = (bytes: Uint8Array) =>
        !isJpeg(bytes) || bytes.length > MAX_PHOTO_BYTES ? Effect.fail(new InvalidPhoto(errorFields("invalidPhoto"))) : Effect.void

      const setPhoto = Effect.fn("Recipes.setPhoto")(function* (id: RecipeId, bytes: Uint8Array) {
        yield* validatePhoto(bytes)
        yield* get(id)
        const thumb = yield* thumbnailOrNull(`recipe ${id}`, bytes)
        yield* writePhoto(id, bytes, thumb).pipe(Effect.orDie)
        return yield* get(id)
      })

      const removePhoto = Effect.fn("Recipes.removePhoto")(function* (id: RecipeId) {
        yield* get(id)
        yield* sql`DELETE FROM photos WHERE recipeId = ${id}`.pipe(Effect.orDie)
        return yield* get(id)
      })

      const requireStep = Effect.fnUntraced(function* (id: RecipeId, stepId: string) {
        const recipe = yield* get(id)
        if (!recipe.steps.some((step) => step.id === stepId)) {
          return yield* new NotFound(errorFields("stepNotFound"))
        }
      })

      const getStepPhoto = Effect.fn("Recipes.getStepPhoto")(function* (id: RecipeId, stepId: string) {
        const row = yield* selectStepPhoto({ id, stepId }).pipe(Effect.orDie)
        if (Option.isNone(row)) return yield* new NotFound(errorFields("photoNotFound"))
        return { data: row.value.data, version: row.value.updatedAt }
      })

      const setStepPhoto = Effect.fn("Recipes.setStepPhoto")(function* (id: RecipeId, stepId: string, bytes: Uint8Array) {
        yield* validatePhoto(bytes)
        yield* requireStep(id, stepId)
        yield* writeStepPhoto(id, stepId, bytes).pipe(Effect.orDie)
        return yield* get(id)
      })

      const removeStepPhoto = Effect.fn("Recipes.removeStepPhoto")(function* (id: RecipeId, stepId: string) {
        yield* requireStep(id, stepId)
        yield* sql`DELETE FROM step_photos WHERE recipeId = ${id} AND stepId = ${stepId}`.pipe(Effect.orDie)
        return yield* get(id)
      })

      const importAll = Effect.fn("Recipes.importAll")(function* (bundles: ReadonlyArray<RecipeBundle>, userId: UserId) {
        for (const bundle of bundles) {
          if (bundle.photo !== null) yield* validatePhoto(bundle.photo)
          for (const photo of bundle.stepPhotos.values()) yield* validatePhoto(photo)
        }
        // Made one at a time before the transaction, so decoding never holds the database.
        const thumbs = yield* Effect.forEach(bundles, (bundle) =>
          bundle.photo === null ? Effect.succeed(null) : thumbnailOrNull(`imported recipe "${bundle.input.title}"`, bundle.photo)
        )
        return yield* sql
          .withTransaction(
            Effect.forEach(bundles, (bundle, index) =>
              Effect.gen(function* () {
                const id = yield* insertRecipe(bundle.input, userId)
                if (bundle.photo !== null) yield* writePhoto(id, bundle.photo, thumbs[index]!)
                for (const step of bundle.input.steps) {
                  const photo = bundle.stepPhotos.get(step.id)
                  if (photo !== undefined) yield* writeStepPhoto(id, step.id, photo)
                }
                return id
              })
            )
          )
          .pipe(Effect.orDie)
      })

      return Recipes.of({
        list,
        tags,
        get,
        create,
        update,
        remove,
        getPhoto,
        getThumbnail,
        setPhoto,
        removePhoto,
        getStepPhoto,
        setStepPhoto,
        removeStepPhoto,
        importAll
      })
    })
  )
}
