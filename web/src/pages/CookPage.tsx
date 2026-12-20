import { ingredientLine } from "@shared/markdown.ts"
import { ingredientsInStep } from "@shared/search.ts"
import type { Recipe } from "@shared/recipes.ts"
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import type { ReactNode, TouchEvent } from "react"
import { useParams } from "react-router-dom"
import { CookTimer } from "../components/CookTimer.tsx"
import { Icon } from "../components/Icon.tsx"
import { useI18n } from "../i18n/index.tsx"
import { stepPhotoUrl } from "../lib/api.ts"
import { loadCookSession, saveCookSession, tabStorage } from "../lib/cookSession.ts"
import { useRecipes } from "../lib/state.tsx"
import { useWakeLock } from "../lib/util.ts"
import { Actions, Button, ButtonLink, Checkbox, cx, Empty, Field, H1, H2, Hint, Link, Stepper, useModalDialog } from "../ui/index.ts"

const COOK_TITLE = "text-[length:clamp(1.6rem,3vw,2.4rem)] font-black"
const TOP_BUTTON = "min-h-[54px] px-[1.3rem] text-[1.05rem]"
const DONE_BUTTON = "min-h-[64px] text-[1.2rem]"
const NAV_BUTTON = "min-h-[80px] text-[1.5rem] narrow:min-h-[60px] narrow:px-[0.8rem] narrow:py-[0.4rem] narrow:text-[1.15rem]"
const NAV_ICON = "size-11 narrow:size-[22px]"

function Ingredients({
  checked,
  emptyClassName,
  recipe,
  servings,
  setServings,
  toggle
}: {
  readonly recipe: Recipe
  readonly servings: number
  readonly setServings: (servings: number) => void
  readonly checked: ReadonlySet<number>
  readonly toggle: (index: number) => void
  readonly emptyClassName?: string
}) {
  const { locale, t } = useI18n()
  return (
    <>
      <div className="mb-4 flex items-center gap-4 text-[1.3rem] font-extrabold">
        <span>{t("cook.servings")}</span>
        <Stepper
          size="lg"
          value={servings}
          onChange={setServings}
          decreaseLabel={t("cook.servings.less")}
          increaseLabel={t("cook.servings.more")}
        />
      </div>
      {recipe.ingredients.length === 0 ? (
        <Hint className={emptyClassName}>{t("cook.ingredients.empty")}</Hint>
      ) : (
        <ul className="m-0 grid list-none gap-[0.6rem] p-0 text-[length:clamp(1.2rem,2.4vw,1.8rem)]">
          {recipe.ingredients.map((ingredient, index) => (
            <li key={index}>
              <Field
                className={cx(
                  "m-0 min-h-[62px] flex-row items-center gap-4 cursor-pointer rounded-[20px] border-[3px] border-line bg-surface px-[1.1rem] py-[0.6rem] text-[length:inherit] font-bold",
                  checked.has(index) && "border-transparent bg-green-soft text-muted"
                )}
              >
                <Checkbox className="size-[30px] flex-none" checked={checked.has(index)} onChange={() => toggle(index)} />
                <span className={cx(checked.has(index) && "line-through")}>
                  {ingredientLine(ingredient, recipe.servings, servings, locale)}
                </span>
              </Field>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

// The ingredient list over a step, as a modal side panel: focus stays inside, Escape or a click beside it closes it.
function IngredientsDrawer({ children, onClose }: { readonly children: ReactNode; readonly onClose: () => void }) {
  const { t } = useI18n()
  const dialog = useModalDialog()
  const titleId = useId()
  return (
    // The backdrop click is a pointer shortcut: from the keyboard, Escape (onCancel) and the close button do the same.
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // The panel fills the dialog, so a click that lands on the dialog itself is on the backdrop.
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      className="my-0 mr-0 ml-auto h-dvh max-h-none w-[min(540px,100%)] max-w-none border-0 border-l-4 border-line bg-bg p-0 text-ink backdrop:bg-[rgb(47_27_61/45%)]"
    >
      <div className="h-full overflow-auto p-[1.2rem]">
        <div className="mb-[0.8rem] flex items-center justify-between">
          <H2 id={titleId} className="m-0">
            {t("cook.ingredients")}
          </H2>
          <Button className="min-h-[52px]" onClick={onClose} data-autofocus>
            <Icon name="close" />
            {t("cook.drawer.close")}
          </Button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

function Cook({ recipe }: { readonly recipe: Recipe }) {
  const { locale, t } = useI18n()
  // -1 is the ingredients checklist, then one page per step, then the end screen.
  const [initial] = useState(() => loadCookSession(tabStorage(), recipe))
  const [page, setPage] = useState(initial.page)
  const [servings, setServings] = useState(initial.servings)
  const [checked, setChecked] = useState(initial.checked)
  const [drawer, setDrawer] = useState(false)
  const [started, setStarted] = useState(initial.page >= 0)
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const steps = recipe.steps
  const last = steps.length
  useWakeLock()

  useEffect(() => {
    if (page >= 0) setStarted(true)
  }, [page])

  useEffect(() => saveCookSession(tabStorage(), recipe, { page, servings, checked }), [recipe, page, servings, checked])

  const go = useCallback((delta: number) => setPage((current) => Math.min(last, Math.max(-1, current + delta))), [last])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement) return
      if (event.key === "ArrowRight" || event.key === "PageDown") go(1)
      else if (event.key === "ArrowLeft" || event.key === "PageUp") go(-1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [go])

  const toggle = (index: number) =>
    setChecked((current) => {
      const next = new Set(current)
      if (next.has(index)) next.delete(index)
      else next.add(index)
      return next
    })

  const onTouchStart = (event: TouchEvent) => {
    const touch = event.touches[0]
    touchStart.current = touch === undefined ? null : { x: touch.clientX, y: touch.clientY }
  }
  const onTouchEnd = (event: TouchEvent) => {
    const start = touchStart.current
    const touch = event.changedTouches[0]
    touchStart.current = null
    if (start === null || touch === undefined || drawer) return
    const dx = touch.clientX - start.x
    const dy = touch.clientY - start.y
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1)
  }

  const step = page >= 0 && page < last ? steps[page] : undefined
  const photo = step === undefined ? null : stepPhotoUrl(recipe.id, step)
  const stepIngredients = useMemo(
    () => (step === undefined ? [] : ingredientsInStep(recipe.ingredients, step.text).flatMap((index) => recipe.ingredients[index] ?? [])),
    [recipe.ingredients, step]
  )

  return (
    <div className="flex min-h-dvh touch-pan-y flex-col" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <header className="flex items-center gap-4 border-b-[3px] border-line bg-bg px-[1.2rem] py-[0.8rem]">
        <ButtonLink to={`/recipes/${recipe.id}`} className={TOP_BUTTON}>
          <Icon name="arrow-left" />
          {t("cook.exit")}
        </ButtonLink>
        <H1 className="m-0 flex-1 truncate text-[1.3rem] narrow:text-[1.3rem]">{recipe.title}</H1>
        {step !== undefined && (
          <Button className={TOP_BUTTON} onClick={() => setDrawer(true)}>
            <Icon name="bag-personal" />
            {t("cook.ingredients")}
          </Button>
        )}
      </header>

      <CookTimer started={started} finished={page === last} />

      {steps.length > 0 && (
        <nav className="flex gap-[0.4rem] px-[1.2rem] pt-[0.8rem]" aria-label={t("cook.progress")}>
          {steps.map((s, index) => {
            const tone =
              index === page
                ? "bg-orange-d hover:not-disabled:bg-orange-d"
                : index < page
                  ? "bg-yellow hover:not-disabled:bg-yellow"
                  : "bg-line hover:not-disabled:bg-line"
            return (
              <Button
                key={s.id}
                className={cx("h-[14px] min-h-0 flex-1 rounded-[7px] border-0 p-0 [--rest:0px]", tone)}
                aria-label={t("cook.stepLabel", { step: index + 1 })}
                aria-current={index === page ? "step" : undefined}
                onClick={() => setPage(index)}
              />
            )
          })}
        </nav>
      )}

      <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col justify-center px-[clamp(1rem,4vw,3rem)] py-6">
        {page === -1 && (
          <section>
            <H2 className={COOK_TITLE}>{t("cook.ingredients")}</H2>
            <Hint className="text-[1.1rem]">{t("cook.ingredients.hint")}</Hint>
            <Ingredients
              recipe={recipe}
              servings={servings}
              setServings={setServings}
              checked={checked}
              toggle={toggle}
              emptyClassName="text-[1.1rem]"
            />
          </section>
        )}
        {step !== undefined && (
          <section className={cx(photo !== null && "grid grid-cols-[1fr_1fr] items-center gap-8 tablet:grid-cols-1")}>
            <div>
              <p className="mt-0 mb-[0.8rem] inline-block rounded-full bg-orange-d px-4 py-[0.2rem] text-[1.05rem] font-black tracking-[0.04em] text-[#fff] uppercase">
                {t("cook.stepCounter", { step: page + 1, total: last })}
              </p>
              <p className="m-0 text-[length:clamp(1.7rem,3.4vw,3rem)] leading-[1.35] font-bold">{step.text}</p>
              {stepIngredients.length > 0 && (
                <ul className="mt-[1.2rem] mb-0 flex list-none flex-wrap gap-2 p-0" aria-label={t("cook.ingredients.forStep")}>
                  {stepIngredients.map((ingredient, index) => (
                    <li
                      key={index}
                      className="rounded-full bg-neutral px-4 py-[0.35rem] text-[length:clamp(1.05rem,1.8vw,1.35rem)] font-extrabold"
                    >
                      {ingredientLine(ingredient, recipe.servings, servings, locale)}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {photo !== null && (
              <img
                src={photo}
                alt={t("cook.stepLabel", { step: page + 1 })}
                className="max-h-[60dvh] w-full rounded-card border-4 border-surface object-cover shadow-[0_6px_0_var(--line)]"
              />
            )}
          </section>
        )}
        {page === last && (
          <section className="text-center">
            <Icon name="check" className="mx-auto size-[88px] text-neutral-dot" />
            <H2 className={COOK_TITLE}>{t("cook.done.title")}</H2>
            <Actions className="justify-center">
              <ButtonLink to={`/recipes/${recipe.id}`} className={DONE_BUTTON}>
                <Icon name="arrow-left" />
                {t("cook.done.back")}
              </ButtonLink>
              <Button
                className={DONE_BUTTON}
                onClick={() => {
                  setStarted(false)
                  setPage(-1)
                }}
              >
                <Icon name="rotate-counterclockwise" />
                {t("cook.done.restart")}
              </Button>
            </Actions>
          </section>
        )}
      </main>

      <footer className="grid grid-cols-2 gap-4 px-[1.2rem] pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))] narrow:gap-[0.6rem] narrow:px-[0.8rem]">
        <Button className={NAV_BUTTON} disabled={page <= -1} onClick={() => go(-1)}>
          <Icon name="arrow-left" className={NAV_ICON} />
          {t("cook.nav.previous")}
        </Button>
        {page < last ? (
          <Button variant="primary" className={NAV_BUTTON} onClick={() => go(1)}>
            {page === -1 ? (
              last === 0 ? (
                t("cook.nav.finish")
              ) : (
                t("cook.nav.start")
              )
            ) : page === last - 1 ? (
              t("cook.nav.finish")
            ) : (
              <>
                {t("cook.nav.next")}
                <Icon name="arrow-right" className={NAV_ICON} />
              </>
            )}
          </Button>
        ) : (
          <span />
        )}
      </footer>

      {drawer && (
        <IngredientsDrawer onClose={() => setDrawer(false)}>
          <Ingredients recipe={recipe} servings={servings} setServings={setServings} checked={checked} toggle={toggle} />
        </IngredientsDrawer>
      )}
    </div>
  )
}

export function CookPage() {
  const { id } = useParams()
  const { recipes } = useRecipes()
  const { t } = useI18n()
  if (recipes === null) return <Empty as="p">{t("common.loading")}</Empty>
  const recipe = recipes.find((r) => r.id === id)
  if (recipe === undefined) {
    return (
      <Empty>
        <p>{t("cook.notFound")}</p>
        <Link to="/">{t("cook.backToRecipes")}</Link>
      </Empty>
    )
  }
  return <Cook key={recipe.id} recipe={recipe} />
}
