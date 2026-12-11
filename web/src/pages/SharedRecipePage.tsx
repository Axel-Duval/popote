import type { SharedRecipe } from "@shared/shares.ts"
import { useI18n } from "../i18n/index.tsx"
import { Icon } from "../components/Icon.tsx"
import { toMarkdown } from "@shared/markdown.ts"
import { useEffect, useState } from "react"
import { useParams } from "react-router-dom"
import { RecipeView } from "../components/RecipeView.tsx"
import { api, sharedPhotoUrl, sharedStepPhotoUrl } from "../lib/api.ts"
import { downloadFile, errorMessage, slugify } from "../lib/util.ts"
import { Brand, Button, Empty, PageContainer, TopBar } from "../ui/index.ts"

export function SharedRecipePage() {
  const { token = "" } = useParams()
  const { locale, t } = useI18n()
  const [recipe, setRecipe] = useState<SharedRecipe | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    api.shared.get({ params: { token } }).then(
      (found) => !cancelled && setRecipe(found),
      (cause) => !cancelled && setError(errorMessage(cause))
    )
    return () => {
      cancelled = true
    }
  }, [token])

  return (
    <>
      <TopBar>
        <span>
          <Brand />
        </span>
      </TopBar>
      <PageContainer>
        {error !== null && (
          <Empty as="p" className="font-extrabold text-red-d">
            {error}
          </Empty>
        )}
        {error === null && recipe === null && <Empty as="p">{t("common.loading")}</Empty>}
        {recipe !== null && (
          <RecipeView
            recipe={recipe}
            photo={recipe.hasPhoto ? sharedPhotoUrl(token) : null}
            stepPhoto={(step) => sharedStepPhotoUrl(token, step)}
            actions={(servings) => (
              <>
                <Button onClick={() => downloadFile(`${slugify(recipe.title)}.md`, toMarkdown(recipe, servings, locale), "text/markdown")}>
                  <Icon name="download" />
                  {t("recipe.markdown")}
                </Button>
                <Button onClick={() => window.print()}>
                  <Icon name="file" />
                  {t("recipe.pdf")}
                </Button>
              </>
            )}
          />
        )}
      </PageContainer>
    </>
  )
}
