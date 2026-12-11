// AI assistance on the draft (improve, describe, suggest, with undo) and imports of a recipe from text, a file or a link.
import type { ImproveRecipeInput, ImproveRecipeResult, SuggestResult } from "@shared/ai.ts"
import type { ImportedRecipe, UrlImport } from "@shared/importing.ts"
import type { ApiClient } from "./api-types.ts"
import { getLocale, translate } from "../i18n/index.tsx"
import { draftWithImport, editDraft, filledIngredients, filledSteps, newPhoto, splitTags, withEdit } from "./editorState.ts"
import type { Edit, EditorState, PhotoDraft, RecipeDraft, StepDraft } from "./editorState.ts"
import { attempt } from "./outcome.ts"
import type { Outcome } from "./outcome.ts"
import { base64ToBlob, blobToBase64 } from "./util.ts"

// What AI and imports need from the outside: the HTTP API and the browser's image resizing.
export interface AiPorts {
  readonly ai: Pick<ApiClient["ai"], "improveStep" | "improveRecipe" | "describe" | "suggest" | "importRecipe">
  readonly recipes: Pick<ApiClient["recipes"], "importUrl">
  readonly resize: (file: Blob) => Promise<Blob>
}

const ingredientNames = (draft: RecipeDraft): Array<string> => filledIngredients(draft).map((i) => i.name.trim())
const stepTexts = (draft: RecipeDraft): Array<string> => filledSteps(draft).map((s) => s.text.trim())

// The AI needs a title and something to read.
export const canDescribe = (draft: RecipeDraft): boolean =>
  draft.title.trim() !== "" && (ingredientNames(draft).length > 0 || stepTexts(draft).length > 0)

// Link shared to the installed app (Web Share Target). Android puts it in `text`, often after the page title.
export const sharedLink = (params: URLSearchParams): string | null => {
  for (const key of ["url", "text", "title"]) {
    const match = /https?:\/\/\S+/i.exec(params.get(key) ?? "")
    if (match !== null) return match[0]
  }
  return null
}

// --- Undo -------------------------------------------------------------------------------------------------------

// Brings back the text a step had before its last AI change.
export const restoreStep = (stepKey: number): Edit =>
  editDraft((draft) => ({
    ...draft,
    steps: draft.steps.map((step) =>
      step.key === stepKey && step.previous !== null ? { ...step, text: step.previous, previous: null } : step
    )
  }))

// Brings back the ingredients and steps from before the last "improve the whole recipe".
export const undoImproveAll: Edit = (state) =>
  state.undoAll === null ? state : { ...state, draft: { ...state.draft, ...state.undoAll }, undoAll: null }

// --- Suggestions ------------------------------------------------------------------------------------------------

export const improveStep = (ports: AiPorts, state: EditorState, step: StepDraft, mode: "correct" | "rewrite") =>
  withEdit(
    () =>
      ports.ai.improveStep({ payload: { locale: getLocale(), text: step.text.trim(), mode, ingredients: ingredientNames(state.draft) } }),
    ({ text }) =>
      editDraft((draft) => ({
        ...draft,
        steps: draft.steps.map((item) => (item.key === step.key ? { ...item, text, previous: item.previous ?? item.text } : item))
      }))
  )

// The AI answers by position over the non-empty rows sent; the answer is mapped back onto rows by key,
// so edits made while waiting on other rows are kept.
const applyImproved = (sent: RecipeDraft, result: ImproveRecipeResult) => {
  const ingredientRows = filledIngredients(sent)
  const stepRows = filledSteps(sent)
  return (current: RecipeDraft): RecipeDraft => ({
    ...current,
    ingredients: current.ingredients.map((item) => {
      const improved = result.ingredients[ingredientRows.findIndex((row) => row.key === item.key)]
      return improved === undefined ? item : { ...item, name: improved.name, note: improved.note }
    }),
    steps: current.steps.map((item) => {
      const improved = result.steps[stepRows.findIndex((row) => row.key === item.key)]
      return improved === undefined ? item : { ...item, text: improved, previous: null }
    })
  })
}

export const improveAll = (ports: AiPorts, state: EditorState, mode: ImproveRecipeInput["mode"]) => {
  const sent = state.draft
  const input = {
    locale: getLocale(),
    mode,
    ingredients: filledIngredients(sent).map((i) => ({ name: i.name.trim(), note: i.note.trim() })),
    steps: stepTexts(sent)
  } satisfies ImproveRecipeInput
  return withEdit(
    () => ports.ai.improveRecipe({ payload: input }),
    (result): Edit =>
      (current) => ({
        ...current,
        draft: applyImproved(sent, result)(current.draft),
        undoAll: { ingredients: sent.ingredients, steps: sent.steps }
      })
  )
}

export const describeRecipe = (ports: AiPorts, state: EditorState) => {
  const { draft } = state
  return withEdit(
    () =>
      ports.ai.describe({
        payload: { locale: getLocale(), title: draft.title.trim(), ingredients: ingredientNames(draft), steps: stepTexts(draft) }
      }),
    ({ description }) => editDraft((current) => ({ ...current, description }))
  )
}

// Suggested tags are added to the existing ones; seasons are replaced only when the AI proposes some.
const withSuggestions = (draft: RecipeDraft, result: SuggestResult): RecipeDraft => ({
  ...draft,
  tags: [...new Set([...splitTags(draft.tags), ...result.tags])].join(", "),
  seasons: result.seasons.length > 0 ? result.seasons : draft.seasons
})

export const suggestTags = (ports: AiPorts, state: EditorState) => {
  const { draft } = state
  return withEdit(
    () =>
      ports.ai.suggest({
        payload: {
          locale: getLocale(),
          title: draft.title.trim(),
          description: draft.description.trim(),
          ingredients: ingredientNames(draft),
          steps: stepTexts(draft)
        }
      }),
    (result) => editDraft((current) => withSuggestions(current, result))
  )
}

// --- Imports ----------------------------------------------------------------------------------------------------

const MAX_PDF_BYTES = 15 * 1024 * 1024

export type Attachment =
  | { readonly kind: "image"; readonly blob: Blob; readonly name: string }
  | { readonly kind: "pdf"; readonly blob: Blob; readonly name: string }

// A picked file to read a recipe from: PDFs are sent as they are, images are shrunk first.
export const readAttachment = (ports: AiPorts, file: File): Promise<Outcome<Attachment>> =>
  attempt(async (): Promise<Attachment> => {
    if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")) {
      if (file.size > MAX_PDF_BYTES) throw new Error(translate("form.import.pdfTooLarge"))
      return { kind: "pdf", blob: file, name: file.name }
    }
    return { kind: "image", blob: await ports.resize(file), name: file.name }
  })

// An import starts the recipe over, so there is nothing left to undo.
const imported =
  (change: (draft: RecipeDraft) => RecipeDraft): Edit =>
  (state) => ({ ...state, draft: change(state.draft), undoAll: null })

export const importFromText = async (
  ports: AiPorts,
  source: { readonly text: string; readonly attachment: Attachment | null }
): Promise<Outcome<Edit>> =>
  withEdit(
    async () => {
      const { text, attachment } = source
      const data = attachment === null ? null : await blobToBase64(attachment.blob)
      return ports.ai.importRecipe({
        payload: {
          locale: getLocale(),
          text: text.trim() === "" ? null : text,
          image: attachment?.kind === "image" ? data : null,
          pdf: attachment?.kind === "pdf" ? data : null
        }
      })
    },
    (recipe: ImportedRecipe) => imported((draft) => draftWithImport(draft, recipe))
  )

// Replaces the recipe content with a recipe read from a web page, notes where it comes from and uses its photo.
const draftWithUrlImport = (draft: RecipeDraft, source: UrlImport, photo: PhotoDraft | null): RecipeDraft => ({
  ...draftWithImport(draft, source.recipe),
  notes: draft.notes.includes(source.sourceUrl)
    ? draft.notes
    : [draft.notes.trim(), translate("form.import.sourceNote", { url: source.sourceUrl })].filter(Boolean).join("\n\n"),
  photo: photo ?? draft.photo
})

export const importFromLink = (ports: AiPorts, link: string): Promise<Outcome<Edit>> =>
  withEdit(
    async () => {
      const source = await ports.recipes.importUrl({ payload: { locale: getLocale(), url: link.trim() } })
      // A picture the browser cannot decode is dropped rather than failing the import.
      const blob =
        source.photo === null ? null : await ports.resize(base64ToBlob(source.photo.base64, source.photo.contentType)).catch(() => null)
      return { source, photo: blob === null ? null : newPhoto(blob) }
    },
    ({ source, photo }) => imported((draft) => draftWithUrlImport(draft, source, photo))
  )
