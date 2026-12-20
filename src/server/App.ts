import { Layer } from "effect"
import { FetchHttpClient, HttpStaticServer } from "effect/http"
import { HttpApiBuilder } from "effect/http-api"
import { Api } from "../shared/api.ts"
import { Ai } from "./Ai.ts"
import { AiUsage } from "./AiUsage.ts"
import { Auth } from "./Auth.ts"
import { Backups } from "./Backups.ts"
import { databaseLayer } from "./Database.ts"
import { Delivery } from "./Delivery.ts"
import { Foods } from "./Foods.ts"
import { ApiHandlers, AuthorizationLive, Settings } from "./Http.ts"
import { Llm } from "./Llm.ts"
import { Oidc } from "./Oidc.ts"
import type { OidcSettings } from "./Oidc.ts"
import { OidcRoutes } from "./OidcRoutes.ts"
import type { LlmSettings } from "./Llm.ts"
import { RecipeImport } from "./RecipeImport.ts"
import type { ResolveHost } from "./RecipeImport.ts"
import { Recipes } from "./Recipes.ts"
import { Reviews } from "./Reviews.ts"
import { SecurityHeaders } from "./SecurityHeaders.ts"
import { Shares } from "./Shares.ts"
import { Users } from "./Users.ts"

export interface AppOptions {
  readonly databaseFile: string
  // The OpenID Connect provider every sign-in goes through.
  readonly oidc: OidcSettings
  // AI provider settings; the AI features are disabled without them.
  readonly ai?: LlmSettings | undefined
  // Overrides the global fetch used for AI calls and recipe imports (tests).
  readonly fetch?: typeof globalThis.fetch | undefined
  // Overrides DNS resolution for recipe imports (tests).
  readonly resolveHost?: ResolveHost | undefined
  readonly webDir?: string | undefined
}

export const makeAppLayer = (options: AppOptions) => {
  const fetch = options.fetch === undefined ? Layer.empty : Layer.succeed(FetchHttpClient.Fetch, options.fetch)
  const ai = Ai.layer.pipe(
    Layer.provideMerge(Llm.layer(options.ai)),
    Layer.provideMerge(AiUsage.layer),
    Layer.provide(FetchHttpClient.layer.pipe(Layer.provide(fetch)))
  )
  const recipeImport = RecipeImport.layer(options.resolveHost).pipe(Layer.provide(fetch))

  const services = Backups.layer.pipe(
    Layer.provideMerge(Layer.mergeAll(Auth.layer, Oidc.layer(options.oidc), Foods.layer, Shares.layer, Reviews.layer, recipeImport)),
    Layer.provideMerge(Layer.mergeAll(Users.layer, Recipes.layer, ai)),
    Layer.provideMerge(databaseLayer(options.databaseFile))
  )

  // A site served over https only ever gets its cookies back over https.
  const settings = Layer.succeed(Settings, { secureCookies: new URL(options.oidc.publicUrl).protocol === "https:" })

  const handlers = ApiHandlers.pipe(Layer.provide(AuthorizationLive), Layer.provide(settings), Layer.provide(services))

  const api = Layer.mergeAll(HttpApiBuilder.layer(Api).pipe(Layer.provide(handlers)), OidcRoutes.pipe(Layer.provide([settings, services])))

  if (options.webDir === undefined) return Layer.mergeAll(api, SecurityHeaders, Delivery)

  const web = HttpStaticServer.layer({ root: options.webDir, spa: true, cacheControl: "no-cache" })
  return Layer.mergeAll(api, web, SecurityHeaders, Delivery)
}
