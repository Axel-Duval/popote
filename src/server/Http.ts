import { Context, Duration, Effect, Layer, Redacted } from "effect"
import { HttpApiBuilder } from "effect/http-api"
import { Api, Authorization, CurrentUser } from "../shared/api.ts"
import { AiStatus } from "../shared/ai.ts"
import { ImportResult } from "../shared/backup.ts"
import { errorFields, Forbidden, Unauthorized } from "../shared/errors.ts"
import type { Recipe } from "../shared/recipes.ts"
import { SharedRecipe } from "../shared/shares.ts"
import { AuthStatus } from "../shared/users.ts"
import { Ai } from "./Ai.ts"
import { AiUsage } from "./AiUsage.ts"
import { Auth, SESSION_TTL_MS } from "./Auth.ts"
import { Backups } from "./Backups.ts"
import { Foods } from "./Foods.ts"
import { photoResponse } from "./PhotoResponse.ts"
import { RecipeImport } from "./RecipeImport.ts"
import { Recipes } from "./Recipes.ts"
import { Reviews } from "./Reviews.ts"
import { Shares } from "./Shares.ts"
import { Users } from "./Users.ts"

export class Settings extends Context.Service<
  Settings,
  {
    readonly secureCookies: boolean
  }
>()("popote/server/Settings") {}

export const AuthorizationLive = Layer.effect(
  Authorization,
  Effect.gen(function* () {
    const auth = yield* Auth
    return Authorization.of({
      session: Effect.fn(function* (httpEffect, { credential }) {
        const user = yield* auth.resolve(Redacted.value(credential))
        return yield* Effect.provideService(httpEffect, CurrentUser, user)
      })
    })
  })
)

const requireAdmin = Effect.gen(function* () {
  const user = yield* CurrentUser
  if (user.role !== "admin") {
    return yield* new Forbidden(errorFields("adminOnly"))
  }
  return user
})

const makeSessionCookieSetter = Effect.gen(function* () {
  const { secureCookies } = yield* Settings
  return (token: string, maxAge: Duration.Duration) =>
    HttpApiBuilder.securitySetCookie(Authorization.security.session, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: secureCookies,
      path: "/",
      maxAge
    })
})

const AuthHandlers = HttpApiBuilder.group(
  Api,
  "auth",
  Effect.fnUntraced(function* (handlers) {
    const users = yield* Users
    const auth = yield* Auth
    const setSessionCookie = yield* makeSessionCookieSetter
    return handlers
      .handle("status", () => users.hasAny.pipe(Effect.map((hasAny) => new AuthStatus({ needsSetup: !hasAny }))))
      .handle(
        "setup",
        Effect.fn(function* ({ payload }) {
          const user = yield* users.createInitialAdmin(payload)
          const token = yield* auth.startSession(user.id)
          yield* setSessionCookie(token, Duration.millis(SESSION_TTL_MS))
          return user
        })
      )
      .handle(
        "login",
        Effect.fn(function* ({ payload }) {
          const { token, user } = yield* auth.login(payload.username, payload.password)
          yield* setSessionCookie(token, Duration.millis(SESSION_TTL_MS))
          return user
        })
      )
  })
)

const SessionHandlers = HttpApiBuilder.group(
  Api,
  "session",
  Effect.fnUntraced(function* (handlers) {
    const users = yield* Users
    const auth = yield* Auth
    const setSessionCookie = yield* makeSessionCookieSetter
    return handlers
      .handle("me", () => CurrentUser)
      .handle(
        "logout",
        Effect.fn(function* () {
          const token = yield* HttpApiBuilder.securityDecode(Authorization.security.session)
          yield* auth.revoke(Redacted.value(token))
          yield* setSessionCookie("", Duration.zero)
        })
      )
      .handle(
        "changePassword",
        Effect.fn(function* ({ payload }) {
          const user = yield* CurrentUser
          const valid = yield* users.verifyPassword(user.id, payload.currentPassword)
          if (!valid) {
            return yield* new Unauthorized(errorFields("wrongPassword"))
          }
          yield* users.setPassword(user.id, payload.newPassword).pipe(Effect.orDie)
          // Changing the password revokes every session, so the current one is renewed.
          const token = yield* auth.startSession(user.id)
          yield* setSessionCookie(token, Duration.millis(SESSION_TTL_MS))
        })
      )
  })
)

const UsersHandlers = HttpApiBuilder.group(
  Api,
  "users",
  Effect.fnUntraced(function* (handlers) {
    const users = yield* Users
    return handlers
      .handle(
        "list",
        Effect.fn(function* () {
          yield* requireAdmin
          return yield* users.list
        })
      )
      .handle(
        "create",
        Effect.fn(function* ({ payload }) {
          yield* requireAdmin
          return yield* users.create(payload)
        })
      )
      .handle(
        "resetPassword",
        Effect.fn(function* ({ params, payload }) {
          yield* requireAdmin
          yield* users.setPassword(params.id, payload.newPassword)
        })
      )
      .handle(
        "remove",
        Effect.fn(function* ({ params }) {
          const admin = yield* requireAdmin
          yield* users.remove(params.id, admin.id)
        })
      )
  })
)

const RecipesHandlers = HttpApiBuilder.group(
  Api,
  "recipes",
  Effect.fnUntraced(function* (handlers) {
    const recipes = yield* Recipes
    const shares = yield* Shares
    const reviews = yield* Reviews
    const recipeImport = yield* RecipeImport
    return handlers
      .handle("list", () => recipes.list)
      .handle("get", ({ params }) => recipes.get(params.id))
      .handle(
        "create",
        Effect.fn(function* ({ payload }) {
          const user = yield* CurrentUser
          return yield* recipes.create(payload, user.id)
        })
      )
      .handle("importUrl", ({ payload }) => recipeImport.fromUrl(payload.url, payload.locale))
      .handle("update", ({ params, payload }) => recipes.update(params.id, payload))
      .handle("remove", ({ params }) => recipes.remove(params.id))
      .handle(
        "getPhoto",
        Effect.fn(function* ({ params }) {
          return yield* photoResponse(yield* recipes.getPhoto(params.id))
        })
      )
      .handle(
        "getThumbnail",
        Effect.fn(function* ({ params }) {
          return yield* photoResponse(yield* recipes.getThumbnail(params.id))
        })
      )
      .handle("setPhoto", ({ params, payload }) => recipes.setPhoto(params.id, payload))
      .handle("removePhoto", ({ params }) => recipes.removePhoto(params.id))
      .handle(
        "getStepPhoto",
        Effect.fn(function* ({ params }) {
          return yield* photoResponse(yield* recipes.getStepPhoto(params.id, params.stepId))
        })
      )
      .handle("setStepPhoto", ({ params, payload }) => recipes.setStepPhoto(params.id, params.stepId, payload))
      .handle("removeStepPhoto", ({ params }) => recipes.removeStepPhoto(params.id, params.stepId))
      .handle("listShares", ({ params }) => shares.list(params.id))
      .handle("createShare", ({ params }) => shares.create(params.id))
      .handle("revokeShare", ({ params }) => shares.revoke(params.shareId))
      .handle("listReviews", ({ params }) => reviews.list(params.id))
      .handle(
        "saveReview",
        Effect.fn(function* ({ params, payload }) {
          const user = yield* CurrentUser
          return yield* reviews.save(params.id, user.id, payload)
        })
      )
      .handle(
        "removeReview",
        Effect.fn(function* ({ params }) {
          const user = yield* CurrentUser
          yield* reviews.remove(params.reviewId, user)
        })
      )
  })
)

const toSharedRecipe = (recipe: Recipe) =>
  new SharedRecipe({
    title: recipe.title,
    description: recipe.description,
    servings: recipe.servings,
    prepMinutes: recipe.prepMinutes,
    cookMinutes: recipe.cookMinutes,
    ingredients: recipe.ingredients,
    steps: recipe.steps,
    tags: recipe.tags,
    seasons: recipe.seasons,
    nutrition: recipe.nutrition,
    hasPhoto: recipe.photoVersion !== null
  })

const SharedHandlers = HttpApiBuilder.group(
  Api,
  "shared",
  Effect.fnUntraced(function* (handlers) {
    const recipes = yield* Recipes
    const shares = yield* Shares
    return handlers
      .handle("get", ({ params }) => shares.recipeForToken(params.token).pipe(Effect.map(toSharedRecipe)))
      .handle(
        "getPhoto",
        Effect.fn(function* ({ params }) {
          const recipe = yield* shares.recipeForToken(params.token)
          return yield* photoResponse(yield* recipes.getPhoto(recipe.id))
        })
      )
      .handle(
        "getStepPhoto",
        Effect.fn(function* ({ params }) {
          const recipe = yield* shares.recipeForToken(params.token)
          return yield* photoResponse(yield* recipes.getStepPhoto(recipe.id, params.stepId))
        })
      )
  })
)

const DataHandlers = HttpApiBuilder.group(
  Api,
  "data",
  Effect.fnUntraced(function* (handlers) {
    const backups = yield* Backups
    return handlers
      .handle("export", () => backups.export)
      .handle(
        "import",
        Effect.fn(function* ({ payload }) {
          const user = yield* CurrentUser
          return new ImportResult({ imported: yield* backups.import(payload, user.id) })
        })
      )
  })
)

const AiHandlers = HttpApiBuilder.group(
  Api,
  "ai",
  Effect.fnUntraced(function* (handlers) {
    const ai = yield* Ai
    const usage = yield* AiUsage
    const recipes = yield* Recipes
    return handlers
      .handle("status", () => ai.configured.pipe(Effect.map((configured) => new AiStatus({ configured }))))
      .handle(
        "usage",
        Effect.fn(function* () {
          yield* requireAdmin
          return yield* usage.report
        })
      )
      .handle("improveStep", ({ payload }) => ai.improveStep(payload))
      .handle("improveRecipe", ({ payload }) => ai.improveRecipe(payload))
      .handle("describe", ({ payload }) => ai.describe(payload))
      .handle("suggest", ({ payload }) => Effect.flatMap(recipes.tags, (tags) => ai.suggest(payload, tags)))
      .handle("importRecipe", ({ payload }) => Effect.flatMap(recipes.tags, (tags) => ai.importRecipe(payload, tags)))
  })
)

const FoodsHandlers = HttpApiBuilder.group(
  Api,
  "foods",
  Effect.fnUntraced(function* (handlers) {
    const foods = yield* Foods
    return handlers
      .handle("search", ({ query }) => Effect.succeed(foods.search(query.q)))
      .handle("lookup", ({ payload }) => Effect.succeed(foods.lookup(payload.codes)))
      .handle("match", ({ payload }) => foods.match(payload.names))
  })
)

const SystemHandlers = HttpApiBuilder.group(Api, "system", (handlers) => Effect.succeed(handlers.handle("health", () => Effect.void)))

export const ApiHandlers = Layer.mergeAll(
  AuthHandlers,
  SessionHandlers,
  UsersHandlers,
  RecipesHandlers,
  SharedHandlers,
  DataHandlers,
  AiHandlers,
  FoodsHandlers,
  SystemHandlers
)
