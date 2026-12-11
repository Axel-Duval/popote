import type { Recipe } from "@shared/recipes.ts"
import { Icon } from "./Icon.tsx"
import { useI18n } from "../i18n/index.tsx"
import { formatMinutes } from "@shared/markdown.ts"
import { totalMinutes } from "@shared/search.ts"
import { isInSeasonNow } from "@shared/seasons.ts"
import { Link } from "react-router-dom"
import { thumbnailUrl } from "../lib/api.ts"
import { formatRating } from "./Reviews.tsx"
import { Fact, H2, Pill, PillRow, SeasonPill } from "../ui/index.ts"

export function RecipeCard({ recipe }: { readonly recipe: Recipe }) {
  const { t } = useI18n()
  const photo = thumbnailUrl(recipe)
  const total = totalMinutes(recipe)
  const inSeason = isInSeasonNow(recipe)
  return (
    <Link
      to={`/recipes/${recipe.id}`}
      className="sticker lift flex h-full flex-col overflow-hidden rounded-card text-inherit no-underline shadow-sticker"
    >
      {photo !== null ? (
        <img src={photo} alt="" loading="lazy" decoding="async" className="block aspect-[4/3] w-full object-cover" />
      ) : (
        <div className="grid aspect-[4/3] w-full place-items-center bg-neutral text-neutral-dot" aria-hidden="true">
          <Icon name="image" className="size-[88px]" />
        </div>
      )}
      <div className="px-4 pt-[0.8rem] pb-[1.1rem]">
        <H2 className="mb-[0.3rem] text-[1.1rem]">{recipe.title}</H2>
        <p className="m-0 flex gap-[0.9rem] text-[0.95rem] font-bold text-muted">
          {total !== null && (
            <Fact>
              <Icon name="clock" />
              {formatMinutes(total)}
            </Fact>
          )}
          <Fact>
            <Icon name="account" />
            {t("recipe.card.servings", { count: recipe.servings })}
          </Fact>
          {recipe.rating !== null && (
            <Fact
              title={t("recipe.card.rating", { average: formatRating(recipe.rating.average), count: recipe.rating.count })}
              className="[&_[data-icon]]:text-red"
            >
              <Icon name="heart-fill" />
              {formatRating(recipe.rating.average)}
            </Fact>
          )}
        </p>
        {(recipe.tags.length > 0 || inSeason) && (
          <PillRow className="mt-2 mb-0">
            {inSeason && <SeasonPill>{t("recipe.card.inSeason")}</SeasonPill>}
            {recipe.tags.map((tag) => (
              <Pill key={tag}>{tag}</Pill>
            ))}
          </PillRow>
        )}
      </div>
    </Link>
  )
}
