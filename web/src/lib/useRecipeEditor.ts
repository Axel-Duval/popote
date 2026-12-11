// React wiring of the recipe editing session: holds its state and the messages the form shows.
// The rules live in editorState.ts, editorAi.ts and editorSave.ts.
import type { Recipe } from "@shared/recipes.ts"
import { useCallback, useEffect, useRef, useState } from "react"
import { api } from "./api.ts"
import {
  describeRecipe,
  importFromLink,
  importFromText,
  improveAll,
  improveStep,
  readAttachment,
  restoreStep,
  suggestTags,
  undoImproveAll
} from "./editorAi.ts"
import type { AiPorts, Attachment } from "./editorAi.ts"
import { pickPhoto, pickStepPhoto, saveRecipe } from "./editorSave.ts"
import type { SavePorts } from "./editorSave.ts"
import { editDraft, initialEditor, previewsInUse } from "./editorState.ts"
import type { Edit, RecipeDraft, StepDraft } from "./editorState.ts"
import type { Outcome } from "./outcome.ts"
import { resizeToJpeg } from "./util.ts"

const aiPorts: AiPorts = { ai: api.ai, recipes: api.recipes, resize: resizeToJpeg }
const savePorts: SavePorts = { recipes: api.recipes, resize: resizeToJpeg }

export function useRecipeEditor(existing: Recipe | undefined, upsert: (recipe: Recipe) => void) {
  const [state, setState] = useState(() => initialEditor(existing))
  // Every change makes a new draft, so any difference from the first one means there is something to lose.
  const [pristine] = useState(state.draft)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  // What the AI is working on: "all", "description", "suggest" or `step-${key}`.
  const [aiBusy, setAiBusy] = useState<string | null>(null)

  // A picked photo is shown through an object URL, which holds its image in memory until it is released.
  const previews = useRef<ReadonlySet<string>>(new Set())
  useEffect(() => {
    const inUse = previewsInUse(state)
    for (const url of previews.current) if (!inUse.has(url)) URL.revokeObjectURL(url)
    previews.current = inUse
  }, [state])
  useEffect(
    () => () => {
      for (const url of previews.current) URL.revokeObjectURL(url)
    },
    []
  )

  const update = useCallback((change: (draft: RecipeDraft) => RecipeDraft) => setState(editDraft(change)), [])
  const set = <K extends keyof RecipeDraft>(field: K, value: RecipeDraft[K]) => update((draft) => ({ ...draft, [field]: value }))

  const ai = async (label: string, run: () => Promise<Outcome<Edit>>) => {
    setAiBusy(label)
    setError(null)
    const outcome = await run()
    if (outcome.ok) setState(outcome.value)
    else setError(outcome.error)
    setAiBusy(null)
  }

  const picked = (outcome: Outcome<Edit>) => {
    if (outcome.ok) {
      setState(outcome.value)
      setError(null)
    } else setError(outcome.error)
  }

  const imported = async (outcome: Outcome<Edit>): Promise<Outcome<void>> => {
    if (!outcome.ok) return outcome
    setState(outcome.value)
    return { ok: true, value: undefined }
  }

  return {
    draft: state.draft,
    dirty: state.draft !== pristine,
    canUndoAll: state.undoAll !== null,
    error,
    setError,
    saving,
    aiBusy,
    update,
    set,
    improveStep: (step: StepDraft, mode: "correct" | "rewrite") => ai(`step-${step.key}`, () => improveStep(aiPorts, state, step, mode)),
    improveAll: (mode: "correct" | "rewrite") => ai("all", () => improveAll(aiPorts, state, mode)),
    describe: () => ai("description", () => describeRecipe(aiPorts, state)),
    suggest: () => ai("suggest", () => suggestTags(aiPorts, state)),
    undoImproveAll: () => setState(undoImproveAll),
    restoreStep: (stepKey: number) => setState(restoreStep(stepKey)),
    pickPhoto: async (file: File) => picked(await pickPhoto(savePorts, file)),
    pickStepPhoto: async (stepKey: number, file: File) => picked(await pickStepPhoto(savePorts, stepKey, file)),
    readAttachment: (file: File) => readAttachment(aiPorts, file),
    importFromText: async (source: { readonly text: string; readonly attachment: Attachment | null }) =>
      imported(await importFromText(aiPorts, source)),
    importFromLink: async (link: string) => imported(await importFromLink(aiPorts, link)),
    // Resolves to the saved recipe, or null after showing why it could not be saved.
    save: async (): Promise<Recipe | null> => {
      setSaving(true)
      setError(null)
      const { outcome, remember } = await saveRecipe(savePorts, state, upsert)
      setState(remember)
      if (outcome.ok) return outcome.value
      setError(outcome.error)
      setSaving(false)
      return null
    }
  }
}
