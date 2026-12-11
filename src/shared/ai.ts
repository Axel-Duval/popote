import { Schema } from "effect"
import { NonEmptyText, Text } from "./fields.ts"
import { LOCALES } from "./locale.ts"
import { Season } from "./recipes.ts"

export class AiStatus extends Schema.Class<AiStatus>("AiStatus")({
  configured: Schema.Boolean
}) {}

export const AiFeature = Schema.Literals(["improveStep", "improveRecipe", "describe", "suggest", "importRecipe", "matchFoods"])
export type AiFeature = typeof AiFeature.Type

const TokenCountFields = {
  calls: Schema.Int,
  inputTokens: Schema.Int,
  // Includes the model's thinking tokens, billed as output.
  outputTokens: Schema.Int
}

export class TokenCount extends Schema.Class<TokenCount>("TokenCount")(TokenCountFields) {}

// AI token consumption, by period and over the last 30 days by day, feature and person. Days are UTC.
export class AiUsageReport extends Schema.Class<AiUsageReport>("AiUsageReport")({
  lastDay: TokenCount,
  lastMonth: TokenCount,
  total: TokenCount,
  days: Schema.Array(Schema.Struct({ date: Schema.String, ...TokenCountFields })),
  byFeature: Schema.Array(Schema.Struct({ feature: AiFeature, ...TokenCountFields })),
  // displayName is null for deleted accounts.
  byUser: Schema.Array(Schema.Struct({ displayName: Schema.NullOr(Schema.String), ...TokenCountFields }))
}) {}

// Interface language of the person asking: the model writes its answer in it.
export const AiLocale = Schema.Literals(LOCALES)

export const AiMode = Schema.Literals(["correct", "rewrite"])
export type AiMode = typeof AiMode.Type

export class ImproveStepInput extends Schema.Class<ImproveStepInput>("ImproveStepInput")({
  locale: AiLocale,
  text: NonEmptyText(5000),
  mode: AiMode,
  // Ingredient names of the recipe, so the step can reuse them verbatim.
  ingredients: Schema.optional(Schema.Array(Text(200)).check(Schema.isMaxLength(200)))
}) {}

export class ImprovedText extends Schema.Class<ImprovedText>("ImprovedText")({
  text: Schema.String
}) {}

export class IngredientText extends Schema.Class<IngredientText>("IngredientText")({
  name: Text(200),
  note: Text(200)
}) {}

export class ImproveRecipeInput extends Schema.Class<ImproveRecipeInput>("ImproveRecipeInput")({
  locale: AiLocale,
  mode: AiMode,
  ingredients: Schema.Array(IngredientText).check(Schema.isMaxLength(200)),
  steps: Schema.Array(Text(5000)).check(Schema.isMaxLength(200))
}) {}

export class ImproveRecipeResult extends Schema.Class<ImproveRecipeResult>("ImproveRecipeResult")({
  ingredients: Schema.Array(IngredientText),
  steps: Schema.Array(Schema.String)
}) {}

export class DescribeInput extends Schema.Class<DescribeInput>("DescribeInput")({
  locale: AiLocale,
  title: NonEmptyText(200),
  ingredients: Schema.Array(Text(200)).check(Schema.isMaxLength(200)),
  steps: Schema.Array(Text(5000)).check(Schema.isMaxLength(200))
}) {}

export class DescribeResult extends Schema.Class<DescribeResult>("DescribeResult")({
  description: Schema.String
}) {}

export class SuggestInput extends Schema.Class<SuggestInput>("SuggestInput")({
  locale: AiLocale,
  title: NonEmptyText(200),
  description: Text(2000),
  ingredients: Schema.Array(Text(200)).check(Schema.isMaxLength(200)),
  steps: Schema.Array(Text(5000)).check(Schema.isMaxLength(200))
}) {}

export class SuggestResult extends Schema.Class<SuggestResult>("SuggestResult")({
  tags: Schema.Array(Schema.String),
  seasons: Schema.Array(Season)
}) {}
