import { Context, Schema } from "effect"
import { HttpApi, HttpApiEndpoint, HttpApiGroup, HttpApiMiddleware, HttpApiSchema, HttpApiSecurity, OpenApi } from "effect/http-api"
import {
  AiStatus,
  AiUsageReport,
  DescribeInput,
  DescribeResult,
  ImproveRecipeInput,
  ImproveRecipeResult,
  ImproveStepInput,
  ImprovedText,
  SuggestInput,
  SuggestResult
} from "./ai.ts"
import { Backup, ImportResult } from "./backup.ts"
import {
  AiFailed,
  AiNotConfigured,
  Conflict,
  Forbidden,
  ImportFailed,
  InvalidPhoto,
  NotFound,
  TooManyAttempts,
  Unauthorized
} from "./errors.ts"
import { Food, FoodLookupInput, FoodMatchInput, FoodMatchResult } from "./foods.ts"
import { ImportRecipeInput, ImportUrlInput, ImportedRecipe, UrlImport } from "./importing.ts"
import { Recipe, RecipeId, RecipeInput, StepId } from "./recipes.ts"
import { Review, ReviewId, ReviewInput } from "./reviews.ts"
import { Share, ShareId, SharedRecipe } from "./shares.ts"
import { AuthStatus, ChangePasswordInput, CreateUserInput, LoginInput, ResetPasswordInput, SetupInput, User, UserId } from "./users.ts"

export class CurrentUser extends Context.Service<CurrentUser, User>()("popote/CurrentUser") {}

export const SESSION_COOKIE = "hc_session"

export class Authorization extends HttpApiMiddleware.Service<
  Authorization,
  {
    provides: CurrentUser
    requires: never
  }
>()("popote/Authorization", {
  security: { session: HttpApiSecurity.apiKey({ key: SESSION_COOKIE, in: "cookie" }) },
  error: Unauthorized
}) {}

const Jpeg = Schema.Uint8Array.pipe(HttpApiSchema.asUint8Array({ contentType: "image/jpeg" }))

export const AuthApi = HttpApiGroup.make("auth")
  .add(
    HttpApiEndpoint.get("status", "/status", { success: AuthStatus }),
    HttpApiEndpoint.post("setup", "/setup", {
      payload: SetupInput,
      success: User,
      error: Conflict
    }),
    HttpApiEndpoint.post("login", "/login", {
      payload: LoginInput,
      success: User,
      error: [Unauthorized, TooManyAttempts]
    })
  )
  .prefix("/api/auth")

export const SessionApi = HttpApiGroup.make("session")
  .add(
    HttpApiEndpoint.get("me", "/me", { success: User }),
    HttpApiEndpoint.post("logout", "/logout", { success: HttpApiSchema.NoContent }),
    HttpApiEndpoint.post("changePassword", "/password", {
      payload: ChangePasswordInput,
      success: HttpApiSchema.NoContent,
      error: Unauthorized
    })
  )
  .middleware(Authorization)
  .prefix("/api/auth")

export const UsersApi = HttpApiGroup.make("users")
  .add(
    HttpApiEndpoint.get("list", "/", { success: Schema.Array(User), error: Forbidden }),
    HttpApiEndpoint.post("create", "/", {
      payload: CreateUserInput,
      success: User,
      error: [Forbidden, Conflict]
    }),
    HttpApiEndpoint.post("resetPassword", "/:id/password", {
      params: { id: UserId },
      payload: ResetPasswordInput,
      success: HttpApiSchema.NoContent,
      error: [Forbidden, NotFound]
    }),
    HttpApiEndpoint.delete("remove", "/:id", {
      params: { id: UserId },
      success: HttpApiSchema.NoContent,
      error: [Forbidden, NotFound, Conflict]
    })
  )
  .middleware(Authorization)
  .prefix("/api/users")

export const RecipesApi = HttpApiGroup.make("recipes")
  .add(
    HttpApiEndpoint.get("list", "/", { success: Schema.Array(Recipe) }),
    HttpApiEndpoint.get("get", "/:id", {
      params: { id: RecipeId },
      success: Recipe,
      error: NotFound
    }),
    HttpApiEndpoint.post("create", "/", { payload: RecipeInput, success: Recipe }),
    // Reads a recipe page from another site, to pre-fill the form; nothing is saved.
    HttpApiEndpoint.post("importUrl", "/import-url", {
      payload: ImportUrlInput,
      success: UrlImport,
      error: ImportFailed
    }),
    HttpApiEndpoint.put("update", "/:id", {
      params: { id: RecipeId },
      payload: RecipeInput,
      success: Recipe,
      error: NotFound
    }),
    HttpApiEndpoint.delete("remove", "/:id", {
      params: { id: RecipeId },
      success: HttpApiSchema.NoContent,
      error: NotFound
    }),
    HttpApiEndpoint.get("getPhoto", "/:id/photo", {
      params: { id: RecipeId },
      success: Jpeg,
      error: NotFound
    }),
    HttpApiEndpoint.get("getThumbnail", "/:id/thumbnail", {
      params: { id: RecipeId },
      success: Jpeg,
      error: NotFound
    }),
    HttpApiEndpoint.put("setPhoto", "/:id/photo", {
      params: { id: RecipeId },
      payload: Jpeg,
      success: Recipe,
      error: [NotFound, InvalidPhoto]
    }),
    HttpApiEndpoint.delete("removePhoto", "/:id/photo", {
      params: { id: RecipeId },
      success: Recipe,
      error: NotFound
    }),
    HttpApiEndpoint.get("getStepPhoto", "/:id/steps/:stepId/photo", {
      params: { id: RecipeId, stepId: StepId },
      success: Jpeg,
      error: NotFound
    }),
    HttpApiEndpoint.put("setStepPhoto", "/:id/steps/:stepId/photo", {
      params: { id: RecipeId, stepId: StepId },
      payload: Jpeg,
      success: Recipe,
      error: [NotFound, InvalidPhoto]
    }),
    HttpApiEndpoint.delete("removeStepPhoto", "/:id/steps/:stepId/photo", {
      params: { id: RecipeId, stepId: StepId },
      success: Recipe,
      error: NotFound
    }),
    HttpApiEndpoint.get("listShares", "/:id/shares", {
      params: { id: RecipeId },
      success: Schema.Array(Share),
      error: NotFound
    }),
    HttpApiEndpoint.post("createShare", "/:id/shares", {
      params: { id: RecipeId },
      success: Share,
      error: NotFound
    }),
    HttpApiEndpoint.delete("revokeShare", "/shares/:shareId", {
      params: { shareId: ShareId },
      success: HttpApiSchema.NoContent,
      error: NotFound
    }),
    HttpApiEndpoint.get("listReviews", "/:id/reviews", {
      params: { id: RecipeId },
      success: Schema.Array(Review),
      error: NotFound
    }),
    HttpApiEndpoint.put("saveReview", "/:id/reviews", {
      params: { id: RecipeId },
      payload: ReviewInput,
      success: Review,
      error: NotFound
    }),
    HttpApiEndpoint.delete("removeReview", "/reviews/:reviewId", {
      params: { reviewId: ReviewId },
      success: HttpApiSchema.NoContent,
      error: [NotFound, Forbidden]
    })
  )
  .middleware(Authorization)
  .prefix("/api/recipes")

export const SharedApi = HttpApiGroup.make("shared")
  .add(
    HttpApiEndpoint.get("get", "/:token", {
      params: { token: Schema.String },
      success: SharedRecipe,
      error: NotFound
    }),
    HttpApiEndpoint.get("getPhoto", "/:token/photo", {
      params: { token: Schema.String },
      success: Jpeg,
      error: NotFound
    }),
    HttpApiEndpoint.get("getStepPhoto", "/:token/steps/:stepId/photo", {
      params: { token: Schema.String, stepId: StepId },
      success: Jpeg,
      error: NotFound
    })
  )
  .prefix("/api/shared")

export const DataApi = HttpApiGroup.make("data")
  .add(
    HttpApiEndpoint.get("export", "/export", { success: Backup }),
    HttpApiEndpoint.post("import", "/import", { payload: Backup, success: ImportResult, error: InvalidPhoto })
  )
  .middleware(Authorization)
  .prefix("/api/data")

export const AiApi = HttpApiGroup.make("ai")
  .add(
    HttpApiEndpoint.get("status", "/status", { success: AiStatus }),
    HttpApiEndpoint.get("usage", "/usage", { success: AiUsageReport, error: Forbidden }),
    HttpApiEndpoint.post("improveStep", "/improve-step", {
      payload: ImproveStepInput,
      success: ImprovedText,
      error: [AiNotConfigured, AiFailed]
    }),
    HttpApiEndpoint.post("improveRecipe", "/improve-recipe", {
      payload: ImproveRecipeInput,
      success: ImproveRecipeResult,
      error: [AiNotConfigured, AiFailed]
    }),
    HttpApiEndpoint.post("describe", "/describe", {
      payload: DescribeInput,
      success: DescribeResult,
      error: [AiNotConfigured, AiFailed]
    }),
    HttpApiEndpoint.post("suggest", "/suggest", {
      payload: SuggestInput,
      success: SuggestResult,
      error: [AiNotConfigured, AiFailed]
    }),
    HttpApiEndpoint.post("importRecipe", "/import-recipe", {
      payload: ImportRecipeInput,
      success: ImportedRecipe,
      error: [AiNotConfigured, AiFailed]
    })
  )
  .middleware(Authorization)
  .prefix("/api/ai")

export const SystemApi = HttpApiGroup.make("system")
  .add(HttpApiEndpoint.get("health", "/health", { success: HttpApiSchema.NoContent }))
  .prefix("/api")

// Ciqual food composition table, used to compute nutrition from ingredients.
export const FoodsApi = HttpApiGroup.make("foods")
  .add(
    HttpApiEndpoint.get("search", "/", { query: { q: Schema.String.check(Schema.isMaxLength(200)) }, success: Schema.Array(Food) }),
    HttpApiEndpoint.post("lookup", "/lookup", { payload: FoodLookupInput, success: Schema.Array(Food) }),
    HttpApiEndpoint.post("match", "/match", { payload: FoodMatchInput, success: FoodMatchResult })
  )
  .middleware(Authorization)
  .prefix("/api/foods")

export class Api extends HttpApi.make("popote")
  .add(AuthApi, SessionApi, UsersApi, RecipesApi, SharedApi, DataApi, AiApi, FoodsApi, SystemApi)
  .annotateMerge(OpenApi.annotations({ title: "Popote" })) {}
