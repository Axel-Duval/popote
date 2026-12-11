import { afterEach, describe, expect, it, vi } from "vitest"
import { api, ApiError, onSessionExpired } from "./api.ts"

const respond = (status: number, body: string) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(body, { status }))
  )

afterEach(() => vi.unstubAllGlobals())

describe("api client", () => {
  it("notifies the session expiry listeners when the server dropped the session", async () => {
    respond(401, JSON.stringify({ code: "sessionExpired", message: "Session expired" }))
    const listener = vi.fn()
    const unsubscribe = onSessionExpired(listener)
    await expect(api.recipes.list()).rejects.toMatchObject({ status: 401 })
    unsubscribe()
    expect(listener).toHaveBeenCalledOnce()
  })

  it("does not take a wrong password for an expired session", async () => {
    respond(401, JSON.stringify({ code: "invalidCredentials", message: "Invalid credentials" }))
    const listener = vi.fn()
    const unsubscribe = onSessionExpired(listener)
    await expect(api.auth.login({ payload: { username: "ada", password: "nope" } })).rejects.toBeInstanceOf(ApiError)
    unsubscribe()
    expect(listener).not.toHaveBeenCalled()
  })

  it("turns a non-JSON answer into an ApiError instead of a SyntaxError", async () => {
    respond(502, "<html>Bad Gateway</html>")
    await expect(api.recipes.list()).rejects.toMatchObject({ status: 502 })
    respond(200, "<!doctype html>")
    const failure = await api.recipes.list().catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(ApiError)
    expect(failure).toMatchObject({ status: 200 })
  })
})
