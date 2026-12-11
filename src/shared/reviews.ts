import { Schema } from "effect"
import { Text } from "./fields.ts"
import { RecipeId } from "./recipes.ts"
import { UserId } from "./users.ts"

export const ReviewId = Schema.String.pipe(Schema.brand("ReviewId"))
export type ReviewId = typeof ReviewId.Type

export const Rating = Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 5 }))

export class ReviewInput extends Schema.Class<ReviewInput>("ReviewInput")({
  rating: Rating,
  comment: Text(2000)
}) {}

export class Review extends Schema.Class<Review>("Review")({
  id: ReviewId,
  recipeId: RecipeId,
  // Null once the reviewer's account is deleted, like authorName.
  userId: Schema.NullOr(UserId),
  authorName: Schema.NullOr(Schema.String),
  rating: Rating,
  comment: Schema.String,
  createdAt: Schema.String,
  updatedAt: Schema.String
}) {}
