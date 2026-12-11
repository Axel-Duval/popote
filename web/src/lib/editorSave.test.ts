import type { Recipe, RecipeInput } from "@shared/recipes.ts"
import { describe, expect, it, vi } from "vitest"

// The interface language is detected when the i18n module is first imported: pin it so messages are predictable.
vi.hoisted(() => {
  Object.defineProperty(globalThis, "navigator", { value: { language: "en-US" }, configurable: true })
})

import { pickPhoto, pickStepPhoto, saveRecipe } from "./editorSave.ts"
import type { SavePorts } from "./editorSave.ts"
import { editDraft, emptyIngredient, initialEditor } from "./editorState.ts"
import type { Edit, EditorState } from "./editorState.ts"
import type { Outcome } from "./outcome.ts"

const input: RecipeInput = {
  title: "Crêpes",
  description: "Simples",
  servings: 4,
  prepMinutes: 10,
  cookMinutes: null,
  ingredients: [
    { quantity: 0.5, unit: "l", name: "lait", note: "entier" },
    { quantity: null, unit: "", name: "sel", note: "" }
  ],
  steps: [
    { id: "s1", text: "Mélanger." },
    { id: "s2", text: "Cuire." }
  ],
  tags: ["dessert"],
  seasons: ["winter"],
  notes: "",
  nutrition: null
}

const photo = (name: string) => new Blob([name], { type: "image/jpeg" })
const newPhoto = { kind: "new" as const, blob: photo("jpeg"), preview: "blob:preview" }

// In-memory stand-in for the recipe API and the image resizing. Every request is logged in `calls` (and the recipe
// payloads in `requests`), and the next photo upload or the resizing can be made to fail.
const fakePorts = () => {
  const recipes = new Map<string, Recipe>()
  const calls: Array<string> = []
  const requests: Array<unknown> = []
  let failNextPhoto = false
  let undecodable = false

  const store = (id: string, data: RecipeInput, previous?: Recipe): Recipe => {
    const recipe = {
      ...data,
      id,
      photoVersion: previous?.photoVersion ?? null,
      steps: data.steps.map((step) => ({ ...step, photoVersion: previous?.steps.find((s) => s.id === step.id)?.photoVersion ?? null })),
      createdBy: null,
      authorName: null,
      rating: null,
      createdAt: "",
      updatedAt: ""
    } as unknown as Recipe
    recipes.set(id, recipe)
    return recipe
  }
  const patch = (id: string, change: (recipe: Recipe) => Recipe) => {
    const next = change(recipes.get(id)!)
    recipes.set(id, next)
    return Promise.resolve(next)
  }
  const withStepPhoto = (stepId: string, photoVersion: number | null) => (r: Recipe) =>
    ({ ...r, steps: r.steps.map((s) => (s.id === stepId ? { ...s, photoVersion } : s)) }) as Recipe

  const ports = {
    recipes: {
      create: ({ payload }: { payload: RecipeInput }) => {
        calls.push("create")
        requests.push(payload)
        return Promise.resolve(store(`r${recipes.size + 1}`, payload))
      },
      update: ({ params, payload }: { params: { id: string }; payload: RecipeInput }) => {
        calls.push("update")
        requests.push(payload)
        return Promise.resolve(store(params.id, payload, recipes.get(params.id)))
      },
      setPhoto: ({ params }: { params: { id: string } }) => {
        calls.push("setPhoto")
        if (failNextPhoto) {
          failNextPhoto = false
          return Promise.reject(new Error("réseau"))
        }
        return patch(params.id, (r) => ({ ...r, photoVersion: 1 }) as Recipe)
      },
      removePhoto: ({ params }: { params: { id: string } }) => {
        calls.push("removePhoto")
        return patch(params.id, (r) => ({ ...r, photoVersion: null }) as Recipe)
      },
      setStepPhoto: ({ params }: { params: { id: string; stepId: string } }) => {
        calls.push(`setStepPhoto:${params.stepId}`)
        return patch(params.id, withStepPhoto(params.stepId, 1))
      },
      removeStepPhoto: ({ params }: { params: { id: string; stepId: string } }) => {
        calls.push(`removeStepPhoto:${params.stepId}`)
        return patch(params.id, withStepPhoto(params.stepId, null))
      }
    },
    resize: (file: Blob) => {
      calls.push("resize")
      return undecodable ? Promise.reject(new Error("decode")) : Promise.resolve(photo(`resized-${file.size}`))
    }
  } as unknown as SavePorts
  return {
    ports,
    recipes,
    calls,
    requests,
    failNextPhoto: () => (failNextPhoto = true),
    failResize: () => (undecodable = true)
  }
}

const saved = (id: string, data: RecipeInput = input) =>
  ({ ...data, id, photoVersion: null, steps: data.steps.map((s) => ({ ...s, photoVersion: null })) }) as unknown as Recipe

const withDraft = (state: EditorState, change: Parameters<typeof editDraft>[0]): EditorState => editDraft(change)(state)

// Applies the edit a workflow resolved to, failing the test if the workflow failed.
const applied = (state: EditorState, outcome: Outcome<Edit>): EditorState => {
  if (!outcome.ok) throw new Error(`workflow failed: ${outcome.error}`)
  return outcome.value(state)
}

describe("saving", () => {
  it("sends the form back as the recipe it came from", async () => {
    const api = fakePorts()
    api.recipes.set("r1", saved("r1"))
    const { outcome } = await saveRecipe(api.ports, initialEditor(saved("r1")), () => undefined)
    expect(outcome.ok).toBe(true)
    expect(api.calls).toEqual(["update"])
    expect(api.requests[0]).toEqual(input)
  })

  it("drops empty rows and parses French numbers", async () => {
    const api = fakePorts()
    const state = withDraft(initialEditor(undefined), (draft) => ({
      ...draft,
      title: " Soupe ",
      servings: "2",
      kcal: "1/2",
      tags: "hiver, rapide, hiver",
      seasons: ["winter", "autumn"],
      ingredients: [{ ...emptyIngredient(), quantity: "1,5", name: " carottes " }, emptyIngredient()]
    }))
    await saveRecipe(api.ports, state, () => undefined)
    expect(api.requests[0]).toMatchObject({
      title: "Soupe",
      ingredients: [{ quantity: 1.5, name: "carottes" }],
      steps: [],
      tags: ["hiver", "rapide"],
      seasons: ["autumn", "winter"],
      nutrition: { kcal: 0.5, proteinG: null }
    })
  })

  it("reports the invalid field without sending anything", async () => {
    const api = fakePorts()
    const state = initialEditor(undefined)
    const failure = async (change: Parameters<typeof editDraft>[0]) =>
      (await saveRecipe(api.ports, withDraft(state, change), () => undefined)).outcome
    expect(await failure((d) => ({ ...d, servings: "0" }))).toEqual({ ok: false, error: "Servings: at least 1" })
    expect(await failure((d) => ({ ...d, prepMinutes: "1,5" }))).toEqual({ ok: false, error: "Prep time: a whole number is expected" })
    expect(await failure((d) => ({ ...d, ingredients: [{ ...emptyIngredient(), name: "sel", quantity: "beaucoup" }] }))).toEqual({
      ok: false,
      error: "Quantity: invalid value"
    })
    expect(api.calls).toEqual([])
  })

  it("keeps the ingredient food and weight", async () => {
    const api = fakePorts()
    const state = withDraft(initialEditor(undefined), (draft) => ({
      ...draft,
      ingredients: [
        { ...emptyIngredient(), quantity: "4", name: "oeufs", foodCode: 22000 },
        { ...emptyIngredient(), quantity: "1", unit: "boîte", name: "tomates", foodCode: null, grams: "400" }
      ]
    }))
    await saveRecipe(api.ports, state, () => undefined)
    expect((api.requests[0] as RecipeInput).ingredients).toEqual([
      { quantity: 4, unit: "", name: "oeufs", note: "", foodCode: 22000 },
      { quantity: 1, unit: "boîte", name: "tomates", note: "", foodCode: null, grams: 400 }
    ])
  })

  it("does not create the recipe twice when retrying after a failed photo upload", async () => {
    const api = fakePorts()
    let state = withDraft(initialEditor(undefined), (draft) => ({ ...draft, title: "Tarte", photo: newPhoto }))
    const reported: Array<string> = []

    api.failNextPhoto()
    const first = await saveRecipe(api.ports, state, (recipe) => reported.push(recipe.id))
    expect(first.outcome).toEqual({ ok: false, error: "réseau" })
    state = first.remember(state)
    expect(state.savedId).toBe("r1")

    const second = await saveRecipe(api.ports, state, (recipe) => reported.push(recipe.id))
    expect(second.outcome.ok && second.outcome.value.photoVersion).toBe(1)
    expect(api.recipes.size).toBe(1)
    expect(api.calls).toEqual(["create", "setPhoto", "update", "setPhoto"])
    expect(reported).toEqual(["r1", "r1", "r1"])
  })

  it("uploads and removes step photos according to what the server has", async () => {
    const api = fakePorts()
    api.recipes.set("r1", saved("r1"))
    await api.ports.recipes.setStepPhoto({ params: { id: "r1" as Recipe["id"], stepId: "s1" }, payload: new Blob() })
    api.calls.length = 0

    const [first, second] = initialEditor(api.recipes.get("r1")).draft.steps
    const state = withDraft(initialEditor(api.recipes.get("r1")), (draft) => ({
      ...draft,
      photo: { kind: "remove" },
      steps: [
        { ...first!, photo: { kind: "remove" } },
        { ...second!, photo: newPhoto },
        { ...second!, key: -1, id: "empty", text: " ", photo: newPhoto }
      ]
    }))
    const { outcome } = await saveRecipe(api.ports, state, () => undefined)

    expect(api.calls).toEqual(["update", "removeStepPhoto:s1", "setStepPhoto:s2"])
    expect(outcome.ok && outcome.value.steps.map((s) => s.photoVersion)).toEqual([null, 1])
  })
})

describe("photos", () => {
  it("puts the resized picture on the recipe or on the chosen step", async () => {
    const api = fakePorts()
    const state = initialEditor(undefined)
    const file = new File(["jpeg"], "a.jpg")
    expect(applied(state, await pickPhoto(api.ports, file)).draft.photo).toMatchObject({ kind: "new" })

    const stepKey = state.draft.steps[0]!.key
    const after = applied(state, await pickStepPhoto(api.ports, stepKey, file))
    expect(after.draft.steps[0]!.photo).toMatchObject({ kind: "new" })
    expect(after.draft.photo).toEqual({ kind: "keep" })
  })

  it("reports a picture that cannot be read", async () => {
    const api = fakePorts()
    api.failResize()
    expect(await pickPhoto(api.ports, new File(["x"], "a.jpg"))).toEqual({ ok: false, error: "decode" })
  })
})
