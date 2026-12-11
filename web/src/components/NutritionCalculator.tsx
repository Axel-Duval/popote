import type { Food } from "@shared/foods.ts"
import { formatQuantity, parseQuantity } from "@shared/quantity.ts"
import { ingredientGrams } from "@shared/nutrition.ts"
import { useEffect, useRef, useState } from "react"
import { useI18n } from "../i18n/index.tsx"
import type { MessageKey } from "../i18n/index.tsx"
import { api } from "../lib/api.ts"
import { estimateDraftNutrition, linkFoods, syncNutrition } from "../lib/editorNutrition.ts"
import type { IngredientDraft, RecipeDraft } from "../lib/editorState.ts"
import { Actions, Button, cx, ErrorText, Field, Hint, Input } from "../ui/index.ts"
import { Icon } from "./Icon.tsx"

type Update = (change: (draft: RecipeDraft) => RecipeDraft) => void

const updateIngredient = (update: Update, key: number, changes: Partial<IngredientDraft>) =>
  update((draft) => ({ ...draft, ingredients: draft.ingredients.map((i) => (i.key === key ? { ...i, ...changes } : i)) }))

const PICK = "min-h-9 w-full justify-start px-[0.8rem] py-[0.3rem] text-left font-semibold [--rest:0px]"

function FoodSearch({
  initial,
  onClose,
  onPick
}: {
  readonly initial: string
  readonly onPick: (food: Food | null) => void
  readonly onClose: () => void
}) {
  const { t } = useI18n()
  const [query, setQuery] = useState(initial)
  const [results, setResults] = useState<ReadonlyArray<Food>>([])
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => input.current?.select(), [])

  useEffect(() => {
    if (query.trim().length < 2) return setResults([])
    let cancelled = false
    const timer = setTimeout(() => {
      api.foods.search({ query: { q: query.trim() } }).then(
        (found) => !cancelled && setResults(found.slice(0, 8)),
        () => undefined
      )
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query])

  return (
    <div className="col-span-full rounded-chip bg-neutral p-[0.6rem]">
      <Input
        ref={input}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose()
        }}
        placeholder={t("form.calc.searchPlaceholder")}
        aria-label={t("form.calc.searchLabel")}
      />
      <ul className="mx-0 mt-[0.4rem] mb-0 grid list-none gap-1 p-0">
        {results.map((food) => (
          <li key={food.code}>
            <Button className={PICK} onClick={() => onPick(food)}>
              {food.name}
            </Button>
          </li>
        ))}
        <li>
          <Button className={cx(PICK, "text-[0.88rem] text-muted")} onClick={() => onPick(null)}>
            {t("form.calc.noFood")}
          </Button>
        </li>
      </ul>
    </div>
  )
}

const STATUS_CLASS = "col-span-full text-[0.82rem] font-extrabold text-red-d"

const STATUS = {
  food: "form.calc.statusFood",
  weight: "form.calc.statusWeight"
} as const satisfies Record<string, MessageKey>

// Fills the nutrition fields from the Ciqual foods linked to the ingredients, and lets the cook review each link.
// While open, the fields follow every change of ingredients, weights or servings.
export function NutritionCalculator({ draft, update }: { readonly draft: RecipeDraft; readonly update: Update }) {
  const { t, locale } = useI18n()
  const [open, setOpen] = useState(false)
  const [foods, setFoods] = useState<ReadonlyMap<number, Food>>(new Map())
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [picking, setPicking] = useState<number | null>(null)

  const { estimate, rows } = estimateDraftNutrition(draft, foods)

  useEffect(() => {
    if (!open) return
    update((current) => syncNutrition(current, foods))
  }, [open, foods, draft.ingredients, draft.servings, update])

  const remember = (found: ReadonlyArray<Food>) => {
    if (found.length > 0) setFoods((current) => new Map([...current, ...found.map((food) => [food.code, food] as const)]))
  }

  const calculate = async () => {
    setBusy(true)
    setError(null)
    const linking = await linkFoods(api, draft, foods)
    remember(linking.foods)
    update(linking.link)
    if (linking.error === null) setOpen(true)
    else setError(linking.error)
    setBusy(false)
  }

  const skipped = new Map(estimate.skipped.map((skip) => [skip.index, skip.reason]))

  return (
    <div>
      <Actions className="mt-[0.2rem] mb-[0.4rem]">
        <Button size="sm" disabled={busy || rows.length === 0} onClick={() => void calculate()}>
          <Icon name="search" />
          {busy ? t("form.calc.searching") : open ? t("form.calc.linkNew") : t("form.calc.calculate")}
        </Button>
        {open && (
          <Button size="sm" onClick={() => setOpen(false)}>
            <Icon name="close" />
            {t("form.calc.close")}
          </Button>
        )}
      </Actions>
      {error !== null && <ErrorText role="alert">{error}</ErrorText>}
      {open && (
        <>
          <Hint>
            {t("form.calc.counted", { count: estimate.counted, total: rows.length })} {t("form.calc.autoUpdate")}
          </Hint>
          <ul className="mx-0 my-[0.4rem] list-none p-0">
            {rows.map((row, index) => {
              const food = row.foodCode == null ? null : (foods.get(row.foodCode) ?? null)
              const quantity = parseQuantity(row.quantity)
              const estimated = ingredientGrams({
                quantity: quantity === null || Number.isNaN(quantity) ? null : quantity,
                unit: row.unit,
                name: row.name
              })
              const reason = skipped.get(index)
              return (
                <li
                  key={row.key}
                  className={cx(
                    "grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] items-center gap-x-[0.8rem] gap-y-[0.3rem] dashed-t py-2 narrow:grid-cols-[minmax(0,1fr)_auto]",
                    reason !== undefined && "text-muted"
                  )}
                >
                  <span className="font-extrabold">
                    {[row.quantity, row.unit, row.name].filter((part) => part.trim() !== "").join(" ")}
                  </span>
                  <span className="flex flex-wrap items-center gap-2 text-[0.92rem] narrow:col-span-full narrow:row-start-2">
                    {food?.name ?? <Hint as="em">{t("form.calc.noFoodShort")}</Hint>}
                    <Button size="sm" onClick={() => setPicking(picking === row.key ? null : row.key)}>
                      {food === null ? t("form.calc.choose") : t("form.calc.change")}
                    </Button>
                  </span>
                  <Field inline className="gap-[0.3rem] whitespace-normal">
                    <Input
                      className="w-[5.5rem] px-[0.6rem] py-[0.35rem]"
                      inputMode="decimal"
                      value={row.grams}
                      placeholder={estimated === null ? "?" : formatQuantity(estimated, locale) || "0"}
                      onChange={(event) => updateIngredient(update, row.key, { grams: event.target.value })}
                      aria-label={t("form.calc.weightLabel", { name: row.name })}
                    />
                    g
                  </Field>
                  {reason !== undefined && <span className={STATUS_CLASS}>{t(STATUS[reason])}</span>}
                  {reason === undefined && estimate.partial.includes(index) && (
                    <span className={STATUS_CLASS}>{t("form.calc.statusPartial")}</span>
                  )}
                  {picking === row.key && (
                    <FoodSearch
                      initial={row.name}
                      onClose={() => setPicking(null)}
                      onPick={(picked) => {
                        if (picked !== null) remember([picked])
                        updateIngredient(update, row.key, { foodCode: picked?.code ?? null })
                        setPicking(null)
                      }}
                    />
                  )}
                </li>
              )
            })}
          </ul>
          <Hint>{t("form.calc.source")}</Hint>
        </>
      )}
    </div>
  )
}
