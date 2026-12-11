import { describe, expect, it } from "vitest"
import { editDraft, emptyStep, initialEditor, newPhoto, previewsInUse } from "./editorState.ts"

const photo = () => newPhoto(new Blob(["x"], { type: "image/jpeg" }))

describe("previews in use", () => {
  it("lists the object URLs of the photo and of the steps, and nothing for kept or removed photos", () => {
    const main = photo()
    const stepPhoto = photo()
    const state = editDraft((draft) => ({
      ...draft,
      photo: main,
      steps: [{ ...emptyStep("a"), photo: stepPhoto }, { ...emptyStep("b"), photo: { kind: "remove" } }, emptyStep("c")]
    }))(initialEditor(undefined))
    expect(previewsInUse(state)).toEqual(new Set([(main as { preview: string }).preview, (stepPhoto as { preview: string }).preview]))
  })

  it("still counts the photos that undo would bring back", () => {
    const before = photo()
    const base = initialEditor(undefined)
    const state = { ...base, undoAll: { ingredients: base.draft.ingredients, steps: [{ ...emptyStep("a"), photo: before }] } }
    expect(previewsInUse(state)).toEqual(new Set([(before as { preview: string }).preview]))
  })
})
