import type { UrlImport } from "@shared/importing.ts"
import { describe, expect, it, vi } from "vitest"

// The interface language is detected when the i18n module is first imported: pin it so messages are predictable.
vi.hoisted(() => {
  Object.defineProperty(globalThis, "navigator", { value: { language: "en-US" }, configurable: true })
})

import {
  canDescribe,
  describeRecipe,
  importFromLink,
  importFromText,
  improveAll,
  improveStep,
  readAttachment,
  restoreStep,
  sharedLink,
  suggestTags,
  undoImproveAll
} from "./editorAi.ts"
import type { AiPorts } from "./editorAi.ts"
import { editDraft, emptyIngredient, initialEditor } from "./editorState.ts"
import type { Edit, EditorState } from "./editorState.ts"
import type { Outcome } from "./outcome.ts"

// In-memory stand-in for the HTTP API the AI features talk to. Answers are set per test; every request is logged in
// `calls` and `requests`, and requests or image resizing can be made to fail.
const fakePorts = () => {
  const calls: Array<string> = []
  const requests: Array<unknown> = []
  const answers = {
    improveStep: { text: "" },
    improveRecipe: { ingredients: [], steps: [] } as unknown,
    describe: { description: "" },
    suggest: { tags: [], seasons: [] } as unknown,
    importRecipe: undefined as unknown,
    importUrl: undefined as unknown
  }
  let failure: Error | null = null
  let undecodable = false

  const request = <T>(name: string, payload: unknown, answer: () => T): Promise<T> => {
    calls.push(name)
    requests.push(payload)
    return failure === null ? Promise.resolve(answer()) : Promise.reject(failure)
  }

  const ports = {
    ai: {
      improveStep: ({ payload }: { payload: unknown }) => request("improveStep", payload, () => answers.improveStep),
      improveRecipe: ({ payload }: { payload: unknown }) => request("improveRecipe", payload, () => answers.improveRecipe),
      describe: ({ payload }: { payload: unknown }) => request("describe", payload, () => answers.describe),
      suggest: ({ payload }: { payload: unknown }) => request("suggest", payload, () => answers.suggest),
      importRecipe: ({ payload }: { payload: unknown }) => request("importRecipe", payload, () => answers.importRecipe)
    },
    recipes: {
      importUrl: ({ payload }: { payload: unknown }) => request("importUrl", payload, () => answers.importUrl)
    },
    resize: (file: Blob) => {
      calls.push("resize")
      return undecodable ? Promise.reject(new Error("decode")) : Promise.resolve(new Blob([`resized-${file.size}`], { type: "image/jpeg" }))
    }
  } as unknown as AiPorts
  return {
    ports,
    calls,
    requests,
    answers,
    failWith: (error: Error | null) => (failure = error),
    failResize: () => (undecodable = true)
  }
}

const withDraft = (state: EditorState, change: Parameters<typeof editDraft>[0]): EditorState => editDraft(change)(state)

// Applies the edit a workflow resolved to, failing the test if the workflow failed.
const applied = (state: EditorState, outcome: Outcome<Edit>): EditorState => {
  if (!outcome.ok) throw new Error(`workflow failed: ${outcome.error}`)
  return outcome.value(state)
}

describe("AI suggestions", () => {
  const stateWithSteps = () =>
    withDraft(initialEditor(undefined), (draft) => ({
      ...draft,
      title: "Crêpes",
      ingredients: [{ ...emptyIngredient(), name: "Lait", note: "" }, emptyIngredient(), { ...emptyIngredient(), name: "oeufs", note: "" }],
      steps: [{ ...draft.steps[0]!, text: " mélanger " }]
    }))

  it("maps an improvement back onto the rows that were sent, keeping edits made while waiting", async () => {
    const api = fakePorts()
    const state = stateWithSteps()
    api.answers.improveRecipe = {
      ingredients: [
        { name: "lait", note: "" },
        { name: "œufs", note: "" }
      ],
      steps: ["Mélanger."]
    }
    const outcome = await improveAll(api.ports, state, "correct")
    expect(api.requests[0]).toEqual({
      locale: "en",
      mode: "correct",
      ingredients: [
        { name: "Lait", note: "" },
        { name: "oeufs", note: "" }
      ],
      steps: ["mélanger"]
    })

    const typed = withDraft(state, (draft) => ({ ...draft, title: "Changé pendant l'attente" }))
    const after = applied(typed, outcome)
    expect(after.draft.title).toBe("Changé pendant l'attente")
    expect(after.draft.ingredients.map((i) => i.name)).toEqual(["lait", "", "œufs"])
    expect(after.draft.steps.map((s) => s.text)).toEqual(["Mélanger."])
  })

  it("undoes the whole improvement, and clears the undo once used", async () => {
    const api = fakePorts()
    const state = stateWithSteps()
    api.answers.improveRecipe = {
      ingredients: [
        { name: "lait", note: "" },
        { name: "œufs", note: "" }
      ],
      steps: ["Mélanger."]
    }
    const after = applied(state, await improveAll(api.ports, state, "rewrite"))
    const undone = undoImproveAll(after)
    expect(undone.draft.ingredients).toEqual(state.draft.ingredients)
    expect(undone.draft.steps).toEqual(state.draft.steps)
    expect(undone.undoAll).toBeNull()
    expect(undoImproveAll(undone)).toBe(undone)
  })

  it("improves one step and lets the cook restore the previous text", async () => {
    const api = fakePorts()
    const state = stateWithSteps()
    const step = state.draft.steps[0]!
    api.answers.improveStep = { text: "Mélanger." }
    const outcome = await improveStep(api.ports, state, step, "correct")
    expect(api.requests[0]).toEqual({ locale: "en", text: "mélanger", mode: "correct", ingredients: ["Lait", "oeufs"] })

    const improved = applied(state, outcome)
    expect(improved.draft.steps[0]).toMatchObject({ text: "Mélanger.", previous: " mélanger " })
    const again = applied(improved, await improveStep(api.ports, improved, improved.draft.steps[0]!, "rewrite"))
    expect(again.draft.steps[0]!.previous).toBe(" mélanger ")
    expect(restoreStep(step.key)(again).draft.steps[0]).toMatchObject({ text: " mélanger ", previous: null })
  })

  it("describes the recipe from its title, ingredients and steps", async () => {
    const api = fakePorts()
    const state = stateWithSteps()
    api.answers.describe = { description: "Fines et légères." }
    const after = applied(state, await describeRecipe(api.ports, state))
    expect(api.requests[0]).toEqual({ locale: "en", title: "Crêpes", ingredients: ["Lait", "oeufs"], steps: ["mélanger"] })
    expect(after.draft.description).toBe("Fines et légères.")
  })

  it("adds suggested tags and only replaces seasons when some are proposed", async () => {
    const api = fakePorts()
    const state = withDraft(initialEditor(undefined), (draft) => ({ ...draft, tags: "dessert", seasons: ["summer"] }))
    api.answers.suggest = { tags: ["dessert", "rapide"], seasons: [] }
    expect(applied(state, await suggestTags(api.ports, state)).draft).toMatchObject({ tags: "dessert, rapide", seasons: ["summer"] })
    api.answers.suggest = { tags: [], seasons: ["winter"] }
    expect(applied(state, await suggestTags(api.ports, state)).draft.seasons).toEqual(["winter"])
  })

  it("reports the failure and leaves the draft alone", async () => {
    const api = fakePorts()
    api.failWith(new Error("Quota exceeded"))
    const state = stateWithSteps()
    expect(await describeRecipe(api.ports, state)).toEqual({ ok: false, error: "Quota exceeded" })
    expect(await improveAll(api.ports, state, "correct")).toEqual({ ok: false, error: "Quota exceeded" })
  })

  it("needs a title and something to read before describing", () => {
    expect(canDescribe(initialEditor(undefined).draft)).toBe(false)
    expect(canDescribe(stateWithSteps().draft)).toBe(true)
    expect(canDescribe(withDraft(stateWithSteps(), (d) => ({ ...d, title: " " })).draft)).toBe(false)
  })
})

describe("imports", () => {
  const imported = {
    recipe: {
      title: "Crêpes",
      description: "Simples",
      servings: 4,
      prepMinutes: 10,
      cookMinutes: null,
      ingredients: [
        { quantity: 0.5, unit: "l", name: "lait", note: "entier" },
        { quantity: null, unit: "", name: "sel", note: "" }
      ],
      steps: ["Mélanger."],
      tags: ["dessert"],
      seasons: ["winter"],
      nutrition: null
    },
    sourceUrl: "https://a.example/crepes",
    photo: null
  } as unknown as UrlImport

  it("finds the shared link wherever the platform put it", () => {
    expect(sharedLink(new URLSearchParams({ url: "https://a.example/r" }))).toBe("https://a.example/r")
    expect(sharedLink(new URLSearchParams({ title: "Bourguignon", text: "Bourguignon express https://a.example/b/ via Chrome" }))).toBe(
      "https://a.example/b/"
    )
    expect(sharedLink(new URLSearchParams({ text: "pas de lien" }))).toBeNull()
  })

  it("fills the form from a link, keeps the notes and records the source once", async () => {
    const api = fakePorts()
    api.answers.importUrl = imported
    const start = withDraft(initialEditor(undefined), (draft) => ({ ...draft, notes: "Ajouter du rhum" }))
    const outcome = await importFromLink(api.ports, " https://a.example/crepes ")
    expect(api.requests[0]).toEqual({ locale: "en", url: "https://a.example/crepes" })

    const after = applied(start, outcome)
    expect(after.draft.title).toBe("Crêpes")
    expect(after.draft.steps.map((step) => step.text)).toEqual(["Mélanger."])
    expect(after.draft.notes).toBe("Ajouter du rhum\n\nSource: https://a.example/crepes")
    expect(after.draft.photo).toEqual({ kind: "keep" })
    expect(applied(after, outcome).draft.notes).toBe(after.draft.notes)
  })

  it("uses the page photo resized, and ignores one that cannot be decoded", async () => {
    const api = fakePorts()
    api.answers.importUrl = { ...imported, photo: { base64: btoa("jpeg"), contentType: "image/jpeg" } }
    const start = initialEditor(undefined)
    expect(applied(start, await importFromLink(api.ports, "https://a.example/crepes")).draft.photo).toMatchObject({ kind: "new" })
    api.failResize()
    const without = applied(start, await importFromLink(api.ports, "https://a.example/crepes"))
    expect(without.draft.title).toBe("Crêpes")
    expect(without.draft.photo).toEqual({ kind: "keep" })
  })

  it("starts over after an import: the previous improvement can no longer be undone", async () => {
    const api = fakePorts()
    api.answers.importUrl = imported
    const start: EditorState = { ...initialEditor(undefined), undoAll: { ingredients: [], steps: [] } }
    expect(applied(start, await importFromLink(api.ports, "https://a.example/crepes")).undoAll).toBeNull()
  })

  it("reports why a link could not be read", async () => {
    const api = fakePorts()
    api.failWith(new Error("Page unreachable"))
    expect(await importFromLink(api.ports, "https://a.example/crepes")).toEqual({ ok: false, error: "Page unreachable" })
  })

  it("imports pasted text with an optional photo or PDF", async () => {
    const api = fakePorts()
    api.answers.importRecipe = imported.recipe
    const start = withDraft(initialEditor(undefined), (draft) => ({ ...draft, notes: "Garder" }))
    const after = applied(
      start,
      await importFromText(api.ports, { text: "  ", attachment: { kind: "image", blob: new Blob(["jpeg"]), name: "a.jpg" } })
    )
    expect(api.requests[0]).toEqual({ locale: "en", text: null, image: btoa("jpeg"), pdf: null })
    expect(after.draft).toMatchObject({ title: "Crêpes", notes: "Garder" })

    await importFromText(api.ports, { text: "Une recette", attachment: { kind: "pdf", blob: new Blob(["pdf"]), name: "a.pdf" } })
    expect(api.requests[1]).toEqual({ locale: "en", text: "Une recette", image: null, pdf: btoa("pdf") })
  })

  it("resizes images but sends PDFs as they are, within a size limit", async () => {
    const api = fakePorts()
    const image = await readAttachment(api.ports, new File(["jpeg"], "plat.png", { type: "image/png" }))
    expect(image).toMatchObject({ ok: true, value: { kind: "image", name: "plat.png" } })
    expect(api.calls).toEqual(["resize"])

    const pdf = new File(["pdf"], "carnet.PDF")
    expect(await readAttachment(api.ports, pdf)).toEqual({ ok: true, value: { kind: "pdf", blob: pdf, name: "carnet.PDF" } })

    const huge = new File(["pdf"], "gros.pdf", { type: "application/pdf" })
    Object.defineProperty(huge, "size", { value: 16 * 1024 * 1024 })
    expect(await readAttachment(api.ports, huge)).toMatchObject({ ok: false })
    expect(api.calls).toEqual(["resize"])
  })
})
