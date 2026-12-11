import type { Recipe } from "@shared/recipes.ts"
import type { Share } from "@shared/shares.ts"
import { describe, expect, it, vi } from "vitest"

// The interface language is detected when the i18n module is first imported: pin it so messages are predictable.
vi.hoisted(() => {
  Object.defineProperty(globalThis, "navigator", { value: { language: "en-US" }, configurable: true })
})

import { copyShareLink, createShareLink, markdownDownload, shareUrl } from "./recipeActions.ts"
import type { RecipeActionsClient } from "./recipeActions.ts"

const share = (id: string): Share => ({ id, token: `token-${id}` }) as unknown as Share

// In-memory stand-in for the share creation endpoint; it can be made to reject like the server does.
const fakeClient = () => {
  const shares = new Map<string, Share>()
  let failure: Error | null = null
  const client: RecipeActionsClient = {
    createShare: async () => {
      if (failure !== null) throw failure
      const created = share(`new-${shares.size}`)
      shares.set(created.id, created)
      return created
    }
  }
  return { client, shares, failWith: (error: Error | null) => (failure = error) }
}

const clipboard = (refuse = false) => {
  const written: Array<string> = []
  return {
    written,
    writeText: async (text: string) => {
      if (refuse) throw new Error("denied")
      written.push(text)
    }
  }
}

describe("share links", () => {
  it("builds the public URL from the origin and the token", () => {
    expect(shareUrl("https://popote.test", share("a"))).toBe("https://popote.test/s/token-a")
  })

  it("creates a link and copies its URL", async () => {
    const fake = fakeClient()
    const board = clipboard()
    const result = await createShareLink(fake.client, board, "https://popote.test", "r1" as Recipe["id"])
    expect(result).toEqual({ ok: true, value: { share: share("new-0"), copied: true } })
    expect(board.written).toEqual(["https://popote.test/s/token-new-0"])
  })

  it("keeps the created link when the clipboard refuses", async () => {
    const fake = fakeClient()
    const result = await createShareLink(fake.client, clipboard(true), "https://popote.test", "r1" as Recipe["id"])
    expect(result).toEqual({ ok: true, value: { share: share("new-0"), copied: false } })
    expect(fake.shares.size).toBe(1)
  })

  it("does not touch the clipboard when creation fails", async () => {
    const fake = fakeClient()
    fake.failWith(new Error("Forbidden"))
    const board = clipboard()
    expect(await createShareLink(fake.client, board, "https://popote.test", "r1" as Recipe["id"])).toEqual({
      ok: false,
      error: "Forbidden"
    })
    expect(board.written).toEqual([])
  })

  it("reports whether copying worked", async () => {
    expect(await copyShareLink(clipboard(), "https://popote.test", share("a"))).toBe(true)
    expect(await copyShareLink(clipboard(true), "https://popote.test", share("a"))).toBe(false)
  })
})

describe("markdown download", () => {
  const recipe = {
    title: "Crêpes bretonnes",
    description: "",
    servings: 4,
    prepMinutes: null,
    cookMinutes: null,
    ingredients: [{ quantity: 2, unit: "", name: "oeufs", note: "" }],
    steps: [{ id: "s1", text: "Mélanger.", photoVersion: null }],
    tags: [],
    seasons: [],
    notes: "",
    nutrition: null
  } as unknown as Recipe

  it("names the file after the title and scales to the chosen servings", () => {
    const file = markdownDownload(recipe, 8, "en")
    expect(file.filename).toBe("crepes-bretonnes.md")
    expect(file.type).toBe("text/markdown")
    expect(file.content).toContain("# Crêpes bretonnes")
    expect(file.content).toContain("4 oeufs")
  })
})
