import { allTags, DURATION_LIMITS, matchesDuration, matchesTags, matchesText } from "@shared/search.ts"
import type { DurationLimit } from "@shared/search.ts"
import { currentSeason, matchesSeason, SEASON_LABELS, SEASONS } from "@shared/seasons.ts"
import type { Season } from "@shared/seasons.ts"
import type { ReactNode } from "react"
import { useEffect, useMemo, useState } from "react"
import { useNavigate, useSearchParams } from "react-router-dom"
import { useI18n } from "../i18n/index.tsx"
import type { MessageKey } from "../i18n/index.tsx"
import { Icon } from "../components/Icon.tsx"
import { RecipeCard } from "../components/RecipeCard.tsx"
import { useRecipes } from "../lib/state.tsx"
import { Button, ButtonLink, Chip, ChipGroup, Empty, ErrorText, H2, Hint, Input } from "../ui/index.ts"

const splitList = (value: string) =>
  value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)

const DURATION_LABELS: Record<DurationLimit, MessageKey> = { 30: "list.duration.30", 60: "list.duration.60", 120: "list.duration.120" }

export function RecipeListPage() {
  const { recipes, error, reload } = useRecipes()
  const { locale, t } = useI18n()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  // Filters live in local state for responsive typing and are mirrored to the URL so back navigation restores them.
  const [query, setQuery] = useState(params.get("q") ?? "")
  const [tagsText, setTagsText] = useState(params.get("tags") ?? "")
  const [season, setSeason] = useState<Season | null>(() => SEASONS.find((value) => value === params.get("season")) ?? null)
  const [duration, setDuration] = useState<DurationLimit | null>(
    () => DURATION_LIMITS.find((value) => String(value) === params.get("time")) ?? null
  )

  useEffect(() => {
    const next = new URLSearchParams()
    if (query !== "") next.set("q", query)
    if (tagsText !== "") next.set("tags", tagsText)
    if (season !== null) next.set("season", season)
    if (duration !== null) next.set("time", String(duration))
    setParams(next, { replace: true })
  }, [query, tagsText, season, duration, setParams])

  const selectedTags = useMemo(() => splitList(tagsText), [tagsText])
  const tags = useMemo(() => allTags(recipes ?? []), [recipes])

  const results = useMemo(
    () =>
      (recipes ?? []).filter(
        (recipe) =>
          matchesText(recipe, query) &&
          matchesTags(recipe, selectedTags) &&
          matchesSeason(recipe, season) &&
          matchesDuration(recipe, duration)
      ),
    [recipes, query, selectedTags, season, duration]
  )

  const now = currentSeason()

  const toggleTag = (tag: string) =>
    setTagsText((selectedTags.includes(tag) ? selectedTags.filter((t) => t !== tag) : [...selectedTags, tag]).join(","))

  const pickRandom = () => {
    const recipe = results[Math.floor(Math.random() * results.length)]
    if (recipe !== undefined) navigate(`/recipes/${recipe.id}`)
  }

  if (recipes === null) {
    return error === null ? (
      <Empty as="p">{t("common.loading")}</Empty>
    ) : (
      <Empty>
        <ErrorText>{error}</ErrorText>
        <Button onClick={() => void reload()}>{t("list.retry")}</Button>
      </Empty>
    )
  }

  return (
    <>
      <div className="mb-[0.8rem] flex flex-wrap items-center gap-4">
        <div className="relative flex-[1_1_200px]">
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-[0.9rem] -translate-y-1/2 text-muted" />
          <Input
            type="search"
            className="rounded-full pl-[2.9rem]"
            placeholder={t("list.search.placeholder")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={t("list.search.label")}
          />
        </div>
        <Button
          size="icon"
          aria-label={t("list.random.label")}
          title={t("list.random.title")}
          disabled={results.length === 0}
          onClick={pickRandom}
        >
          <Icon name="dice" />
        </Button>
      </div>
      <div className="grid items-start gap-[1.2rem] min-[900px]:grid-cols-[230px_minmax(0,1fr)] min-[900px]:gap-[1.8rem]">
        <aside
          className="grid gap-4 min-[900px]:sticky min-[900px]:top-20 min-[900px]:max-h-[calc(100vh_-_6rem)] min-[900px]:overflow-y-auto min-[900px]:pt-[0.3rem] min-[900px]:pr-[0.4rem] min-[900px]:pb-[0.8rem] min-[900px]:pl-0"
          aria-label={t("list.filters")}
        >
          <section>
            <FilterTitle>{t("list.season")}</FilterTitle>
            <ChipGroup className="mb-0 min-[900px]:flex-col min-[900px]:items-stretch" aria-label={t("list.season.filter")}>
              {SEASONS.map((value) => (
                <Chip
                  key={value}
                  className="min-[900px]:justify-start"
                  active={season === value}
                  title={value === now ? t("list.season.current") : undefined}
                  onClick={() => setSeason(season === value ? null : value)}
                >
                  {SEASON_LABELS[locale][value]}
                  {value === now && <span className="text-[0.8em] font-semibold opacity-85"> · {t("list.season.now")}</span>}
                </Chip>
              ))}
            </ChipGroup>
            {season !== null && <Hint className="mt-2 mb-0">{t("list.season.hint")}</Hint>}
          </section>
          <section>
            <FilterTitle>{t("list.duration")}</FilterTitle>
            <ChipGroup className="mb-0" aria-label={t("list.duration.filter")}>
              {DURATION_LIMITS.map((value) => (
                <Chip key={value} active={duration === value} onClick={() => setDuration(duration === value ? null : value)}>
                  <Icon name="clock" />
                  {t(DURATION_LABELS[value])}
                </Chip>
              ))}
            </ChipGroup>
            {duration !== null && <Hint className="mt-2 mb-0">{t("list.duration.hint")}</Hint>}
          </section>
          {tags.length > 0 && (
            <section>
              <FilterTitle>{t("list.tags")}</FilterTitle>
              <ChipGroup className="mb-0" aria-label={t("list.tags.filter")}>
                {tags.map((tag) => (
                  <Chip key={tag} active={selectedTags.includes(tag)} onClick={() => toggleTag(tag)}>
                    {tag}
                  </Chip>
                ))}
              </ChipGroup>
            </section>
          )}
        </aside>
        <div>
          {recipes.length === 0 ? (
            <Empty>
              <Icon name="notebook" className="size-[88px] text-neutral-dot" />
              <p>{t("list.empty")}</p>
              <ButtonLink to="/recipes/new" variant="primary">
                <Icon name="plus" />
                {t("list.empty.add")}
              </ButtonLink>
            </Empty>
          ) : results.length === 0 ? (
            <Empty as="p">{t("list.noMatch")}</Empty>
          ) : (
            <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-[1.2rem] p-0">
              {results.map((recipe) => (
                <li key={recipe.id}>
                  <RecipeCard recipe={recipe} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  )
}

function FilterTitle({ children }: { readonly children: ReactNode }) {
  return <H2 className="mb-2 text-[0.78rem] tracking-[0.06em] text-muted uppercase">{children}</H2>
}
