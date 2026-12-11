import type { Recipe } from "@shared/recipes.ts"
import { allTags } from "@shared/search.ts"
import { SEASON_LABELS, SEASONS } from "@shared/seasons.ts"
import { UNIT_SUGGESTIONS } from "@shared/units.ts"
import { useEffect, useRef, useState } from "react"
import type { FormEvent } from "react"
import { useBlocker, useNavigate, useParams, useSearchParams } from "react-router-dom"
import { ConfirmDialog } from "../components/ConfirmDialog.tsx"
import { Icon } from "../components/Icon.tsx"
import { NutritionCalculator } from "../components/NutritionCalculator.tsx"
import { useI18n } from "../i18n/index.tsx"
import { api } from "../lib/api.ts"
import { canDescribe, sharedLink } from "../lib/editorAi.ts"
import type { Attachment } from "../lib/editorAi.ts"
import { emptyIngredient, emptyStep, moveItem, photoPreview, removedPhoto } from "../lib/editorState.ts"
import type { IngredientDraft, StepDraft } from "../lib/editorState.ts"
import { useRecipeEditor } from "../lib/useRecipeEditor.ts"
import { useRecipes } from "../lib/state.tsx"
import type { Outcome } from "../lib/outcome.ts"
import {
  Actions,
  Button,
  ButtonLink,
  Chip,
  ChipGroup,
  Empty,
  ErrorText,
  Field,
  FieldGroup,
  FieldRow,
  Fieldset,
  H1,
  Hint,
  Input,
  LabelLine,
  Legend,
  Link,
  NumberBadge,
  Panel,
  RowActions,
  Textarea
} from "../ui/index.ts"

const ROW_NARROW_FULL = "narrow:col-span-full"

export function RecipeFormPage() {
  const { id } = useParams()
  const { recipes, upsert } = useRecipes()
  const { t } = useI18n()
  if (id !== undefined && recipes === null) return <Empty as="p">{t("common.loading")}</Empty>
  const existing = id === undefined ? undefined : recipes?.find((r) => r.id === id)
  if (id !== undefined && existing === undefined) {
    return (
      <Empty>
        <p>{t("form.notFound")}</p>
        <Link to="/">{t("form.backToRecipes")}</Link>
      </Empty>
    )
  }
  return <RecipeForm key={id ?? "new"} existing={existing} existingTags={allTags(recipes ?? [])} upsert={upsert} />
}

function ImportPanel({
  readFile,
  onImport,
  onError
}: {
  readonly readFile: (file: File) => Promise<Outcome<Attachment>>
  readonly onImport: (source: { readonly text: string; readonly attachment: Attachment | null }) => Promise<Outcome<void>>
  readonly onError: (message: string) => void
}) {
  const { t } = useI18n()
  const [text, setText] = useState("")
  const [attachment, setAttachment] = useState<Attachment | null>(null)
  const [busy, setBusy] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const pick = async (file: File | undefined) => {
    if (file === undefined) return
    const read = await readFile(file)
    if (read.ok) setAttachment(read.value)
    else onError(read.error)
  }

  const run = async () => {
    setBusy(true)
    const outcome = await onImport({ text, attachment })
    if (outcome.ok) {
      setText("")
      setAttachment(null)
    } else onError(outcome.error)
    setBusy(false)
  }

  return (
    <Panel as="details" tone="ai" className="my-4">
      <summary className="cursor-pointer font-black text-purple-d">
        <Icon name="lightbulb" className="mr-[0.45rem] inline-block align-[-5px]" />
        {t("form.import.aiTitle")}
      </summary>
      <Hint>{t("form.import.aiHint")}</Hint>
      <Textarea
        className="my-[0.6rem]"
        aria-label={t("form.import.textLabel")}
        rows={4}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={t("form.import.textPlaceholder")}
      />
      <Actions>
        <input
          ref={fileInput}
          type="file"
          accept="image/*,application/pdf,.pdf"
          hidden
          onChange={(e) => {
            void pick(e.target.files?.[0])
            e.target.value = ""
          }}
        />
        <Button onClick={() => fileInput.current?.click()}>
          <Icon name={attachment?.kind === "pdf" ? "file" : "image"} />
          {attachment === null ? t("form.import.chooseFile") : t("form.import.changeFile")}
        </Button>
        {attachment !== null && (
          <Button onClick={() => setAttachment(null)} title={attachment.name}>
            <Icon name="close" />
            {attachment.kind === "pdf" ? t("form.import.removePdf") : t("form.import.removePhoto")}
          </Button>
        )}
        <Button variant="primary" disabled={busy || (text.trim() === "" && attachment === null)} onClick={() => void run()}>
          {busy ? (
            t("form.import.analyzing")
          ) : (
            <>
              <Icon name="search" />
              {t("form.import.analyze")}
            </>
          )}
        </Button>
      </Actions>
      {attachment !== null && <Hint>{t("form.import.fileReady", { name: attachment.name })}</Hint>}
    </Panel>
  )
}

function UrlImportPanel({
  sharedUrl,
  onImport
}: {
  readonly sharedUrl: string | null
  readonly onImport: (link: string) => Promise<Outcome<void>>
}) {
  const { t } = useI18n()
  const [url, setUrl] = useState(sharedUrl ?? "")
  const [busy, setBusy] = useState(false)
  // Shown in the panel: the form's own error line sits at the bottom, out of sight right after a share.
  const [error, setError] = useState<string | null>(null)
  const started = useRef(false)

  const run = async (link: string) => {
    setBusy(true)
    setError(null)
    const outcome = await onImport(link)
    if (outcome.ok) setUrl("")
    else setError(outcome.error)
    setBusy(false)
  }

  useEffect(() => {
    if (sharedUrl === null || started.current) return
    started.current = true
    void run(sharedUrl)
    // `started` makes this run once, whatever `run` is on the next renders.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedUrl])

  return (
    <Panel className="mb-4">
      <Field htmlFor="import-url" className="mb-[0.4rem]">
        {t("form.import.urlLabel")}
      </Field>
      <div className="mb-[0.4rem] flex gap-2">
        <Input
          className="min-w-0 flex-1"
          id="import-url"
          type="url"
          inputMode="url"
          placeholder="https://…"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            // Enter would submit the recipe form.
            if (e.key !== "Enter") return
            e.preventDefault()
            if (!busy && url.trim() !== "") void run(url)
          }}
        />
        <Button variant="primary" disabled={busy || url.trim() === ""} onClick={() => void run(url)}>
          {busy ? (
            t("form.import.importing")
          ) : (
            <>
              <Icon name="download" />
              {t("form.import.import")}
            </>
          )}
        </Button>
      </div>
      <Hint className="mt-[0.3rem] mb-0">{t("form.import.urlHint")}</Hint>
      {error !== null && (
        <ErrorText className="mt-[0.3rem] mb-0" role="alert">
          {error}
        </ErrorText>
      )}
    </Panel>
  )
}

function RecipeForm({
  existing,
  existingTags,
  upsert
}: {
  readonly existing: Recipe | undefined
  readonly existingTags: ReadonlyArray<string>
  readonly upsert: (recipe: Recipe) => void
}) {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [sharedUrl] = useState(() => (existing === undefined ? sharedLink(searchParams) : null))
  const editor = useRecipeEditor(existing, upsert)
  const { draft, set, error, setError, aiBusy } = editor
  const [aiReady, setAiReady] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const stepFileInput = useRef<HTMLInputElement>(null)
  const stepForPhoto = useRef<number | null>(null)
  // Set once saved, so the navigation to the saved recipe is not taken for leaving unsaved changes.
  const leaving = useRef(false)
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => editor.dirty && !leaving.current && currentLocation.pathname !== nextLocation.pathname
  )

  useEffect(() => {
    if (!editor.dirty) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [editor.dirty])

  // The shared link is dropped from the address once read, so reloading the page does not import it again.
  useEffect(() => {
    if (searchParams.size > 0) setSearchParams({}, { replace: true })
    // Mount only: the link is read once, in the initial state above.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    let cancelled = false
    api.ai.status().then(
      (status) => !cancelled && setAiReady(status.configured),
      () => undefined
    )
    return () => {
      cancelled = true
    }
  }, [])

  const updateIngredient = (index: number, changes: Partial<IngredientDraft>) =>
    set(
      "ingredients",
      draft.ingredients.map((item, i) => (i === index ? { ...item, ...changes } : item))
    )
  const updateStep = (index: number, changes: Partial<StepDraft>) =>
    set(
      "steps",
      draft.steps.map((item, i) => (i === index ? { ...item, ...changes } : item))
    )

  const pickStepPhoto = (file: File | undefined) => {
    const stepKey = stepForPhoto.current
    if (file === undefined || stepKey === null) return
    void editor.pickStepPhoto(stepKey, file)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const saved = await editor.save()
    if (saved === null) return
    leaving.current = true
    navigate(`/recipes/${saved.id}`)
  }

  const currentPhoto = photoPreview(draft.photo, draft.savedPhotoUrl)
  const describable = canDescribe(draft)

  return (
    <form className="mx-auto max-w-[820px]" onSubmit={submit}>
      <H1>{existing === undefined ? t("form.titleNew") : t("form.titleEdit")}</H1>

      {existing === undefined && <UrlImportPanel sharedUrl={sharedUrl} onImport={editor.importFromLink} />}

      {existing === undefined && aiReady && (
        <ImportPanel readFile={editor.readAttachment} onImport={editor.importFromText} onError={setError} />
      )}

      <Field>
        {t("form.field.title")}
        {/* oxlint-disable-next-line jsx-a11y/no-autofocus -- the title is the first thing to type on this page */}
        <Input value={draft.title} onChange={(e) => set("title", e.target.value)} required maxLength={200} autoFocus />
      </Field>
      <FieldGroup>
        <LabelLine>
          <Field htmlFor="recipe-description">{t("form.field.description")}</Field>
          {aiReady && (
            <Button
              variant="ai"
              size="sm"
              disabled={!describable || aiBusy !== null}
              onClick={() => void editor.describe()}
              title={describable ? undefined : t("form.ai.describeDisabled")}
            >
              {aiBusy === "description" ? (
                t("form.ai.writing")
              ) : (
                <>
                  <Icon name="lightbulb" />
                  {t("form.ai.generate")}
                </>
              )}
            </Button>
          )}
        </LabelLine>
        <Textarea
          id="recipe-description"
          value={draft.description}
          onChange={(e) => set("description", e.target.value)}
          rows={2}
          maxLength={2000}
        />
      </FieldGroup>

      <FieldRow compact>
        <Field>
          {t("form.field.servings")}
          <Input inputMode="numeric" value={draft.servings} onChange={(e) => set("servings", e.target.value)} required />
        </Field>
        <Field>
          {t("form.field.prepMinutes")}
          <Input inputMode="numeric" value={draft.prepMinutes} onChange={(e) => set("prepMinutes", e.target.value)} />
        </Field>
        <Field>
          {t("form.field.cookMinutes")}
          <Input inputMode="numeric" value={draft.cookMinutes} onChange={(e) => set("cookMinutes", e.target.value)} />
        </Field>
      </FieldRow>

      <FieldGroup>
        <LabelLine>
          <Field htmlFor="recipe-tags">
            {t("form.field.tags")} <Hint as="span">{t("form.field.tagsHint")}</Hint>
          </Field>
          {aiReady && (
            <Button variant="ai" size="sm" disabled={!describable || aiBusy !== null} onClick={() => void editor.suggest()}>
              {aiBusy === "suggest" ? (
                t("form.ai.analyzing")
              ) : (
                <>
                  <Icon name="lightbulb" />
                  {t("form.ai.suggest")}
                </>
              )}
            </Button>
          )}
        </LabelLine>
        <Input
          id="recipe-tags"
          value={draft.tags}
          onChange={(e) => set("tags", e.target.value)}
          list="known-tags"
          placeholder={t("form.field.tagsPlaceholder")}
        />
        <datalist id="known-tags">
          {existingTags.map((tag) => (
            <option key={tag} value={tag} />
          ))}
        </datalist>
      </FieldGroup>

      <Fieldset>
        <Legend>{t("form.seasons")}</Legend>
        <ChipGroup aria-label={t("form.seasons")}>
          {SEASONS.map((season) => (
            <Chip
              key={season}
              active={draft.seasons.includes(season)}
              onClick={() =>
                set("seasons", draft.seasons.includes(season) ? draft.seasons.filter((s) => s !== season) : [...draft.seasons, season])
              }
            >
              {SEASON_LABELS[locale][season]}
            </Chip>
          ))}
        </ChipGroup>
        <Hint>{t("form.seasonsHint")}</Hint>
      </Fieldset>

      <Fieldset>
        <Legend>{t("form.photo")}</Legend>
        {currentPhoto !== null && (
          <img className="mb-[0.6rem] block max-w-[260px] rounded-chip" src={currentPhoto} alt={t("form.photoPreview")} />
        )}
        <Actions>
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file !== undefined) void editor.pickPhoto(file)
            }}
          />
          <Button onClick={() => fileInput.current?.click()}>
            <Icon name="image" />
            {currentPhoto === null ? t("form.photoAdd") : t("form.photoChange")}
          </Button>
          {currentPhoto !== null && (
            <Button variant="danger" onClick={() => set("photo", removedPhoto(draft.savedPhotoUrl))}>
              <Icon name="trash" />
              {t("form.photoRemove")}
            </Button>
          )}
        </Actions>
      </Fieldset>

      {aiReady && (
        <div
          className="mb-[0.8rem] flex flex-wrap items-center gap-2 rounded-card border-2 border-purple-edge bg-purple-soft px-[0.9rem] py-[0.6rem] font-extrabold text-purple-d"
          role="group"
          aria-label={t("form.ai.assistant")}
        >
          <span className="inline-flex items-center gap-[0.4rem]">
            <Icon name="lightbulb" />
            {t("form.ai.assistant")}
          </span>
          <Button size="sm" disabled={aiBusy !== null} onClick={() => void editor.improveAll("correct")}>
            {aiBusy === "all" ? t("form.ai.processing") : t("form.ai.correctAll")}
          </Button>
          <Button size="sm" disabled={aiBusy !== null} onClick={() => void editor.improveAll("rewrite")}>
            {t("form.ai.rewriteAll")}
          </Button>
          {editor.canUndoAll && (
            <Button size="sm" onClick={editor.undoImproveAll}>
              <Icon name="rotate-counterclockwise" />
              {t("form.undo")}
            </Button>
          )}
        </div>
      )}

      <Fieldset>
        <Legend>{t("form.ingredients")}</Legend>
        <datalist id="units">
          {UNIT_SUGGESTIONS.map((unit) => (
            <option key={unit} value={unit} />
          ))}
        </datalist>
        {draft.ingredients.map((ingredient, index) => (
          <div
            className="mb-2 grid grid-cols-[80px_120px_minmax(0,2fr)_minmax(0,1.5fr)_auto] items-start gap-[0.4rem] narrow:grid-cols-[70px_1fr]"
            key={ingredient.key}
          >
            <Input
              aria-label={t("form.ingredient.quantity")}
              inputMode="decimal"
              placeholder={t("form.ingredient.quantityShort")}
              value={ingredient.quantity}
              onChange={(e) => updateIngredient(index, { quantity: e.target.value })}
            />
            <Input
              aria-label={t("form.ingredient.unit")}
              list="units"
              placeholder={t("form.ingredient.unit")}
              value={ingredient.unit}
              onChange={(e) => updateIngredient(index, { unit: e.target.value })}
            />
            <Input
              className={ROW_NARROW_FULL}
              aria-label={t("form.ingredient.name")}
              placeholder={t("form.ingredient.name")}
              value={ingredient.name}
              onChange={(e) => updateIngredient(index, { name: e.target.value })}
            />
            <Input
              className={ROW_NARROW_FULL}
              aria-label={t("form.ingredient.note")}
              placeholder={t("form.ingredient.note")}
              value={ingredient.note}
              onChange={(e) => updateIngredient(index, { note: e.target.value })}
            />
            <RowActions className={ROW_NARROW_FULL}>
              <Button aria-label={t("form.moveUp")} onClick={() => set("ingredients", moveItem(draft.ingredients, index, -1))}>
                <Icon name="arrow-up" />
              </Button>
              <Button aria-label={t("form.moveDown")} onClick={() => set("ingredients", moveItem(draft.ingredients, index, 1))}>
                <Icon name="arrow-down" />
              </Button>
              <Button
                aria-label={t("form.ingredient.remove")}
                variant="danger"
                onClick={() =>
                  set(
                    "ingredients",
                    draft.ingredients.filter((_, i) => i !== index)
                  )
                }
              >
                <Icon name="close" />
              </Button>
            </RowActions>
          </div>
        ))}
        <Button onClick={() => set("ingredients", [...draft.ingredients, emptyIngredient()])}>
          <Icon name="plus" />
          {t("form.ingredient.add")}
        </Button>
        <Hint>{t("form.ingredient.quantityHint")}</Hint>
      </Fieldset>

      <Fieldset>
        <Legend>{t("form.steps")}</Legend>
        <input
          ref={stepFileInput}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            void pickStepPhoto(e.target.files?.[0])
            e.target.value = ""
          }}
        />
        {draft.steps.map((step, index) => {
          const preview = photoPreview(step.photo, step.savedPhotoUrl)
          return (
            <div className="mb-[0.9rem]" key={step.key}>
              <div className="mb-[0.3rem] grid grid-cols-[30px_minmax(0,1fr)_auto] items-start gap-2 narrow:grid-cols-[30px_minmax(0,1fr)]">
                <NumberBadge className="mt-[6px]">{index + 1}</NumberBadge>
                <Textarea
                  autogrow
                  aria-label={t("form.step.label", { number: index + 1 })}
                  rows={3}
                  value={step.text}
                  onChange={(e) => updateStep(index, { text: e.target.value, previous: null })}
                />
                <RowActions className="narrow:col-2 narrow:[&>button]:flex-1">
                  <Button aria-label={t("form.moveUp")} onClick={() => set("steps", moveItem(draft.steps, index, -1))}>
                    <Icon name="arrow-up" />
                  </Button>
                  <Button aria-label={t("form.moveDown")} onClick={() => set("steps", moveItem(draft.steps, index, 1))}>
                    <Icon name="arrow-down" />
                  </Button>
                  <Button
                    aria-label={t("form.step.remove")}
                    variant="danger"
                    onClick={() =>
                      set(
                        "steps",
                        draft.steps.filter((_, i) => i !== index)
                      )
                    }
                  >
                    <Icon name="close" />
                  </Button>
                </RowActions>
              </div>
              <div className="flex flex-wrap items-center gap-[0.4rem] pl-[38px] narrow:pl-0">
                {preview !== null && (
                  <img
                    className="size-[64px] rounded-[12px] object-cover"
                    src={preview}
                    alt={t("form.step.photoAlt", { number: index + 1 })}
                  />
                )}
                <Button
                  size="sm"
                  onClick={() => {
                    stepForPhoto.current = step.key
                    stepFileInput.current?.click()
                  }}
                >
                  <Icon name="image" />
                  {preview === null ? t("form.step.photoAdd") : t("form.step.photoChange")}
                </Button>
                {preview !== null && (
                  <Button size="sm" variant="danger" onClick={() => updateStep(index, { photo: removedPhoto(step.savedPhotoUrl) })}>
                    <Icon name="trash" />
                    {t("form.step.photoRemove")}
                  </Button>
                )}
                {aiReady && (
                  <>
                    <Button
                      variant="ai"
                      size="sm"
                      disabled={step.text.trim() === "" || aiBusy !== null}
                      onClick={() => void editor.improveStep(step, "correct")}
                    >
                      {aiBusy === `step-${step.key}` ? (
                        "…"
                      ) : (
                        <>
                          <Icon name="lightbulb" />
                          {t("form.ai.correct")}
                        </>
                      )}
                    </Button>
                    <Button
                      variant="ai"
                      size="sm"
                      disabled={step.text.trim() === "" || aiBusy !== null}
                      onClick={() => void editor.improveStep(step, "rewrite")}
                    >
                      <Icon name="lightbulb" />
                      {t("form.ai.rewrite")}
                    </Button>
                    {step.previous !== null && (
                      <Button size="sm" onClick={() => editor.restoreStep(step.key)}>
                        <Icon name="rotate-counterclockwise" />
                        {t("form.undo")}
                      </Button>
                    )}
                  </>
                )}
              </div>
            </div>
          )
        })}
        <Button onClick={() => set("steps", [...draft.steps, emptyStep()])}>
          <Icon name="plus" />
          {t("form.step.add")}
        </Button>
      </Fieldset>

      <Fieldset>
        <Legend>{t("form.nutrition")}</Legend>
        <FieldRow>
          <Field>
            {t("form.nutrition.energy")}
            <Input inputMode="decimal" value={draft.kcal} onChange={(e) => set("kcal", e.target.value)} />
          </Field>
          <Field>
            {t("form.nutrition.protein")}
            <Input inputMode="decimal" value={draft.proteinG} onChange={(e) => set("proteinG", e.target.value)} />
          </Field>
          <Field>
            {t("form.nutrition.carbs")}
            <Input inputMode="decimal" value={draft.carbsG} onChange={(e) => set("carbsG", e.target.value)} />
          </Field>
          <Field>
            {t("form.nutrition.fat")}
            <Input inputMode="decimal" value={draft.fatG} onChange={(e) => set("fatG", e.target.value)} />
          </Field>
        </FieldRow>
        <NutritionCalculator draft={draft} update={editor.update} />
      </Fieldset>

      <Field>
        {t("form.field.notes")} <Hint as="span">{t("form.field.notesHint")}</Hint>
        <Textarea value={draft.notes} onChange={(e) => set("notes", e.target.value)} rows={3} maxLength={10000} />
      </Field>

      {error !== null && <ErrorText role="alert">{error}</ErrorText>}
      <Actions>
        <Button type="submit" variant="primary" disabled={editor.saving}>
          <Icon name="floppy-disk" />
          {t("form.save")}
        </Button>
        <ButtonLink to={existing === undefined ? "/" : `/recipes/${existing.id}`}>{t("form.cancel")}</ButtonLink>
      </Actions>
      {blocker.state === "blocked" && (
        <ConfirmDialog
          title={t("form.leave.title")}
          confirmLabel={t("form.leave.confirm")}
          cancelLabel={t("form.leave.stay")}
          danger
          onConfirm={() => blocker.proceed()}
          onCancel={() => blocker.reset()}
        >
          <p>{t("form.leave.body")}</p>
        </ConfirmDialog>
      )}
    </form>
  )
}
