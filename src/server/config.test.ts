import { ConfigProvider, Effect } from "effect"
import { describe, expect, it } from "vitest"
import { AppConfig } from "./Config.ts"

const OIDC: Record<string, string> = {
  OIDC_ISSUER: "https://id.example.com",
  OIDC_CLIENT_ID: "popote",
  OIDC_CLIENT_SECRET: "secret",
  PUBLIC_URL: "https://popote.example.com"
}

const load = (env: Record<string, string>, oidc: Record<string, string> = OIDC) =>
  Effect.runPromise(AppConfig.parse(ConfigProvider.fromEnv({ env: { ...oidc, ...env } })))

describe("OpenID Connect configuration", () => {
  it("is required", async () => {
    for (const missing of Object.keys(OIDC)) {
      const { [missing]: _, ...rest } = OIDC
      await expect(load({}, rest), missing).rejects.toThrow(missing)
    }
  })

  it("keeps the issuer exactly as written and only accepts http or https addresses", async () => {
    const { oidc } = await load({ OIDC_ISSUER: "https://auth.example.com/realms/home/" })
    expect(oidc).toMatchObject({
      issuer: "https://auth.example.com/realms/home/",
      clientId: "popote",
      publicUrl: "https://popote.example.com"
    })
    await expect(load({ OIDC_ISSUER: "id.example.com" })).rejects.toThrow()
    await expect(load({ PUBLIC_URL: "ftp://popote.example.com" })).rejects.toThrow()
    await expect(load({ OIDC_CLIENT_ID: "" })).rejects.toThrow()
  })
})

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
