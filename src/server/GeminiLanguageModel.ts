import { Effect, Layer, Redacted, Schema, Stream } from "effect"
import { AiError, LanguageModel, Tool } from "effect/ai"
import type { Prompt, Response } from "effect/ai"
import { HttpClient, HttpClientRequest } from "effect/http"

// Effect has no Gemini provider for v4: `@effect/ai-google` (0.16.x) only supports Effect 3 (it needs `effect@^3`,
// `@effect/ai@0.37` and `@effect/platform@0.97`), unlike `@effect/ai-openai` and `@effect/ai-anthropic` which have 4.x
// releases. So this is a minimal `LanguageModel` over the generateContent REST API. Once `@effect/ai-google` is
// released for Effect 4, this file can be replaced by the official package in `providerLayer` (Llm.ts).
// It covers what the application needs: text and file (image, PDF) inputs and JSON-schema constrained output,
// without streaming or tools.

const MODULE = "GeminiLanguageModel"
const BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models"

const GenerateContentResponse = Schema.Struct({
  candidates: Schema.optional(
    Schema.Array(
      Schema.Struct({
        finishReason: Schema.optional(Schema.String),
        content: Schema.optional(
          Schema.Struct({
            parts: Schema.optional(Schema.Array(Schema.Struct({ text: Schema.optional(Schema.String) })))
          })
        )
      })
    )
  ),
  promptFeedback: Schema.optional(Schema.Struct({ blockReason: Schema.optional(Schema.String) })),
  usageMetadata: Schema.optional(
    Schema.Struct({
      promptTokenCount: Schema.optional(Schema.Number),
      candidatesTokenCount: Schema.optional(Schema.Number),
      thoughtsTokenCount: Schema.optional(Schema.Number)
    })
  )
})

const ErrorBody = Schema.Struct({
  error: Schema.optional(Schema.Struct({ message: Schema.optional(Schema.String) }))
})

type GeminiPart = { readonly text: string } | { readonly inline_data: { readonly mime_type: string; readonly data: string } }

const fail = (reason: AiError.AiErrorReason, method = "generateText") => AiError.make({ module: MODULE, method, reason })

const toBase64 = (data: string | Uint8Array | URL): string | undefined => {
  if (data instanceof Uint8Array) return Buffer.from(data).toString("base64")
  return typeof data === "string" ? data : undefined
}

const toContents = (prompt: Prompt.Prompt) => {
  const contents: Array<{ readonly role: "user" | "model"; readonly parts: ReadonlyArray<GeminiPart> }> = []
  for (const message of prompt.content) {
    if (message.role !== "user" && message.role !== "assistant") continue
    const parts: Array<GeminiPart> = []
    for (const part of message.content) {
      if (part.type === "text") parts.push({ text: part.text })
      if (part.type === "file") {
        const data = toBase64(part.data)
        if (data !== undefined) parts.push({ inline_data: { mime_type: part.mediaType, data } })
      }
    }
    if (parts.length > 0) contents.push({ role: message.role === "user" ? "user" : "model", parts })
  }
  return contents
}

const finishReason = (reason: string | undefined): Response.FinishReason => {
  switch (reason) {
    case "STOP":
      return "stop"
    case "MAX_TOKENS":
      return "length"
    case undefined:
      return "unknown"
    default:
      return "other"
  }
}

export const layer = (options: {
  readonly model: string
  readonly apiKey: Redacted.Redacted
}): Layer.Layer<LanguageModel.LanguageModel, never, HttpClient.HttpClient> =>
  Layer.effect(
    LanguageModel.LanguageModel,
    Effect.gen(function* () {
      const http = yield* HttpClient.HttpClient

      const generateText = Effect.fnUntraced(function* (request: LanguageModel.ProviderOptions) {
        const system = request.prompt.content.flatMap((message) => (message.role === "system" ? [message.content] : [])).join("\n\n")
        const generationConfig: Record<string, unknown> = { temperature: 0.2 }
        if (request.responseFormat.type === "json") {
          const schema = request.responseFormat.schema
          generationConfig.responseMimeType = "application/json"
          generationConfig.responseJsonSchema = yield* Effect.try({
            try: () => Tool.getJsonSchemaFromSchema(schema),
            catch: (error) =>
              fail(new AiError.UnsupportedSchemaError({ description: error instanceof Error ? error.message : String(error) }))
          })
        }

        const httpRequest = yield* HttpClientRequest.post(`${BASE_URL}/${encodeURIComponent(options.model)}:generateContent`).pipe(
          // The key is sent in a header, never in the URL, so it cannot end up in logs.
          HttpClientRequest.setHeader("x-goog-api-key", Redacted.value(options.apiKey).trim()),
          HttpClientRequest.bodyJson({
            ...(system === "" ? {} : { systemInstruction: { parts: [{ text: system }] } }),
            contents: toContents(request.prompt),
            generationConfig
          }),
          Effect.mapError((error) =>
            fail(new AiError.InvalidRequestError({ description: error instanceof Error ? error.message : String(error) }))
          )
        )

        const response = yield* http
          .execute(httpRequest)
          .pipe(
            Effect.mapError((error) =>
              error.reason._tag === "TransportError" || error.reason._tag === "EncodeError" || error.reason._tag === "InvalidUrlError"
                ? fail(AiError.NetworkError.fromHttpClientError({ ...error, reason: error.reason } as never))
                : fail(new AiError.UnknownError({ description: error.message }))
            )
          )

        if (response.status < 200 || response.status >= 300) {
          // Google's error text explains the cause (bad key, unknown model, schema) and does not echo the key.
          const description = yield* response.json.pipe(
            Effect.flatMap(Schema.decodeUnknownEffect(ErrorBody)),
            Effect.map((body) => body.error?.message?.trim().slice(0, 300) || undefined),
            Effect.orElseSucceed(() => undefined)
          )
          return yield* fail(AiError.reasonFromHttpStatus({ status: response.status, description }))
        }

        const body = yield* response.json.pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(GenerateContentResponse)),
          Effect.mapError(() => fail(new AiError.InvalidResponseError({ description: "Unreadable Gemini response" })))
        )
        const tokens = body.usageMetadata
        const usage =
          tokens === undefined
            ? { inputTokens: {}, outputTokens: {} }
            : {
                inputTokens: { total: Math.round(tokens.promptTokenCount ?? 0) },
                // Reasoning tokens are billed as output.
                outputTokens: { total: Math.round((tokens.candidatesTokenCount ?? 0) + (tokens.thoughtsTokenCount ?? 0)) }
              }
        if (body.promptFeedback?.blockReason !== undefined) {
          return yield* fail(new AiError.ContentPolicyError({ description: `Blocked: ${body.promptFeedback.blockReason}` }))
        }
        const candidate = body.candidates?.[0]
        const text = candidate?.content?.parts?.map((part) => part.text ?? "").join("") ?? ""
        const parts: Array<Response.PartEncoded> = []
        if (text !== "") parts.push({ type: "text", text })
        parts.push({ type: "finish", reason: finishReason(candidate?.finishReason), usage })
        return parts
      })

      return yield* LanguageModel.make({
        generateText,
        streamText: () => Stream.fail(fail(new AiError.InvalidRequestError({ description: "Streaming is not supported" }), "streamText"))
      })
    })
  )
