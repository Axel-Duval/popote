import { Config, Option, Redacted, Schema } from "effect"
import { AI_PROVIDERS, DEFAULT_MODELS } from "./Llm.ts"
import type { LlmSettings } from "./Llm.ts"
import type { OidcSettings } from "./Oidc.ts"

// AI is enabled by AI_API_KEY alone; AI_PROVIDER defaults to gemini and AI_MODEL to a small model of that provider.
const AiConfig = Config.all({
  provider: Config.Literals(AI_PROVIDERS, "AI_PROVIDER").pipe(Config.withDefault("gemini")),
  model: Config.String("AI_MODEL").pipe(Config.option),
  apiKey: Config.Redacted("AI_API_KEY").pipe(Config.option)
}).pipe(
  Config.map(({ apiKey, model, provider }): LlmSettings | undefined => {
    if (Option.isNone(apiKey) || Redacted.value(apiKey.value).trim() === "") return undefined
    const chosen = Option.getOrElse(model, () => "").trim()
    return { provider, model: chosen === "" ? DEFAULT_MODELS[provider] : chosen, apiKey: apiKey.value }
  })
)

const isHttpUrl = (value: string) => URL.canParse(value) && ["http:", "https:"].includes(new URL(value).protocol)

// Kept as written: the issuer must match the provider's own identifier exactly, trailing slash included.
const HttpUrl = (name: string) =>
  Config.schema(Schema.String.check(Schema.makeFilter((value: string) => isHttpUrl(value) || "must be an http or https address")), name)

// Sign-in goes through an OpenID Connect provider (Pocket ID, Authelia, Keycloak...), so all four are required.
const OidcConfig = Config.all({
  issuer: HttpUrl("OIDC_ISSUER"),
  clientId: Config.NonEmptyString("OIDC_CLIENT_ID"),
  clientSecret: Config.Redacted("OIDC_CLIENT_SECRET"),
  publicUrl: HttpUrl("PUBLIC_URL")
}).pipe(Config.map((settings): OidcSettings => settings))

export const AppConfig = Config.all({
  port: Config.Port("PORT").pipe(Config.withDefault(4242)),
  dataDir: Config.String("DATA_DIR").pipe(Config.withDefault("./data")),
  webDir: Config.String("WEB_DIR").pipe(Config.withDefault("./web/dist")),
  oidc: OidcConfig,
  ai: AiConfig
})

export type AppConfig = Config.Success<typeof AppConfig>
