// The draft model of the recipe editing session: the form state of a recipe, how it starts from a recipe or an import,
// and how it changes. The other editor modules (editorAi, editorNutrition, editorSave) all build on it and are free of
// React: every request goes through the narrow ports each of them declares, so each rule can be tested with a fake.
//
// The state is immutable. A workflow that waits on the network resolves to an `Edit`, to be applied to the state
// that is current by then, so what the cook typed while waiting is kept.
import type { ImportedRecipe } from "@shared/importing.ts"
import type { Recipe } from "@shared/recipes.ts"
import { quantityToInput } from "@shared/quantity.ts"
import type { Season } from "@shared/seasons.ts"
import { photoUrl, stepPhotoUrl } from "./api.ts"
import { attempt } from "./outcome.ts"
import type { Outcome } from "./outcome.ts"
import { newStepId } from "./util.ts"

let lastKey = 0
const nextKey = () => ++lastKey

export type PhotoDraft =
  | { readonly kind: "keep" }
  | { readonly kind: "remove" }
  | { readonly kind: "new"; readonly blob: Blob; readonly preview: string }

export interface IngredientDraft {
  readonly key: number
  readonly quantity: string
  readonly unit: string
  readonly name: string
  readonly note: string
  // Ciqual food for nutrition: undefined until matched, null when the cook chose none.
  readonly foodCode: number | null | undefined
  // Weight entered when it cannot be derived from the quantity.
  readonly grams: string
}

export interface StepDraft {
  readonly key: number
  readonly id: string
  readonly text: string
  readonly photo: PhotoDraft
  readonly savedPhotoUrl: string | null
  // Text before the last AI change, so it can be undone.
  readonly previous: string | null
}

export interface RecipeDraft {
  readonly title: string
  readonly description: string
  readonly servings: string
  readonly prepMinutes: string
  readonly cookMinutes: string
  readonly ingredients: ReadonlyArray<IngredientDraft>
  readonly steps: ReadonlyArray<StepDraft>
  readonly tags: string
  readonly seasons: ReadonlyArray<Season>
  readonly notes: string
  readonly kcal: string
  readonly proteinG: string
  readonly carbsG: string
  readonly fatG: string
  readonly photo: PhotoDraft
  readonly savedPhotoUrl: string | null
}

export interface EditorState {
  readonly draft: RecipeDraft
  // Set as soon as the recipe exists on the server, so a retry after a failed photo upload does not create it again.
  readonly savedId: Recipe["id"] | undefined
  // Ingredients and steps before the last "improve the whole recipe", so it can be undone.
  readonly undoAll: Pick<RecipeDraft, "ingredients" | "steps"> | null
}

export type Edit = (state: EditorState) => EditorState

export const emptyIngredient = (): IngredientDraft => ({
  key: nextKey(),
  quantity: "",
  unit: "",
  name: "",
  note: "",
  foodCode: undefined,
  grams: ""
})

export const emptyStep = (text = ""): StepDraft => ({
  key: nextKey(),
  id: newStepId(),
  text,
  photo: { kind: "keep" },
  savedPhotoUrl: null,
  previous: null
})

// URL to display for a photo slot, or null when it is empty.
export const photoPreview = (photo: PhotoDraft, savedUrl: string | null): string | null =>
  photo.kind === "new" ? photo.preview : photo.kind === "keep" ? savedUrl : null

// Removing a photo that exists on the server must be saved; removing one only picked locally just discards it.
export const removedPhoto = (savedUrl: string | null): PhotoDraft => (savedUrl === null ? { kind: "keep" } : { kind: "remove" })

export const newPhoto = (blob: Blob): PhotoDraft => ({ kind: "new", blob, preview: URL.createObjectURL(blob) })

// Every object URL the state still refers to: the ones of the draft and of what "undo" would bring back. The others are
// no longer shown by anything and can be released.
export const previewsInUse = (state: EditorState): ReadonlySet<string> => {
  const urls = new Set<string>()
  const add = (photo: PhotoDraft) => {
    if (photo.kind === "new") urls.add(photo.preview)
  }
  add(state.draft.photo)
  for (const step of state.draft.steps) add(step.photo)
  for (const step of state.undoAll?.steps ?? []) add(step.photo)
  return urls
}

type IngredientLike = Recipe["ingredients"][number]

const ingredientDrafts = (ingredients: ReadonlyArray<IngredientLike>): Array<IngredientDraft> =>
  ingredients.length === 0
    ? [emptyIngredient()]
    : ingredients.map((i) => ({
        key: nextKey(),
        quantity: quantityToInput(i.quantity),
        unit: i.unit,
        name: i.name,
        note: i.note,
        foodCode: i.foodCode,
        grams: quantityToInput(i.grams ?? null)
      }))

const nutritionDraft = (nutrition: Recipe["nutrition"]) => ({
  kcal: quantityToInput(nutrition?.kcal ?? null),
  proteinG: quantityToInput(nutrition?.proteinG ?? null),
  carbsG: quantityToInput(nutrition?.carbsG ?? null),
  fatG: quantityToInput(nutrition?.fatG ?? null)
})

const draftFromRecipe = (recipe: Recipe | undefined): RecipeDraft => ({
  title: recipe?.title ?? "",
  description: recipe?.description ?? "",
  servings: String(recipe?.servings ?? 4),
  prepMinutes: recipe?.prepMinutes?.toString() ?? "",
  cookMinutes: recipe?.cookMinutes?.toString() ?? "",
  ingredients: ingredientDrafts(recipe?.ingredients ?? []),
  steps:
    recipe === undefined || recipe.steps.length === 0
      ? [emptyStep()]
      : recipe.steps.map((step) => ({
          key: nextKey(),
          id: step.id,
          text: step.text,
          photo: { kind: "keep" },
          savedPhotoUrl: stepPhotoUrl(recipe.id, step),
          previous: null
        })),
  tags: recipe?.tags.join(", ") ?? "",
  seasons: recipe?.seasons ?? [],
  notes: recipe?.notes ?? "",
  ...nutritionDraft(recipe?.nutrition ?? null),
  photo: { kind: "keep" },
  savedPhotoUrl: recipe === undefined ? null : photoUrl(recipe)
})

// Replaces the recipe content with an AI import; notes and photo are kept.
export const draftWithImport = (draft: RecipeDraft, recipe: ImportedRecipe): RecipeDraft => ({
  ...draft,
  title: recipe.title,
  description: recipe.description,
  servings: String(recipe.servings),
  prepMinutes: recipe.prepMinutes?.toString() ?? "",
  cookMinutes: recipe.cookMinutes?.toString() ?? "",
  ingredients: ingredientDrafts(recipe.ingredients),
  steps: recipe.steps.length === 0 ? [emptyStep()] : recipe.steps.map((text) => emptyStep(text)),
  tags: recipe.tags.join(", "),
  seasons: recipe.seasons,
  ...nutritionDraft(recipe.nutrition)
})

// A new session starts from a blank draft, or from the recipe being edited.
export const initialEditor = (existing: Recipe | undefined): EditorState => ({
  draft: draftFromRecipe(existing),
  savedId: existing?.id,
  undoAll: null
})

export const moveItem = <T>(list: ReadonlyArray<T>, index: number, delta: number): Array<T> => {
  const target = index + delta
  const copy = [...list]
  if (target < 0 || target >= list.length) return copy
  const [item] = copy.splice(index, 1)
  copy.splice(target, 0, item!)
  return copy
}

// Rows the cook has filled in: empty ones are ignored by every request.
export const filledIngredients = (draft: RecipeDraft) => draft.ingredients.filter((i) => i.name.trim() !== "")
export const filledSteps = (draft: RecipeDraft) => draft.steps.filter((s) => s.text.trim() !== "")

export const splitTags = (value: string): Array<string> => [
  ...new Set(
    value
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean)
  )
]

// Changes the draft; the state is returned as is when the change leaves it untouched.
export const editDraft =
  (change: (draft: RecipeDraft) => RecipeDraft): Edit =>
  (state) => {
    const draft = change(state.draft)
    return draft === state.draft ? state : { ...state, draft }
  }

// Runs a request and turns its answer into the edit to apply, or into the failure to show.
export const withEdit = async <T>(request: () => Promise<T>, toEdit: (value: T) => Edit): Promise<Outcome<Edit>> => {
  const outcome = await attempt(request)
  return outcome.ok ? { ok: true, value: toEdit(outcome.value) } : outcome
}
