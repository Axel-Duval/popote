import { Schema } from "effect"
import { NonEmptyText, Text } from "./fields.ts"
import { SEASONS } from "./seasons.ts"

export const RecipeId = Schema.String.pipe(Schema.brand("RecipeId"))
export type RecipeId = typeof RecipeId.Type

const NonNegative = Schema.Number.check(Schema.isGreaterThanOrEqualTo(0), Schema.isFinite())
const Minutes = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100_000 }))

export class Ingredient extends Schema.Class<Ingredient>("Ingredient")({
  quantity: Schema.NullOr(NonNegative),
  unit: Text(30),
  name: NonEmptyText(200),
  note: Text(200),
  // Ciqual food used to compute nutrition, chosen or confirmed by the cook.
  foodCode: Schema.optional(Schema.NullOr(Schema.Int)),
  // Weight of the whole quantity when it cannot be derived from the unit (pieces, slices…).
  grams: Schema.optional(Schema.NullOr(NonNegative))
}) {}

export class Nutrition extends Schema.Class<Nutrition>("Nutrition")({
  kcal: Schema.NullOr(NonNegative),
  proteinG: Schema.NullOr(NonNegative),
  carbsG: Schema.NullOr(NonNegative),
  fatG: Schema.NullOr(NonNegative)
}) {}

export const Season = Schema.Literals(SEASONS)

export const StepId = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_-]{1,64}$/))

export class StepInput extends Schema.Class<StepInput>("StepInput")({
  id: StepId,
  text: NonEmptyText(5000)
}) {}

export class Step extends Schema.Class<Step>("Step")({
  id: StepId,
  text: Schema.String,
  photoVersion: Schema.NullOr(Schema.Int)
}) {}

export class RecipeInput extends Schema.Class<RecipeInput>("RecipeInput")({
  title: NonEmptyText(200),
  description: Text(2000),
  servings: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1000 })),
  prepMinutes: Schema.NullOr(Minutes),
  cookMinutes: Schema.NullOr(Minutes),
  ingredients: Schema.Array(Ingredient).check(Schema.isMaxLength(200)),
  steps: Schema.Array(StepInput).check(Schema.isMaxLength(200)),
  tags: Schema.Array(NonEmptyText(40)).check(Schema.isMaxLength(30)),
  seasons: Schema.Array(Season).check(Schema.isMaxLength(4)),
  notes: Text(10_000),
  nutrition: Schema.NullOr(Nutrition)
}) {}

export class RatingSummary extends Schema.Class<RatingSummary>("RatingSummary")({
  average: Schema.Number,
  count: Schema.Int
}) {}

export class Recipe extends Schema.Class<Recipe>("Recipe")({
  ...RecipeInput.fields,
  steps: Schema.Array(Step),
  id: RecipeId,
  photoVersion: Schema.NullOr(Schema.Int),
  createdBy: Schema.NullOr(Schema.String),
  // Display name of the author, null once their account is deleted.
  authorName: Schema.NullOr(Schema.String),
  // Null until someone rates the recipe.
  rating: Schema.NullOr(RatingSummary),
  createdAt: Schema.String,
  updatedAt: Schema.String
}) {}
