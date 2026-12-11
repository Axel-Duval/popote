import { Schema } from "effect"
import { BACKUP_FORMAT } from "./backupFormat.ts"
import { Text } from "./fields.ts"
import { RecipeInput, StepInput } from "./recipes.ts"
import { Rating } from "./reviews.ts"

export class ExportedStep extends Schema.Class<ExportedStep>("ExportedStep")({
  ...StepInput.fields,
  photo: Schema.NullOr(Schema.Uint8ArrayFromBase64)
}) {}

export class ExportedReview extends Schema.Class<ExportedReview>("ExportedReview")({
  // Accounts are not exported: the reviewer is matched by username on import, null for a deleted account.
  username: Schema.NullOr(Schema.String),
  rating: Rating,
  comment: Text(2000),
  createdAt: Schema.String,
  updatedAt: Schema.String
}) {}

export class ExportedRecipe extends Schema.Class<ExportedRecipe>("ExportedRecipe")({
  ...RecipeInput.fields,
  steps: Schema.Array(ExportedStep).check(Schema.isMaxLength(200)),
  photo: Schema.NullOr(Schema.Uint8ArrayFromBase64),
  reviews: Schema.Array(ExportedReview).check(Schema.isMaxLength(1000))
}) {}

export class Backup extends Schema.Class<Backup>("Backup")({
  format: Schema.Literal(BACKUP_FORMAT),
  exportedAt: Schema.String,
  recipes: Schema.Array(ExportedRecipe)
}) {}

export class ImportResult extends Schema.Class<ImportResult>("ImportResult")({
  imported: Schema.Int
}) {}
