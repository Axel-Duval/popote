import { Layer, Redacted } from "effect"
import { HttpRouter, HttpServer } from "effect/http"
import { afterEach, describe, expect, it } from "vitest"
import { makeAppLayer } from "./App.ts"
import type { LlmSettings } from "./Llm.ts"
import { Client } from "./test-client.ts"
import { FakeOidcProvider, signIn } from "./test-oidc.ts"

const provider = new FakeOidcProvider()

interface Call {
  readonly url: string
  readonly headers: Headers
  readonly body: any
}

const json = (payload: unknown, status = 200) =>
  new Response(JSON.stringify(payload), { status, headers: { "content-type": "application/json" } })

const openAiAnswer = (payload: unknown) =>
  json({
    id: "resp_1",
    object: "response",
    created_at: 1,
    status: "completed",
    model: "gpt-test",
    output: [
      {
        type: "message",
        id: "msg_1",
        status: "completed",
        role: "assistant",
        content: [{ type: "output_text", text: JSON.stringify(payload), annotations: [] }]
      }
    ],
    usage: {
      input_tokens: 70,
      output_tokens: 20,
      total_tokens: 90,
      input_tokens_details: { cached_tokens: 0 },
      output_tokens_details: { reasoning_tokens: 5 }
    }
  })

const anthropicAnswer = (payload: unknown) =>
  json({
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude-test",
    content: [{ type: "text", text: JSON.stringify(payload) }],
    stop_reason: "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 80, output_tokens: 25 }
  })

const disposers: Array<() => Promise<unknown>> = []
afterEach(async () => {
  await Promise.all(disposers.splice(0).map((dispose) => dispose()))
})

// Starts an app wired to one provider, with a fake network, and signs in its first user.
const start = async (ai: LlmSettings, answer: (payload: unknown) => Response) => {
  const calls: Array<Call> = []
  const fakeFetch: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(input as string, init)
    calls.push({ url: request.url, headers: request.headers, body: JSON.parse(await request.text()) })
    return answer({ description: "Light crêpes." })
  }
  const web = HttpRouter.toWebHandler(
    makeAppLayer({ databaseFile: ":memory:", oidc: provider.settings, fetch: fakeFetch, ai }).pipe(Layer.provide(HttpServer.layerServices))
  )
  disposers.push(web.dispose)
  const client = new Client((request) => web.handler(request))
  await signIn(client, provider, { sub: "sub-axel", preferred_username: "axel", name: "Axel" })
  return { client, calls }
}

const describeCrepes = (client: Client) =>
  client.call("POST", "/api/ai/describe", { locale: "fr", title: "Crêpes", ingredients: ["farine"], steps: ["Cuire"] })

describe("AI providers", () => {
  it("talks to OpenAI with a bearer key and a JSON schema", async () => {
    const { client, calls } = await start({ provider: "openai", model: "gpt-test", apiKey: Redacted.make("sk-test-key") }, openAiAnswer)
    expect((await client.call("GET", "/api/ai/status")).json).toEqual({ configured: true })
    const result = await describeCrepes(client)
    expect(result.json).toEqual({ description: "Light crêpes." })

    const call = calls.at(-1)!
    expect(call.url).toBe("https://api.openai.com/v1/responses")
    expect(call.headers.get("authorization")).toBe("Bearer sk-test-key")
    expect(call.body.model).toBe("gpt-test")
    expect(call.body.text.format).toMatchObject({ type: "json_schema", strict: true })
    expect(JSON.stringify(call.body.input)).toContain("farine")

    const usage = (await client.call("GET", "/api/ai/usage")).json
    expect(usage.lastDay).toEqual({ calls: 1, inputTokens: 70, outputTokens: 20 })
  })

  it("talks to Anthropic with an API key header", async () => {
    const { client, calls } = await start(
      { provider: "anthropic", model: "claude-test", apiKey: Redacted.make("sk-ant-test-key") },
      anthropicAnswer
    )
    const result = await describeCrepes(client)
    expect(result.json).toEqual({ description: "Light crêpes." })

    const call = calls.at(-1)!
    expect(new URL(call.url).origin + new URL(call.url).pathname).toBe("https://api.anthropic.com/v1/messages")
    expect(call.headers.get("x-api-key")).toBe("sk-ant-test-key")
    expect(call.body.model).toBe("claude-test")
    expect(JSON.stringify(call.body)).toContain("farine")

    const usage = (await client.call("GET", "/api/ai/usage")).json
    expect(usage.lastDay).toEqual({ calls: 1, inputTokens: 80, outputTokens: 25 })
  })

  it.each([
    ["openai", 401, "aiRejected"],
    ["anthropic", 401, "aiRejected"],
    ["openai", 429, "aiQuota"],
    ["anthropic", 429, "aiQuota"]
  ] as const)("reports %s failures (HTTP %s) with a provider-neutral code", async (provider, status, code) => {
    const { client } = await start({ provider, model: "test", apiKey: Redacted.make("secret-key-value") }, () =>
      json({ error: { message: "nope" } }, status)
    )
    const failed = await describeCrepes(client)
    expect(failed.status).toBe(502)
    expect(failed.json.code).toBe(code)
    expect(JSON.stringify(failed.json)).not.toContain("secret-key-value")
  })
})
