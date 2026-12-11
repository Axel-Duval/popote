import type { Recipe } from "@shared/recipes.ts"
import type { Review } from "@shared/reviews.ts"
import { useEffect, useState } from "react"
import { dateFormat, numberFormat, useI18n } from "../i18n/index.tsx"
import { api } from "../lib/api.ts"
import { useRecipes, useUser } from "../lib/state.tsx"
import { errorMessage, useOnline } from "../lib/util.ts"
import { Icon } from "./Icon.tsx"
import { useConfirm } from "./useConfirm.tsx"
import { Actions, Button, cx, ErrorText, H2, H3, Hint, Sheet, Textarea } from "../ui/index.ts"

const RATINGS = [1, 2, 3, 4, 5] as const

export const formatRating = (value: number): string => numberFormat({ maximumFractionDigits: 1 }).format(value)

export function Hearts({ value }: { readonly value: number }) {
  const { t } = useI18n()
  const filled = Math.round(value)
  return (
    <span className="inline-flex gap-[2px] text-muted" role="img" aria-label={t("recipe.reviews.outOf5", { rating: formatRating(value) })}>
      {RATINGS.map((n) => (
        <Icon key={n} name={n <= filled ? "heart-fill" : "heart"} className={n <= filled ? "text-red" : undefined} />
      ))}
    </span>
  )
}

function HeartPicker({ onChange, value }: { readonly value: number; readonly onChange: (value: number) => void }) {
  const { t } = useI18n()
  return (
    <div className="flex gap-[0.3rem]" role="radiogroup" aria-label={t("recipe.reviews.rating")}>
      {RATINGS.map((n) => (
        <Button
          key={n}
          role="radio"
          aria-checked={value === n}
          aria-label={t("recipe.reviews.hearts", { count: n })}
          className={cx("min-h-[46px] w-[46px] p-0 [--rest:0px]", n <= value ? "text-red" : "text-muted")}
          onClick={() => onChange(n)}
        >
          <Icon name={n <= value ? "heart-fill" : "heart"} />
        </Button>
      ))}
    </div>
  )
}

export function ReviewsPanel({ recipe }: { readonly recipe: Recipe }) {
  const { t } = useI18n()
  const day = dateFormat({ dateStyle: "long" })
  const user = useUser()
  const online = useOnline()
  const { upsert } = useRecipes()
  const [reviews, setReviews] = useState<ReadonlyArray<Review> | null>(null)
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { ask, dialog: confirmDialog } = useConfirm()

  useEffect(() => {
    let cancelled = false
    api.recipes.listReviews({ params: { id: recipe.id } }).then(
      (list) => {
        if (cancelled) return
        setReviews(list)
        const own = list.find((review) => review.userId === user.id)
        setRating(own?.rating ?? 0)
        setComment(own?.comment ?? "")
      },
      (cause) => !cancelled && setError(errorMessage(cause))
    )
    return () => {
      cancelled = true
    }
  }, [recipe.id, user.id])

  const mine = reviews?.find((review) => review.userId === user.id)
  const others = (reviews ?? []).filter((review) => review !== mine)
  const changed = mine === undefined ? rating > 0 : rating !== mine.rating || comment.trim() !== mine.comment

  // The recipe carries the rating summary shown on cards, so it is refreshed after every change.
  const refreshRecipe = async () => upsert(await api.recipes.get({ params: { id: recipe.id } }))
  // The review itself is saved by then: failing to refresh the summary is no reason to report an error. The recipes are
  // fetched again when the tab comes back to the foreground.
  const ignoreRefresh = () => undefined

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      const saved = await api.recipes.saveReview({ params: { id: recipe.id }, payload: { rating, comment: comment.trim() } })
      setReviews((current) => [saved, ...(current ?? []).filter((review) => review.id !== saved.id)])
      setComment(saved.comment)
      await refreshRecipe().catch(ignoreRefresh)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setSaving(false)
    }
  }

  const remove = async (review: Review) => {
    const own = review.userId === user.id
    const confirmed = await ask({
      title: own
        ? t("recipe.reviews.confirmDeleteOwn")
        : t("recipe.reviews.confirmDeleteOther", { author: review.authorName ?? t("recipe.reviews.formerAccountThis") }),
      confirmLabel: t("recipe.reviews.delete")
    })
    if (!confirmed) return
    setError(null)
    try {
      await api.recipes.removeReview({ params: { reviewId: review.id } })
      setReviews((current) => (current ?? []).filter((r) => r.id !== review.id))
      if (own) {
        setRating(0)
        setComment("")
      }
      await refreshRecipe().catch(ignoreRefresh)
    } catch (cause) {
      setError(errorMessage(cause))
    }
  }

  return (
    <Sheet as="section" className="mt-[1.4rem] print:hidden" aria-labelledby="reviews-title">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-[0.4rem]">
        <H2 id="reviews-title" className="m-0">
          {t("recipe.reviews.title")}
        </H2>
        {recipe.rating !== null && (
          <p className="m-0 flex items-center gap-2">
            <Hearts value={recipe.rating.average} />
            <strong>{formatRating(recipe.rating.average)}</strong>
            <Hint as="span">· {t("recipe.reviews.count", { count: recipe.rating.count })}</Hint>
          </p>
        )}
      </div>
      {error !== null && <ErrorText role="alert">{error}</ErrorText>}

      {online && (
        <form
          className="mt-4 mb-[0.6rem] rounded-card bg-neutral px-4 pt-[0.8rem] pb-4"
          onSubmit={(event) => {
            event.preventDefault()
            void save()
          }}
        >
          <H3 className="mt-0">{t("recipe.reviews.yours")}</H3>
          <HeartPicker value={rating} onChange={setRating} />
          <Textarea
            className="my-[0.6rem]"
            value={comment}
            onChange={(event) => setComment(event.target.value)}
            maxLength={2000}
            rows={3}
            placeholder={t("recipe.reviews.commentPlaceholder")}
            aria-label={t("recipe.reviews.commentLabel")}
          />
          <Actions className="m-0">
            <Button type="submit" variant="primary" disabled={!changed || rating === 0 || saving}>
              <Icon name="check" />
              {mine === undefined ? t("recipe.reviews.publish") : t("recipe.reviews.update")}
            </Button>
            {mine !== undefined && (
              <Button variant="danger" onClick={() => void remove(mine)}>
                <Icon name="trash" />
                {t("recipe.reviews.delete")}
              </Button>
            )}
          </Actions>
        </form>
      )}

      {reviews === null && error === null && <Hint>{t("common.loading")}</Hint>}
      {reviews !== null && others.length === 0 && mine === undefined && <Hint>{t("recipe.reviews.none")}</Hint>}
      {others.length > 0 && (
        <ul className="m-0 mt-[0.8rem] list-none p-0">
          {others.map((review) => (
            <li key={review.id} className="dashed-t py-[0.8rem]">
              <div className="flex flex-wrap items-center gap-x-[0.7rem] gap-y-[0.3rem]">
                <strong>{review.authorName ?? t("recipe.reviews.formerAccount")}</strong>
                <Hearts value={review.rating} />
                <Hint as="span">{day.format(new Date(review.updatedAt))}</Hint>
                {online && user.role === "admin" && (
                  <Button variant="danger" size="sm" className="ml-auto" onClick={() => void remove(review)}>
                    <Icon name="trash" />
                    {t("recipe.reviews.delete")}
                  </Button>
                )}
              </div>
              {review.comment !== "" && <p className="mt-[0.4rem] mb-0 whitespace-pre-line">{review.comment}</p>}
            </li>
          ))}
        </ul>
      )}
      {confirmDialog}
    </Sheet>
  )
}
