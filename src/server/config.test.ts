import { ConfigProvider, Effect } from "effect"
import { describe, expect, it } from "vitest"
import { AppConfig } from "./Config.ts"

const load = (env: Record<string, string>) => Effect.runPromise(AppConfig.parse(ConfigProvider.fromEnv({ env })))

describe("AI configuration", () => {
  it("is disabled without an API key", async () => {
    expect((await load({})).ai).toBeUndefined()
    expect((await load({ AI_API_KEY: "   " })).ai).toBeUndefined()
  })

  it("defaults to Gemini and a small model of the chosen provider", async () => {
    expect((await load({ AI_API_KEY: "k" })).ai).toMatchObject({ provider: "gemini", model: "gemini-flash-lite-latest" })
    expect((await load({ AI_API_KEY: "k", AI_PROVIDER: "openai" })).ai).toMatchObject({ provider: "openai", model: "gpt-4o-mini" })
    expect((await load({ AI_API_KEY: "k", AI_PROVIDER: "anthropic", AI_MODEL: "" })).ai).toMatchObject({
      provider: "anthropic",
      model: "claude-haiku-4-5"
    })
  })

  it("takes the model from AI_MODEL and rejects unknown providers", async () => {
    expect((await load({ AI_API_KEY: "k", AI_PROVIDER: "openai", AI_MODEL: "gpt-4.1" })).ai?.model).toBe("gpt-4.1")
    await expect(load({ AI_API_KEY: "k", AI_PROVIDER: "mistral" })).rejects.toThrow()
  })
})
