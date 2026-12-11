import { formatMinutes, ingredientLine } from "@shared/markdown.ts"
import { dateFormat, useI18n } from "../i18n/index.tsx"
import type { MessageKey } from "../i18n/index.tsx"
import { SEASON_LABELS } from "@shared/seasons.ts"
import type { Season } from "@shared/seasons.ts"
import type { ReactNode } from "react"
import { useState } from "react"
import {
  Actions,
  H1,
  H2,
  Hint,
  NumberBadge,
  Pill,
  PillRow,
  SeasonPill,
  Sheet,
  Stat,
  StatLabel,
  Stats,
  StatValue,
  Stepper
} from "../ui/index.ts"

export interface ViewStep {
  readonly id: string
  readonly text: string
  readonly photoVersion: number | null
}

export interface ViewRecipe {
  readonly authorName?: string | null | undefined
  readonly createdAt?: string | undefined
  readonly updatedAt?: string | undefined
  readonly title: string
  readonly description: string
  readonly servings: number
  readonly prepMinutes: number | null
  readonly cookMinutes: number | null
  readonly ingredients: ReadonlyArray<{
    readonly quantity: number | null
    readonly unit: string
    readonly name: string
    readonly note: string
  }>
  readonly steps: ReadonlyArray<ViewStep>
  readonly tags: ReadonlyArray<string>
  readonly seasons: ReadonlyArray<Season>
  readonly notes?: string | undefined
  readonly nutrition: {
    readonly kcal: number | null
    readonly proteinG: number | null
    readonly carbsG: number | null
    readonly fatG: number | null
  } | null
}

const NUTRITION_LABELS = [
  ["kcal", "recipe.nutrition.kcal", "kcal"],
  ["proteinG", "recipe.nutrition.proteinG", "g"],
  ["carbsG", "recipe.nutrition.carbsG", "g"],
  ["fatG", "recipe.nutrition.fatG", "g"]
] as const satisfies ReadonlyArray<readonly [string, MessageKey, string]>

function Byline({ recipe }: { readonly recipe: ViewRecipe }) {
  const { t } = useI18n()
  const day = dateFormat({ dateStyle: "long" })
  const dayAndTime = dateFormat({ dateStyle: "long", timeStyle: "short" })
  if (recipe.createdAt === undefined) return null
  const created = new Date(recipe.createdAt)
  const updated = recipe.updatedAt === undefined ? null : new Date(recipe.updatedAt)
  // Saving right after creation does not count as a modification.
  const edited = updated !== null && updated.getTime() - created.getTime() > 60_000
  return (
    <p className="m-0 mb-[0.6rem] text-[0.9rem] font-semibold text-muted">
      {t("recipe.byline.added")}
      {recipe.authorName ? (
        <>
          {" "}
          {t("recipe.byline.by")} <strong className="text-ink">{recipe.authorName}</strong>
        </>
      ) : null}{" "}
      {t("recipe.byline.on", { date: day.format(created) })}
      {edited && updated !== null && <> · {t("recipe.byline.editedOn", { date: dayAndTime.format(updated) })}</>}
    </p>
  )
}

export function RecipeView({
  actions,
  photo,
  recipe,
  stepPhoto
}: {
  readonly recipe: ViewRecipe
  readonly photo: string | null
  readonly stepPhoto: (step: ViewStep) => string | null
  readonly actions: (servings: number) => ReactNode
}) {
  const { locale, t } = useI18n()
  const [servings, setServings] = useState(recipe.servings)
  const nutrition = recipe.nutrition
  const nutritionRows = nutrition === null ? [] : NUTRITION_LABELS.filter(([key]) => nutrition[key] !== null)

  return (
    <Sheet>
      <Actions className="print:hidden">{actions(servings)}</Actions>
      <H1>{recipe.title}</H1>
      <Byline recipe={recipe} />
      {(recipe.tags.length > 0 || recipe.seasons.length > 0) && (
        <PillRow className="mt-0 mb-[0.6rem]">
          {recipe.seasons.map((season) => (
            <SeasonPill key={season}>{SEASON_LABELS[locale][season]}</SeasonPill>
          ))}
          {recipe.tags.map((tag) => (
            <Pill key={tag}>{tag}</Pill>
          ))}
        </PillRow>
      )}
      {recipe.description !== "" && <p className="mt-[0.4rem] mb-4 text-[1.1rem] font-semibold text-muted">{recipe.description}</p>}
      {photo !== null && (
        <img
          className="mb-4 aspect-[4/3] max-h-[420px] w-full max-w-full rounded-card object-cover print:max-h-[260px]"
          src={photo}
          alt={recipe.title}
          fetchPriority="high"
          decoding="async"
        />
      )}
      <Stats>
        {recipe.prepMinutes !== null && (
          <Stat>
            <StatLabel>{t("recipe.prep")}</StatLabel>
            <StatValue>{formatMinutes(recipe.prepMinutes)}</StatValue>
          </Stat>
        )}
        {recipe.cookMinutes !== null && (
          <Stat>
            <StatLabel>{t("recipe.cook")}</StatLabel>
            <StatValue>{formatMinutes(recipe.cookMinutes)}</StatValue>
          </Stat>
        )}
        <Stat>
          <StatLabel>{t("recipe.servings")}</StatLabel>
          <StatValue>
            <Stepper
              value={servings}
              onChange={setServings}
              decreaseLabel={t("recipe.servings.less")}
              increaseLabel={t("recipe.servings.more")}
            />
          </StatValue>
        </Stat>
      </Stats>
      <div className="grid grid-cols-[minmax(220px,1fr)_minmax(0,2fr)] gap-[1.8rem] narrow:grid-cols-1">
        <section>
          <H2>{t("recipe.ingredients")}</H2>
          {recipe.ingredients.length === 0 ? (
            <Hint>{t("recipe.ingredients.none")}</Hint>
          ) : (
            <ul className="m-0 list-none p-0">
              {recipe.ingredients.map((ingredient, index) => (
                <li
                  key={index}
                  className="relative mb-[0.35rem] pl-[1.4rem] font-semibold before:absolute before:top-[0.5em] before:left-0 before:size-[0.7rem] before:rounded-full before:bg-neutral-dot before:content-[''] print:before:bg-[#999]"
                >
                  {ingredientLine(ingredient, recipe.servings, servings, locale)}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section>
          <H2>{t("recipe.steps")}</H2>
          {recipe.steps.length === 0 ? (
            <Hint>{t("recipe.steps.none")}</Hint>
          ) : (
            <ol className="m-0 list-none p-0">
              {recipe.steps.map((step, index) => {
                const url = stepPhoto(step)
                return (
                  <li key={step.id} className="relative mb-4 min-h-8 pl-[2.8rem]">
                    <NumberBadge
                      size="lg"
                      aria-hidden="true"
                      className="absolute top-0 left-0 print:size-9 print:border-2 print:border-[#999] print:bg-transparent print:text-inherit"
                    >
                      {index + 1}
                    </NumberBadge>
                    {step.text}
                    {url !== null && (
                      <img
                        className="mt-[0.6rem] block max-h-[300px] max-w-[min(100%,420px)] rounded-chip object-cover"
                        src={url}
                        alt=""
                        loading="lazy"
                      />
                    )}
                  </li>
                )
              })}
            </ol>
          )}
        </section>
      </div>
      {nutritionRows.length > 0 && nutrition !== null && (
        <section className="mt-[1.4rem]">
          <H2>
            {t("recipe.nutrition")} <Hint as="span">{t("recipe.nutrition.perServing")}</Hint>
          </H2>
          <Stats>
            {nutritionRows.map(([key, label, unit]) => (
              <Stat key={key}>
                <StatLabel>{t(label)}</StatLabel>
                <StatValue>
                  {nutrition[key]} {unit}
                </StatValue>
              </Stat>
            ))}
          </Stats>
        </section>
      )}
      {recipe.notes !== undefined && recipe.notes !== "" && (
        <section className="mt-[1.4rem]">
          <H2>{t("recipe.notes")}</H2>
          <p className="whitespace-pre-wrap">{recipe.notes}</p>
        </section>
      )}
    </Sheet>
  )
}
