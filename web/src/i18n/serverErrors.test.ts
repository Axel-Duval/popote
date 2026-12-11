import { describe, expect, it, vi } from "vitest"

// The interface language is detected when the i18n module is first imported: pin it so messages are predictable.
vi.hoisted(() => {
  Object.defineProperty(globalThis, "navigator", { value: { language: "en-US" }, configurable: true })
})

import { serverErrorText } from "./serverErrors.ts"

describe("serverErrorText", () => {
  it("translates the error code, whatever the server wording", () => {
    expect(serverErrorText({ _tag: "NotFound", code: "recipeNotFound", message: "any other wording" })).toBe("Recipe not found")
  })

  it("shows the technical detail after the translated text", () => {
    expect(serverErrorText({ code: "siteError", message: "x", detail: "503" })).toBe("The site responded with an error (503)")
    expect(serverErrorText({ code: "aiRejected", message: "x", detail: "" })).toBe("AI API key rejected or invalid request")
  })

  it("falls back to the message for a code this client does not know, and to nothing without one", () => {
    expect(serverErrorText({ code: "fromTheFuture", message: "Something new" })).toBe("Something new")
    expect(serverErrorText({})).toBeUndefined()
  })
})
