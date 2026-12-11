import { Schema } from "effect"
import { NonEmptyText } from "./fields.ts"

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

const Username = Schema.String.check(
  Schema.isPattern(/^[a-z0-9._-]{2,32}$/, { message: "2 to 32 characters: a-z, 0-9, dot, hyphen, underscore" })
)
const Password = Schema.String.check(Schema.isMinLength(8), Schema.isMaxLength(200))

export class SetupInput extends Schema.Class<SetupInput>("SetupInput")({
  username: Username,
  displayName: NonEmptyText(60),
  password: Password
}) {}

export class LoginInput extends Schema.Class<LoginInput>("LoginInput")({
  username: Schema.String.check(Schema.isMaxLength(64)),
  password: Schema.String.check(Schema.isMaxLength(200))
}) {}

export class CreateUserInput extends Schema.Class<CreateUserInput>("CreateUserInput")({
  username: Username,
  displayName: NonEmptyText(60),
  password: Password,
  role: Role
}) {}

export class ChangePasswordInput extends Schema.Class<ChangePasswordInput>("ChangePasswordInput")({
  currentPassword: Schema.String.check(Schema.isMaxLength(200)),
  newPassword: Password
}) {}

export class ResetPasswordInput extends Schema.Class<ResetPasswordInput>("ResetPasswordInput")({
  newPassword: Password
}) {}

export class AuthStatus extends Schema.Class<AuthStatus>("AuthStatus")({
  needsSetup: Schema.Boolean
}) {}
