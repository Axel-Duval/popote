import { Schema } from "effect"

export const UserId = Schema.String.pipe(Schema.brand("UserId"))
export type UserId = typeof UserId.Type

export const Role = Schema.Literals(["admin", "member"])
export type Role = typeof Role.Type

export class User extends Schema.Class<User>("User")({
  id: UserId,
  username: Schema.String,
  displayName: Schema.String,
  role: Role,
  createdAt: Schema.String
}) {}

export class SetRoleInput extends Schema.Class<SetRoleInput>("SetRoleInput")({
  role: Role
}) {}
