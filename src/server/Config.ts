import { Config, Option, Redacted } from "effect"
import { AI_PROVIDERS, DEFAULT_MODELS } from "./Llm.ts"
import type { LlmSettings } from "./Llm.ts"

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

export const AppConfig = Config.all({
  port: Config.Port("PORT").pipe(Config.withDefault(4242)),
  dataDir: Config.String("DATA_DIR").pipe(Config.withDefault("./data")),
  webDir: Config.String("WEB_DIR").pipe(Config.withDefault("./web/dist")),
  secureCookies: Config.Boolean("SECURE_COOKIES").pipe(Config.withDefault(false)),
  ai: AiConfig
})

export type AppConfig = Config.Success<typeof AppConfig>
