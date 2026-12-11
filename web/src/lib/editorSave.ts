// Photos picked for the recipe or a step, and saving the recipe with them.
import type { Recipe, RecipeInput } from "@shared/recipes.ts"
import { parseQuantity } from "@shared/quantity.ts"
import { SEASONS } from "@shared/seasons.ts"
import type { ApiClient } from "./api-types.ts"
import { translate } from "../i18n/index.tsx"
import type { MessageKey } from "../i18n/index.tsx"
import { editDraft, filledIngredients, filledSteps, newPhoto, splitTags, withEdit } from "./editorState.ts"
import type { Edit, EditorState, RecipeDraft } from "./editorState.ts"
import { attempt } from "./outcome.ts"
import type { Outcome } from "./outcome.ts"

// What photos and saving need from the outside: the HTTP API and the browser's image resizing.
export interface SavePorts {
  readonly recipes: Pick<ApiClient["recipes"], "create" | "update" | "setPhoto" | "removePhoto" | "setStepPhoto" | "removeStepPhoto">
  readonly resize: (file: Blob) => Promise<Blob>
}

export const pickPhoto = (ports: Pick<SavePorts, "resize">, file: File): Promise<Outcome<Edit>> =>
  withEdit(
    () => ports.resize(file),
    (blob) => {
      const photo = newPhoto(blob)
      return editDraft((draft) => ({ ...draft, photo }))
    }
  )

export const pickStepPhoto = (ports: Pick<SavePorts, "resize">, stepKey: number, file: File): Promise<Outcome<Edit>> =>
  withEdit(
    () => ports.resize(file),
    (blob) => {
      const photo = newPhoto(blob)
      return editDraft((draft) => ({
        ...draft,
        steps: draft.steps.map((item) => (item.key === stepKey ? { ...item, photo } : item))
      }))
    }
  )

class DraftError extends Error {}

const number = (label: MessageKey, value: string): number | null => {
  const parsed = parseQuantity(value)
  if (parsed !== null && Number.isNaN(parsed)) throw new DraftError(translate("form.draft.invalid", { label: translate(label) }))
  return parsed
}

const integer = (label: MessageKey, value: string): number | null => {
  const parsed = number(label, value)
  if (parsed !== null && !Number.isInteger(parsed)) throw new DraftError(translate("form.draft.notInteger", { label: translate(label) }))
  return parsed
}

// Throws a DraftError with a message for the user when a field is invalid. Empty rows are dropped.
const draftToInput = (draft: RecipeDraft): RecipeInput => {
  const servings = integer("form.draft.servings", draft.servings)
  if (servings === null || servings < 1) throw new DraftError(translate("form.draft.servingsMin"))
  const nutrition = {
    kcal: number("form.draft.energy", draft.kcal),
    proteinG: number("form.draft.protein", draft.proteinG),
    carbsG: number("form.draft.carbs", draft.carbsG),
    fatG: number("form.draft.fat", draft.fatG)
  }
  return {
    title: draft.title.trim(),
    description: draft.description.trim(),
    servings,
    prepMinutes: integer("form.draft.prep", draft.prepMinutes),
    cookMinutes: integer("form.draft.cook", draft.cookMinutes),
    ingredients: filledIngredients(draft).map((i) => {
      const grams = number("form.draft.weight", i.grams)
      return {
        quantity: number("form.draft.quantity", i.quantity),
        unit: i.unit.trim(),
        name: i.name.trim(),
        note: i.note.trim(),
        ...(i.foodCode === undefined ? {} : { foodCode: i.foodCode }),
        ...(grams === null ? {} : { grams })
      }
    }),
    steps: filledSteps(draft).map((s) => ({ id: s.id, text: s.text.trim() })),
    tags: splitTags(draft.tags),
    seasons: SEASONS.filter((season) => draft.seasons.includes(season)),
    notes: draft.notes.trim(),
    nutrition: Object.values(nutrition).every((v) => v === null) ? null : nutrition
  }
}

interface SaveResult {
  readonly outcome: Outcome<Recipe>
  // Remembers the saved recipe, even when a later request failed: apply it so that a retry updates instead of creating.
  readonly remember: Edit
}

// Saving takes several requests (recipe, then photos). `onSaved` reports the recipe after each one. Every request is
// idempotent, so retrying after a partial failure is safe.
export const saveRecipe = async (
  ports: Pick<SavePorts, "recipes">,
  state: EditorState,
  onSaved: (recipe: Recipe) => void
): Promise<SaveResult> => {
  const { draft } = state
  const writer = ports.recipes
  let savedId = state.savedId
  const outcome = await attempt(async () => {
    const payload = draftToInput(draft)
    let saved = savedId === undefined ? await writer.create({ payload }) : await writer.update({ params: { id: savedId }, payload })
    const record = (recipe: Recipe) => {
      saved = recipe
      savedId = recipe.id
      onSaved(recipe)
    }
    record(saved)
    const id = saved.id
    if (draft.photo.kind === "new") record(await writer.setPhoto({ params: { id }, payload: draft.photo.blob }))
    else if (draft.photo.kind === "remove" && saved.photoVersion !== null) record(await writer.removePhoto({ params: { id } }))
    for (const step of filledSteps(draft)) {
      const hasPhoto = saved.steps.find((s) => s.id === step.id)?.photoVersion != null
      const params = { id, stepId: step.id }
      if (step.photo.kind === "new") record(await writer.setStepPhoto({ params, payload: step.photo.blob }))
      else if (step.photo.kind === "remove" && hasPhoto) record(await writer.removeStepPhoto({ params }))
    }
    return saved
  })
  return { outcome, remember: (current) => ({ ...current, savedId }) }
}
