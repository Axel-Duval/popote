import { Schema } from "effect"
import { AiLocale } from "./ai.ts"
import { NonEmptyText, Text } from "./fields.ts"
import { Ingredient, Nutrition, Season } from "./recipes.ts"

export class ImportRecipeInput extends Schema.Class<ImportRecipeInput>("ImportRecipeInput")({
  locale: AiLocale,
  text: Schema.NullOr(Text(30_000)),
  // Base64 JPEG, resized by the browser before upload.
  image: Schema.NullOr(Text(12_000_000)),
  // Base64 PDF; providers accept roughly 20-30 MB of inline data per request (Gemini about 20 MB).
  pdf: Schema.optional(Schema.NullOr(Text(20_000_000)))
}) {}

export class ImportedRecipe extends Schema.Class<ImportedRecipe>("ImportedRecipe")({
  title: Schema.String,
  description: Schema.String,
  servings: Schema.Int,
  prepMinutes: Schema.NullOr(Schema.Int),
  cookMinutes: Schema.NullOr(Schema.Int),
  ingredients: Schema.Array(Ingredient),
  steps: Schema.Array(Schema.String),
  tags: Schema.Array(Schema.String),
  seasons: Schema.Array(Season),
  nutrition: Schema.NullOr(Nutrition)
}) {}

export class ImportUrlInput extends Schema.Class<ImportUrlInput>("ImportUrlInput")({
  locale: AiLocale,
  url: NonEmptyText(2000)
}) {}

// Picture as published by the site (any image type); the browser converts it to JPEG like a picked photo.
export class ImportedPhoto extends Schema.Class<ImportedPhoto>("ImportedPhoto")({
  contentType: Schema.String,
  base64: Schema.String
}) {}

export class UrlImport extends Schema.Class<UrlImport>("UrlImport")({
  recipe: ImportedRecipe,
  // Address of the page after redirects.
  sourceUrl: Schema.String,
  photo: Schema.NullOr(ImportedPhoto)
}) {}
