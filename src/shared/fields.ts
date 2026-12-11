import { Schema } from "effect"

// Length-bounded strings shared by the input schemas of every feature.
export const Text = (max: number) => Schema.String.check(Schema.isMaxLength(max))
export const NonEmptyText = (max: number) => Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(max))
