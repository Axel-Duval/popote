import type { Recipe } from "@shared/recipes.ts"
import type { Share } from "@shared/shares.ts"
import { ActionMenu } from "../components/ActionMenu.tsx"
import { useConfirm } from "../components/useConfirm.tsx"
import { useI18n } from "../i18n/index.tsx"
import { Icon } from "../components/Icon.tsx"
import { useEffect, useRef, useState } from "react"
import { useNavigate, useParams } from "react-router-dom"
import { RecipeView } from "../components/RecipeView.tsx"
import { ReviewsPanel } from "../components/Reviews.tsx"
import { api, photoUrl, stepPhotoUrl } from "../lib/api.ts"
import { copyShareLink, createShareLink, markdownDownload, shareUrl } from "../lib/recipeActions.ts"
import { attempt } from "../lib/outcome.ts"
import { useRecipes } from "../lib/state.tsx"
import { downloadFile, useOnline } from "../lib/util.ts"
import { Button, ButtonLink, Dialog, DialogHead, Empty, ErrorText, Hint, Input, ItemList, Link } from "../ui/index.ts"

function ShareDialog({ onClose, recipe }: { readonly recipe: Recipe; readonly onClose: () => void }) {
  const { t } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const [shares, setShares] = useState<ReadonlyArray<Share> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const { ask, dialog: confirmDialog } = useConfirm()

  useEffect(() => {
    dialog.current?.showModal()
  }, [])

  useEffect(() => {
    let cancelled = false
    void attempt(() => api.recipes.listShares({ params: { id: recipe.id } })).then((result) => {
      if (cancelled) return
      if (result.ok) setShares(result.value)
      else setError(result.error)
    })
    return () => {
      cancelled = true
    }
  }, [recipe.id])

  const copy = async (share: Share) => {
    if (await copyShareLink(navigator.clipboard, window.location.origin, share)) setCopied(share.id)
    else setError(t("recipe.share.copyFailed"))
  }

  const create = async () => {
    const result = await createShareLink(api.recipes, navigator.clipboard, window.location.origin, recipe.id)
    if (!result.ok) return setError(result.error)
    setShares((current) => [...(current ?? []), result.value.share])
    if (result.value.copied) setCopied(result.value.share.id)
    else setError(t("recipe.share.copyFailed"))
  }

  const revoke = async (share: Share) => {
    if (!(await ask({ title: t("recipe.share.confirmRevoke"), confirmLabel: t("recipe.share.revoke") }))) return
    const result = await attempt(() => api.recipes.revokeShare({ params: { shareId: share.id } }))
    if (result.ok) setShares((current) => (current ?? []).filter((s) => s.id !== share.id))
    else setError(result.error)
  }

  return (
    <Dialog
      ref={dialog}
      aria-labelledby="share-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close()
      }}
    >
      <DialogHead
        title={t("recipe.share.title", { title: recipe.title })}
        titleId="share-title"
        closeLabel={t("recipe.share.close")}
        onClose={() => dialog.current?.close()}
      />
      <Hint>{t("recipe.share.hint")}</Hint>
      {error !== null && <ErrorText role="alert">{error}</ErrorText>}
      <ItemList>
        {(shares ?? []).map((share) => (
          <li key={share.id} className="flex flex-wrap gap-2">
            <Input
              className="flex-[1_1_260px]"
              readOnly
              value={shareUrl(window.location.origin, share)}
              aria-label={t("recipe.share.linkLabel")}
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button onClick={() => void copy(share)}>
              <Icon name="clipboard" />
              {copied === share.id ? t("recipe.share.copied") : t("recipe.share.copy")}
            </Button>
            <Button variant="danger" onClick={() => void revoke(share)}>
              <Icon name="trash" />
              {t("recipe.share.revoke")}
            </Button>
          </li>
        ))}
      </ItemList>
      <Button variant="primary" onClick={() => void create()}>
        <Icon name="plus" />
        {t("recipe.share.create")}
      </Button>
      {confirmDialog}
    </Dialog>
  )
}

export function RecipePage() {
  const { id } = useParams()
  const { locale, t } = useI18n()
  const { drop, recipes } = useRecipes()
  const navigate = useNavigate()
  const online = useOnline()
  const [sharing, setSharing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { ask, dialog: confirmDialog } = useConfirm()

  if (recipes === null) return <Empty as="p">{t("common.loading")}</Empty>
  const recipe = recipes.find((r) => r.id === id)
  if (recipe === undefined) {
    return (
      <Empty>
        <p>{t("recipe.notFound")}</p>
        <Link to="/">{t("recipe.backToList")}</Link>
      </Empty>
    )
  }

  const remove = async () => {
    if (!(await ask({ title: t("recipe.confirmDelete", { title: recipe.title }), confirmLabel: t("recipe.delete") }))) return
    const result = await attempt(() => api.recipes.remove({ params: { id: recipe.id } }))
    if (!result.ok) return setError(result.error)
    drop(recipe.id)
    navigate("/")
  }

  return (
    <>
      <Link to="/" className="mb-2 inline-flex items-center gap-[0.3rem] font-extrabold no-underline print:hidden">
        <Icon name="arrow-left" />
        {t("recipe.back")}
      </Link>
      {error !== null && <ErrorText role="alert">{error}</ErrorText>}
      <RecipeView
        key={recipe.id}
        recipe={recipe}
        photo={photoUrl(recipe)}
        stepPhoto={(step) => stepPhotoUrl(recipe.id, step)}
        actions={(servings) => (
          <>
            <ButtonLink to={`/recipes/${recipe.id}/cook`} variant="primary" className="narrow:flex-1">
              <Icon name="fire" />
              {t("recipe.cookMode")}
            </ButtonLink>
            {online && (
              <ButtonLink to={`/recipes/${recipe.id}/edit`} className="narrow:w-[42px] narrow:p-0">
                <Icon name="pencil" />
                <span className="narrow:sr-only">{t("recipe.edit")}</span>
              </ButtonLink>
            )}
            <ActionMenu
              label={t("recipe.moreActions")}
              items={[
                ...(online ? [{ label: t("recipe.share"), icon: "paperclip", onSelect: () => setSharing(true) } as const] : []),
                {
                  label: t("recipe.markdown"),
                  icon: "download",
                  onSelect: () => {
                    const file = markdownDownload(recipe, servings, locale)
                    downloadFile(file.filename, file.content, file.type)
                  }
                },
                { label: t("recipe.pdf"), icon: "file", onSelect: () => window.print() },
                ...(online
                  ? (["separator", { label: t("recipe.delete"), icon: "trash", danger: true, onSelect: () => void remove() }] as const)
                  : [])
              ]}
            />
          </>
        )}
      />
      <ReviewsPanel key={`reviews-${recipe.id}`} recipe={recipe} />
      {sharing && online && <ShareDialog recipe={recipe} onClose={() => setSharing(false)} />}
      {confirmDialog}
    </>
  )
}
