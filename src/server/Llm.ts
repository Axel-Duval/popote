import { OpenAiClient, OpenAiLanguageModel } from "@effect/ai-openai"
import { AnthropicClient, AnthropicLanguageModel } from "@effect/ai-anthropic"
import { Context, Duration, Effect, Layer, Option, Redacted } from "effect"
import type { Schema } from "effect"
import { AiError, LanguageModel } from "effect/ai"
import { HttpClient } from "effect/http"
import { CurrentUser } from "../shared/api.ts"
import type { AiFeature } from "../shared/ai.ts"
import { AiFailed, AiNotConfigured, errorFields } from "../shared/errors.ts"
import { AiUsage } from "./AiUsage.ts"
import * as GeminiLanguageModel from "./GeminiLanguageModel.ts"

export const AI_PROVIDERS = ["gemini", "openai", "anthropic"] as const
export type AiProvider = (typeof AI_PROVIDERS)[number]

// Small, fast models: the application only does short structured tasks.
export const DEFAULT_MODELS: Record<AiProvider, string> = {
  gemini: "gemini-flash-lite-latest",
  openai: "gpt-4o-mini",
  anthropic: "claude-haiku-4-5"
}

export interface LlmSettings {
  readonly provider: AiProvider
  readonly model: string
  readonly apiKey: Redacted.Redacted
}

export type LlmPart =
  | { readonly type: "text"; readonly text: string }
  | { readonly type: "file"; readonly mediaType: string; readonly data: Uint8Array }

export interface GenerateRequest<A, I extends Record<string, any>> {
  // Recorded with the tokens consumed, for the admin usage report.
  readonly feature: AiFeature
  readonly system: string
  readonly parts: ReadonlyArray<LlmPart>
  // The model's answer is constrained to, then decoded with, this schema.
  readonly schema: Schema.Codec<A, I>
}

const REQUEST_TIMEOUT = Duration.seconds(60)

const providerLayer = (settings: LlmSettings): Layer.Layer<LanguageModel.LanguageModel, never, HttpClient.HttpClient> => {
  switch (settings.provider) {
    case "openai":
      return OpenAiLanguageModel.layer({ model: settings.model }).pipe(Layer.provide(OpenAiClient.layer({ apiKey: settings.apiKey })))
    case "anthropic":
      return AnthropicLanguageModel.layer({ model: settings.model }).pipe(Layer.provide(AnthropicClient.layer({ apiKey: settings.apiKey })))
    case "gemini":
      // Custom adapter: the official `@effect/ai-google` does not support Effect 4 yet (see GeminiLanguageModel.ts).
      return GeminiLanguageModel.layer({ model: settings.model, apiKey: settings.apiKey })
  }
}

const invalidResponse = () => new AiFailed(errorFields("aiInvalidResponse"))

// Providers explain the cause (bad key, unknown model, schema) without echoing the key.
const detailOf = (reason: AiError.AiErrorReason): string | undefined => {
  const description = "description" in reason && typeof reason.description === "string" ? reason.description.trim() : ""
  return description === "" ? undefined : description.slice(0, 300)
}

// Provider failures are reported to the user with a stable, provider-neutral error code.
const toAiFailed = (error: AiError.AiError): AiFailed => {
  const reason = error.reason
  switch (reason._tag) {
    case "AuthenticationError":
    case "InvalidRequestError":
    case "UnsupportedSchemaError":
      return new AiFailed(errorFields("aiRejected", detailOf(reason)))
    case "RateLimitError":
    case "QuotaExhaustedError":
      return new AiFailed(errorFields("aiQuota"))
    case "ContentPolicyError":
      return new AiFailed(errorFields("aiRefused"))
    case "NetworkError":
      return new AiFailed(errorFields("aiUnreachable"))
    case "InvalidOutputError":
    case "StructuredOutputError":
    case "InvalidResponseError":
      return invalidResponse()
    default:
      return new AiFailed(errorFields("aiError"))
  }
}

export class Llm extends Context.Service<
  Llm,
  {
    readonly configured: Effect.Effect<boolean>
    generate<A, I extends Record<string, any>>(request: GenerateRequest<A, I>): Effect.Effect<A, AiNotConfigured | AiFailed>
  }
>()("popote/server/Llm") {
  // The provider, model and API key come from the environment; without settings the AI features are disabled.
  static readonly layer = (settings: LlmSettings | undefined) =>
    Layer.effect(
      Llm,
      Effect.gen(function* () {
        const usage = yield* AiUsage
        if (settings === undefined) {
          return Llm.of({
            configured: Effect.succeed(false),
            generate: () => Effect.fail(new AiNotConfigured(errorFields("aiNotConfigured")))
          })
        }

        const http = yield* HttpClient.HttpClient
        const context = yield* Layer.build(providerLayer(settings).pipe(Layer.provide(Layer.succeed(HttpClient.HttpClient, http))))
        const model = Context.get(context, LanguageModel.LanguageModel)

        const record = Effect.fnUntraced(function* (feature: AiFeature, inputTokens: number, outputTokens: number) {
          const user = yield* Effect.serviceOption(CurrentUser)
          yield* usage.record({
            feature,
            model: settings.model,
            userId: Option.isSome(user) ? user.value.id : null,
            inputTokens: Math.round(inputTokens),
            outputTokens: Math.round(outputTokens)
          })
        })

        const generate = Effect.fn("Llm.generate")(function* <A, I extends Record<string, any>>(request: GenerateRequest<A, I>) {
          const response = yield* model
            .generateObject({
              prompt: [
                { role: "system", content: request.system },
                {
                  role: "user",
                  content: request.parts.map((part) =>
                    part.type === "text"
                      ? { type: "text" as const, text: part.text }
                      : { type: "file" as const, mediaType: part.mediaType, data: part.data }
                  )
                }
              ],
              schema: request.schema
            })
            .pipe(
              Effect.timeout(REQUEST_TIMEOUT),
              // Only the tag is logged: request errors may carry the API key header.
              Effect.tapError((error) => Effect.logWarning(`AI request failed: ${error._tag}`)),
              Effect.mapError((error) => (AiError.isAiError(error) ? toAiFailed(error) : new AiFailed(errorFields("aiUnreachable"))))
            )
          const { inputTokens, outputTokens } = response.usage
          if (inputTokens.total !== undefined || outputTokens.total !== undefined) {
            yield* record(request.feature, inputTokens.total ?? 0, outputTokens.total ?? 0)
          }
          return response.value
        })

        return Llm.of({ configured: Effect.succeed(true), generate })
      })
    )
}
