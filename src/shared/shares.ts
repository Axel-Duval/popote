import { Schema } from "effect"
import { Recipe, RecipeId } from "./recipes.ts"

export const ShareId = Schema.String.pipe(Schema.brand("ShareId"))
export type ShareId = typeof ShareId.Type

export class SharedRecipe extends Schema.Class<SharedRecipe>("SharedRecipe")({
  title: Recipe.fields.title,
  description: Recipe.fields.description,
  servings: Recipe.fields.servings,
  prepMinutes: Recipe.fields.prepMinutes,
  cookMinutes: Recipe.fields.cookMinutes,
  ingredients: Recipe.fields.ingredients,
  steps: Recipe.fields.steps,
  tags: Recipe.fields.tags,
  seasons: Recipe.fields.seasons,
  nutrition: Recipe.fields.nutrition,
  hasPhoto: Schema.Boolean
}) {}

export class Share extends Schema.Class<Share>("Share")({
  id: ShareId,
  recipeId: RecipeId,
  token: Schema.String,
  createdAt: Schema.String
}) {}
