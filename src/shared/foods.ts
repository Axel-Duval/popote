import { Schema } from "effect"
import { Text } from "./fields.ts"

// One entry of the Ciqual table, values per 100 g, null when not measured.
export class Food extends Schema.Class<Food>("Food")({
  code: Schema.Int,
  name: Schema.String,
  kcal: Schema.NullOr(Schema.Number),
  proteinG: Schema.NullOr(Schema.Number),
  carbsG: Schema.NullOr(Schema.Number),
  fatG: Schema.NullOr(Schema.Number)
}) {}

export class FoodLookupInput extends Schema.Class<FoodLookupInput>("FoodLookupInput")({
  codes: Schema.Array(Schema.Int).check(Schema.isMaxLength(200))
}) {}

export class FoodMatchInput extends Schema.Class<FoodMatchInput>("FoodMatchInput")({
  names: Schema.Array(Text(200)).check(Schema.isMaxLength(200))
}) {}

export class FoodMatchResult extends Schema.Class<FoodMatchResult>("FoodMatchResult")({
  // Same order as the names sent; null when no food fits.
  foods: Schema.Array(Schema.NullOr(Food))
}) {}
